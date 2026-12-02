import { Notifier } from "../common/notifier";
import { HttpStatus, Inject, Injectable, Logger } from "@nestjs/common";
import { ClientProxy } from "@nestjs/microservices";
import { Cron, CronExpression } from "@nestjs/schedule";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, LessThan, Repository } from "typeorm";
import { CreateEscrowDto, CreateFromWalletDto } from "./dto/invoice.dto";
import { EscrowStatus, Invoice, WonDispute } from "./entities/invoice.entity";
import { MonobankService } from "../common/monobank.service";
import { DepositsService } from "../wallet/deposits.service";
import { TransactionKind, TransactionType } from "../wallet/entities/wallet-transaction.entity";
import { rpcError, WalletService } from "../wallet/wallet.service";

const COMMISSION_RATE = 0.08;

type PollStatus = "processing" | "success" | "failure";

@Injectable()
export class InvoicesService {
    private readonly logger = new Logger(InvoicesService.name);

    constructor(
        @InjectRepository(Invoice) private readonly repo: Repository<Invoice>,
        private readonly dataSource: DataSource,
        private readonly mono: MonobankService,
        private readonly walletService: WalletService,
        private readonly depositsService: DepositsService,

        @Inject('RABBIT_MQ_CLIENT')
        private readonly rabbitClient: ClientProxy,
        private readonly notifier: Notifier,
    ) { }

    @Cron(CronExpression.EVERY_5_SECONDS)
    async reconcilePendingInvoices(): Promise<void> {
        const cutoff = new Date(Date.now() - 15 * 60 * 1000);

        const pending = await this.repo.find({
            where: {
                status: EscrowStatus.CREATED,
                createdAt: LessThan(new Date()),
            },
        });

        for (const invoice of pending) {
            if (!invoice.monobankInvoiceId) continue;
            try {
                const monoStatus = await this.mono.checkStatus(invoice.monobankInvoiceId);
                await this.handleStatusUpdate(invoice.monobankInvoiceId, monoStatus.status);
            } catch (error) {
                this.logger.error(`Reconcile failed for invoice ${invoice.monobankInvoiceId}`, error);
            }
        }
    }

    async createEscrow(dto: CreateEscrowDto) {
        const existing = await this.repo.findOne({ where: { projectId: dto.projectId } });
        if (existing && ![EscrowStatus.CREATED, EscrowStatus.EXPIRED].includes(existing.status)) {
            throw rpcError(HttpStatus.CONFLICT, "Escrow for this project is already paid");
        }
        const destination = (dto.description ?? "Оплата послуги").slice(0, 458);
        const redirectUrl = `${process.env.FRONTEND_URL}/${"en"}/chats/${dto.projectId}`;

        const { invoiceId, pageUrl } = await this.mono.createDebitInvoice(
            dto.amount,
            dto.projectId,
            destination,
            redirectUrl
        );

        const invoice = await this.repo.save(
            this.repo.merge(existing ?? this.repo.create(), {
                monobankInvoiceId: invoiceId,
                amount: dto.amount,
                currencyCode: dto.currencyCode,
                projectId: dto.projectId,
                clientId: dto.clientId,
                freelancerId: dto.freelancerId,
                status: EscrowStatus.CREATED,
                commissionAmount: Math.round(dto.amount * COMMISSION_RATE)
            }),
        );

        return {
            ...invoice,
            invoiceId: invoice.monobankInvoiceId,
            pageUrl,
        };
    }

    async createFromWallet(dto: CreateFromWalletDto) {
        const invoice = await this.dataSource.transaction(async (manager) => {
            await this.walletService.lockWallet(manager, dto.clientId);

            const repo = manager.getRepository(Invoice);
            const existing = await repo.findOne({ where: { projectId: dto.projectId } });
            if (existing && ![EscrowStatus.CREATED, EscrowStatus.EXPIRED].includes(existing.status)) {
                throw rpcError(HttpStatus.CONFLICT, "Escrow for this project is already paid");
            }

            const saved = await repo.save(
                repo.merge(existing ?? repo.create(), {
                    monobankInvoiceId: null,
                    source: "wallet",
                    amount: dto.amount,
                    currencyCode: 840,
                    projectId: dto.projectId,
                    clientId: dto.clientId,
                    freelancerId: dto.freelancerId,
                    status: EscrowStatus.HELD,
                    commissionAmount: Math.round(dto.amount * COMMISSION_RATE),
                }),
            );

            await this.walletService.apply(manager, {
                userId: dto.clientId,
                kind: TransactionKind.BALANCE,
                type: TransactionType.ESCROW_HOLD,
                amount: -dto.amount,
                projectId: dto.projectId,
                idempotencyKey: `hold:${saved.id}`,
            });

            return saved;
        });

        this.onHeld(invoice);
        return invoice;
    }

    private onHeld(invoice: Invoice): void {
        this.notifyProjectInProgress(invoice.projectId);
        this.notifier.notify({
            userId: invoice.clientId,
            type: "payments",
            key: "budgetReserved",
            params: { amount: (invoice.amount / 100).toFixed(2) },
            link: `/chats/${invoice.projectId}`,
        });
        this.notifier.reward({ type: "escrow.held", userId: invoice.clientId, projectId: invoice.projectId, amount: invoice.amount });
    }

    async adminList(params: { status?: EscrowStatus; page?: number; limit?: number }) {
        const page = Number(params.page) || 1;
        const limit = Math.min(Number(params.limit) || 20, 100);
        const [data, total] = await this.repo.findAndCount({
            where: params.status !== undefined ? { status: params.status } : {},
            order: { updatedAt: "DESC" },
            skip: (page - 1) * limit,
            take: limit,
        });
        return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
    }

    async getById(id: string): Promise<Invoice> {
        const invoice = await this.repo.findOne({ where: { id } });
        if (!invoice) throw rpcError(HttpStatus.NOT_FOUND, "Invoice not found");
        return invoice;
    }

    async getForUser({ id, userId, isAdmin }: { id: string; userId: string; isAdmin: boolean }): Promise<Invoice> {
        const invoice = await this.getById(id);
        if (!isAdmin && invoice.clientId !== userId && invoice.freelancerId !== userId) {
            throw rpcError(HttpStatus.FORBIDDEN, "Not a party of this escrow");
        }
        return invoice;
    }

    async getStatusForUser({ invoiceId, userId }: { invoiceId: string; userId: string }) {
        const invoice = await this.getByMonobankInvoiceId(invoiceId);
        if (invoice.clientId !== userId && invoice.freelancerId !== userId) {
            throw rpcError(HttpStatus.FORBIDDEN, "Not a party of this escrow");
        }
        return this.getStatus(invoiceId);
    }

    async syncFromMonobank(monobankInvoiceId: string) {
        const deposit = await this.depositsService.findByMonobankId(monobankInvoiceId);
        if (deposit) {
            await this.depositsService.sync(monobankInvoiceId);
            return { success: true };
        }
        await this.getByMonobankInvoiceId(monobankInvoiceId);
        const { status } = await this.mono.checkStatus(monobankInvoiceId);
        await this.handleStatusUpdate(monobankInvoiceId, status);
        return { success: true };
    }

    async getByProjectId(id: string): Promise<Invoice> {
        const invoice = await this.repo.findOne({ where: { projectId: id } });
        if (!invoice) throw rpcError(HttpStatus.NOT_FOUND, "Invoice not found");
        return invoice;
    }

    private async getByMonobankInvoiceId(monobankInvoiceId: string): Promise<Invoice> {
        const invoice = await this.repo.findOne({ where: { monobankInvoiceId } });
        if (!invoice) throw rpcError(HttpStatus.NOT_FOUND, `Invoice ${monobankInvoiceId} not found`);
        return invoice;
    }

    async handleStatusUpdate(monobankInvoiceId: string, monoStatus: string): Promise<void> {
        const invoice = await this.getByMonobankInvoiceId(monobankInvoiceId);

        if (monoStatus === "success") {
            if (invoice.status !== EscrowStatus.CREATED) return;
            invoice.status = EscrowStatus.HELD;
            await this.repo.save(invoice);

            this.onHeld(invoice);
        } else if (monoStatus === "failure" || monoStatus === "expired") {
            if (invoice.status !== EscrowStatus.CREATED) return;
            invoice.status = EscrowStatus.EXPIRED;
            await this.repo.save(invoice);
        }
    }

    private notifyProjectInProgress(projectId: string): void {
        try {
            this.rabbitClient.emit("projects.toInProgress", { id: projectId });
        } catch (error) {
            this.logger.error(`Failed to notify projects.toInProgress for ${projectId}`, error);
        }
    }
    async getStatus(monobankInvoiceId: string): Promise<{ status: PollStatus; escrow?: Invoice }> {
        let invoice = await this.getByMonobankInvoiceId(monobankInvoiceId);

        if (invoice.status === EscrowStatus.CREATED) {
            const monoStatus = await this.mono.checkStatus(monobankInvoiceId);
            await this.handleStatusUpdate(monobankInvoiceId, monoStatus.status);
            invoice = await this.getByMonobankInvoiceId(monobankInvoiceId);
        }

        return {
            status: this.toPollStatus(invoice.status),
            escrow: invoice.status === EscrowStatus.HELD ? invoice : undefined,
        };
    }

    private toPollStatus(status: EscrowStatus): PollStatus {
        if (status === EscrowStatus.EXPIRED) return "failure";
        if (status === EscrowStatus.CREATED) return "processing";
        return "success";
    }

    async releaseByProject(projectId: string, clientId: string): Promise<Invoice> {
        const invoice = await this.getByProjectId(projectId);
        return this.confirmByClient(invoice.id, clientId);
    }

    async confirmByClient(id: string, clientId: string): Promise<Invoice> {
        const invoice = await this.getById(id);
        if (invoice.clientId !== clientId) {
            throw rpcError(HttpStatus.FORBIDDEN, "Only the client of this escrow can confirm it");
        }
        if (invoice.status !== EscrowStatus.HELD && invoice.status !== EscrowStatus.CAPTURED) {
            throw rpcError(HttpStatus.BAD_REQUEST, `Cannot confirm invoice in status ${EscrowStatus[invoice.status]}`);
        }

        if (invoice.status === EscrowStatus.HELD) {
            invoice.commissionAmount = Math.round(invoice.amount * COMMISSION_RATE);
            invoice.status = EscrowStatus.CAPTURED;
            await this.repo.save(invoice);
        }

        await this.payout(invoice.id);
        return this.getById(invoice.id);
    }

    async openDispute(id: string, initiatorId: string, reason: string): Promise<Invoice> {
        const invoice = await this.getById(id);
        if (![invoice.clientId, invoice.freelancerId].includes(initiatorId)) {
            throw rpcError(HttpStatus.FORBIDDEN, "Only a party of this escrow can open a dispute");
        }
        if (invoice.status !== EscrowStatus.HELD) {
            throw rpcError(HttpStatus.BAD_REQUEST, `Cannot dispute invoice in status ${EscrowStatus[invoice.status]}`);
        }

        invoice.status = EscrowStatus.DISPUTED;
        invoice.disputeReason = reason;
        return this.repo.save(invoice);
    }

    async resolveDispute(id: string, adminId: string, decision: WonDispute, note?: string): Promise<Invoice> {
        const invoice = await this.getById(id);
        if (invoice.status !== EscrowStatus.DISPUTED) {
            throw rpcError(HttpStatus.BAD_REQUEST, `Invoice is not in DISPUTED status`);
        }

        invoice.wonDispute = decision;
        if (note) invoice.disputeReason = `${invoice.disputeReason ?? ""}\n[admin ${adminId}]: ${note}`;

        if (decision === WonDispute.CLIENT) {
            await this.refund(invoice);
        } else {
            invoice.commissionAmount = Math.round(invoice.amount * COMMISSION_RATE);
            invoice.status = EscrowStatus.CAPTURED;
            await this.repo.save(invoice);
            await this.payout(invoice.id);
        }

        return this.getById(invoice.id);
    }

    private async refund(invoice: Invoice): Promise<void> {
        if (invoice.source === "wallet" || !invoice.monobankInvoiceId) {
            await this.dataSource.transaction(async (manager) => {
                const locked = await manager.getRepository(Invoice).findOneOrFail({
                    where: { id: invoice.id },
                    lock: { mode: "pessimistic_write" },
                });
                if (locked.status === EscrowStatus.REFUNDED) return;
                await this.walletService.apply(manager, {
                    userId: locked.clientId,
                    kind: TransactionKind.BALANCE,
                    type: TransactionType.ESCROW_REFUND,
                    amount: locked.amount,
                    projectId: locked.projectId,
                    idempotencyKey: `refund:${locked.id}`,
                });
                locked.status = EscrowStatus.REFUNDED;
                locked.wonDispute = invoice.wonDispute;
                locked.disputeReason = invoice.disputeReason;
                await manager.getRepository(Invoice).save(locked);
            });
            this.notifier.notify({
                userId: invoice.clientId,
                type: "payments",
                key: "fundsRefunded",
                params: { amount: (invoice.amount / 100).toFixed(2) },
                link: "/payment-data",
            });
            return;
        }

        await this.mono.refund(invoice.monobankInvoiceId);
        invoice.status = EscrowStatus.REFUNDED;
        await this.repo.save(invoice);
    }

    private async payout(invoiceId: string): Promise<void> {
        const paid = await this.dataSource.transaction(async (manager) => {
            const invoice = await manager.getRepository(Invoice).findOne({
                where: { id: invoiceId },
                lock: { mode: "pessimistic_write" },
            });
            if (!invoice) throw rpcError(HttpStatus.NOT_FOUND, "Invoice not found");
            if (invoice.status !== EscrowStatus.CAPTURED) {
                return null;
            }

            const amountCents = invoice.amount - invoice.commissionAmount;
            await this.walletService.credit(manager, {
                userId: invoice.freelancerId,
                amountCents,
                type: TransactionType.PROJECT_PAYOUT,
                projectId: invoice.projectId,
                idempotencyKey: `payout:${invoice.id}`,
            });

            invoice.status = EscrowStatus.PAID_OUT;
            await manager.getRepository(Invoice).save(invoice);
            return { userId: invoice.freelancerId, amountCents, invoice };
        });

        if (paid) {
            this.notifier.reward({
                type: "escrow.paidOut",
                userId: paid.invoice.freelancerId,
                invoiceId: paid.invoice.id,
                projectId: paid.invoice.projectId,
                clientId: paid.invoice.clientId,
                freelancerId: paid.invoice.freelancerId,
                amount: paid.invoice.amount,
                disputed: paid.invoice.wonDispute !== null && paid.invoice.wonDispute !== undefined,
            });
            this.notifier.notify({
                userId: paid.userId,
                type: "payments",
                key: "paymentReceived",
                params: { amount: (paid.amountCents / 100).toFixed(2) },
                link: "/payment-data",
            });
        }
    }

    async clientSpent(clientId: string) {
        const row = await this.repo
            .createQueryBuilder("invoice")
            .select("COALESCE(SUM(invoice.amount), 0)", "cents")
            .where("invoice.clientId = :clientId", { clientId })
            .andWhere("invoice.status IN (:...statuses)", { statuses: [EscrowStatus.CAPTURED, EscrowStatus.PAID_OUT] })
            .getRawOne<{ cents: string }>();
        return { spent: Number(row?.cents ?? 0) / 100 };
    }

    async stats({ from, to }: { from: string; to: string }) {
        const earned = [EscrowStatus.CAPTURED, EscrowStatus.PAID_OUT].map(String);
        const paid = [EscrowStatus.HELD, EscrowStatus.DISPUTED, EscrowStatus.CAPTURED, EscrowStatus.PAID_OUT].map(String);
        const day = `("updatedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Kyiv')::date`;

        const byDay: { day: string; commission: string; volume: string }[] = await this.repo.query(
            `SELECT to_char(${day}, 'YYYY-MM-DD') AS day, sum("commissionAmount") AS commission, sum(amount) AS volume
             FROM invoice.invoice
             WHERE status::text = ANY($1) AND ${day} BETWEEN $2 AND $3
             GROUP BY 1 ORDER BY 1`,
            [earned, from, to],
        );
        const [totals]: { commission: string | null; volume: string | null }[] = await this.repo.query(
            `SELECT sum("commissionAmount") FILTER (WHERE status::text = ANY($1)) AS commission,
                    sum(amount) FILTER (WHERE status::text = ANY($2)) AS volume
             FROM invoice.invoice`,
            [earned, paid],
        );

        return {
            totalCommission: Number(totals?.commission ?? 0),
            totalVolume: Number(totals?.volume ?? 0),
            byDay: byDay.map((r) => ({ day: r.day, commission: Number(r.commission), volume: Number(r.volume) })),
        };
    }
}

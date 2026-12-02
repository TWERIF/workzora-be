import { randomUUID } from "crypto";
import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, LessThan, MoreThan, Repository } from "typeorm";
import { MonobankService } from "../common/monobank.service";
import { Notifier } from "../common/notifier";
import { Deposit, DepositStatus } from "./entities/deposit.entity";
import { TransactionKind, TransactionType } from "./entities/wallet-transaction.entity";
import { rpcError, toCents, toUsd, WalletService } from "./wallet.service";

export const MIN_DEPOSIT_USD = 5;
export const MAX_DEPOSIT_USD = 10_000;
const DEPOSIT_TTL_MS = 2 * 60 * 60 * 1000;

@Injectable()
export class DepositsService {
    private readonly logger = new Logger(DepositsService.name);

    constructor(
        @InjectRepository(Deposit) private readonly repo: Repository<Deposit>,
        private readonly dataSource: DataSource,
        private readonly mono: MonobankService,
        private readonly walletService: WalletService,
        private readonly notifier: Notifier,
    ) { }

    async create(params: { userId: string; amount: number; projectId?: string; locale?: string }) {
        const amountCents = toCents(params.amount);
        if (!Number.isFinite(amountCents) || amountCents < toCents(MIN_DEPOSIT_USD) || amountCents > toCents(MAX_DEPOSIT_USD)) {
            throw rpcError(HttpStatus.BAD_REQUEST, `Deposit amount must be between $${MIN_DEPOSIT_USD} and $${MAX_DEPOSIT_USD}`);
        }

        const id = randomUUID();
        const deposit = this.repo.create({ id, userId: params.userId, amount: amountCents, projectId: params.projectId ?? null });

        const prefix = params.locale === "uk" ? "/uk" : "";
        const target = params.projectId ? `/payment?projectId=${params.projectId}&deposit=${id}` : `/payment-data?deposit=${id}`;
        const { invoiceId, pageUrl } = await this.mono.createDebitInvoice(
            amountCents,
            `deposit:${id}`,
            "Поповнення балансу Workzora",
            `${process.env.FRONTEND_URL}${prefix}${target}`,
        );

        deposit.monobankInvoiceId = invoiceId;
        const saved = await this.repo.save(deposit);
        return { ...this.serialize(saved), pageUrl };
    }

    async status(id: string, userId: string) {
        let deposit = await this.repo.findOne({ where: { id } });
        if (!deposit || deposit.userId !== userId) throw rpcError(HttpStatus.NOT_FOUND, "Deposit not found");

        if (deposit.status === DepositStatus.CREATED) {
            await this.sync(deposit.monobankInvoiceId);
            deposit = await this.repo.findOneOrFail({ where: { id } });
        }
        return this.serialize(deposit);
    }

    async findByMonobankId(monobankInvoiceId: string) {
        return this.repo.findOne({ where: { monobankInvoiceId } });
    }

    async sync(monobankInvoiceId: string): Promise<void> {
        const { status } = await this.mono.checkStatus(monobankInvoiceId);
        await this.handleStatus(monobankInvoiceId, status);
    }

    @Cron(CronExpression.EVERY_30_SECONDS)
    async reconcile(): Promise<void> {
        const pending = await this.repo.find({
            where: { status: DepositStatus.CREATED, createdAt: MoreThan(new Date(Date.now() - DEPOSIT_TTL_MS)) },
            take: 50,
        });
        for (const deposit of pending) {
            try {
                await this.sync(deposit.monobankInvoiceId);
            } catch (error) {
                this.logger.error(`Deposit reconcile failed for ${deposit.id}`, error as Error);
            }
        }

        await this.repo.update(
            { status: DepositStatus.CREATED, createdAt: LessThan(new Date(Date.now() - DEPOSIT_TTL_MS)) },
            { status: DepositStatus.EXPIRED },
        );
    }

    private async handleStatus(monobankInvoiceId: string, monoStatus: string): Promise<void> {
        if (monoStatus === "success") {
            const credited = await this.dataSource.transaction(async (manager) => {
                const deposit = await manager.getRepository(Deposit).findOne({
                    where: { monobankInvoiceId },
                    lock: { mode: "pessimistic_write" },
                });
                if (!deposit || deposit.status === DepositStatus.SUCCESS) return null;

                deposit.status = DepositStatus.SUCCESS;
                await manager.getRepository(Deposit).save(deposit);
                await this.walletService.apply(manager, {
                    userId: deposit.userId,
                    kind: TransactionKind.BALANCE,
                    type: TransactionType.DEPOSIT,
                    amount: deposit.amount,
                    idempotencyKey: `deposit:${deposit.id}`,
                });
                return deposit;
            });

            if (credited) {
                this.notifier.notify({
                    userId: credited.userId,
                    type: "payments",
                    key: "depositReceived",
                    params: { amount: toUsd(credited.amount).toFixed(2) },
                    link: "/payment-data",
                });
                this.notifier.reward({ type: "deposit.success", userId: credited.userId, refId: credited.id, amount: credited.amount });
            }
        } else if (monoStatus === "failure" || monoStatus === "expired") {
            await this.repo.update({ monobankInvoiceId, status: DepositStatus.CREATED }, {
                status: monoStatus === "failure" ? DepositStatus.FAILURE : DepositStatus.EXPIRED,
            });
        }
    }

    private serialize = (row: Deposit) => ({
        id: row.id,
        amount: toUsd(row.amount),
        status: row.status,
        projectId: row.projectId,
        createdAt: row.createdAt,
    });
}

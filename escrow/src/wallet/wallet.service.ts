import { randomUUID } from "crypto";
import { Notifier } from "../common/notifier";
import { HttpStatus, Injectable } from "@nestjs/common";
import { RpcException } from "@nestjs/microservices";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, EntityManager, FindOptionsWhere, MoreThanOrEqual, Repository } from "typeorm";
import { TransactionKind, TransactionType, WalletTransaction } from "./entities/wallet-transaction.entity";
import { Wallet } from "./entities/wallet.entity";
import { Withdrawal, WithdrawalStatus } from "./entities/withdrawal.entity";

export const toUsd = (cents: number) => cents / 100;
export const toCents = (usd: number) => Math.round(usd * 100);

export const MIN_WITHDRAWAL_USD = 10;
export const AFFILIATE_WEEKLY_LIMIT_USD = { regular: 50, pro: 250 } as const;
export const PRO_MONTHLY_USD = 5;

const weekStartKyiv = (now = new Date()): Date => {
    const kyiv = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Kyiv" }));
    const offsetMs = kyiv.getTime() - now.getTime();
    const day = (kyiv.getDay() + 6) % 7;
    const start = new Date(kyiv);
    start.setDate(kyiv.getDate() - day);
    start.setHours(0, 0, 0, 0);
    return new Date(start.getTime() - offsetMs);
};

export const rpcError = (statusCode: HttpStatus, message: string, extra?: Record<string, string | number>) =>
    new RpcException({ statusCode, message, ...extra });

type WalletField = "balance" | "bonus" | "affiliate";

const FIELD_BY_KIND: Record<TransactionKind, WalletField> = {
    [TransactionKind.BALANCE]: "balance",
    [TransactionKind.BONUS]: "bonus",
    [TransactionKind.AFFILIATE]: "affiliate",
};

export interface LedgerEntry {
    userId: string;
    kind: TransactionKind;
    amount: number;
    type: TransactionType;
    projectId?: string | null;
    withdrawalId?: string | null;
    description?: string | null;
    idempotencyKey?: string | null;
    actorId?: string | null;
}

export interface WalletSummary {
    balance: number;
    bonus: number;
    affiliate: number;
    pendingWithdrawals: number;
    totalBonusEarned: number;
}

@Injectable()
export class WalletService {
    constructor(
        private readonly dataSource: DataSource,
        @InjectRepository(Wallet) private readonly walletRepo: Repository<Wallet>,
        @InjectRepository(WalletTransaction) private readonly txRepo: Repository<WalletTransaction>,
        @InjectRepository(Withdrawal) private readonly withdrawalRepo: Repository<Withdrawal>,
        private readonly notifier: Notifier,
    ) { }

    async lockWallet(manager: EntityManager, userId: string): Promise<Wallet> {
        await manager
            .createQueryBuilder()
            .insert()
            .into(Wallet)
            .values({ userId })
            .orIgnore()
            .execute();

        return manager.getRepository(Wallet).findOneOrFail({
            where: { userId },
            lock: { mode: "pessimistic_write" },
        });
    }

    async apply(manager: EntityManager, entry: LedgerEntry): Promise<boolean> {
        if (!Number.isInteger(entry.amount) || entry.amount === 0) {
            throw rpcError(HttpStatus.BAD_REQUEST, "Amount must be a non-zero integer");
        }

        const wallet = await this.lockWallet(manager, entry.userId);

        if (entry.idempotencyKey) {
            const existing = await manager.getRepository(WalletTransaction).findOne({
                where: { idempotencyKey: entry.idempotencyKey },
            });
            if (existing) return false;
        }

        const field = FIELD_BY_KIND[entry.kind];
        if (entry.amount < 0 && wallet[field] + entry.amount < 0) {
            throw rpcError(HttpStatus.BAD_REQUEST, entry.kind === TransactionKind.BONUS ? "Not enough bonuses" : "Insufficient balance", {
                code: "INSUFFICIENT_BALANCE",
                missing: entry.kind === TransactionKind.BONUS ? -(wallet[field] + entry.amount) : toUsd(-(wallet[field] + entry.amount)),
            });
        }

        wallet[field] += entry.amount;
        await manager.getRepository(Wallet).save(wallet);

        await manager.getRepository(WalletTransaction).save(
            manager.getRepository(WalletTransaction).create({
                userId: entry.userId,
                type: entry.type,
                kind: entry.kind,
                amount: entry.amount,
                projectId: entry.projectId ?? null,
                withdrawalId: entry.withdrawalId ?? null,
                description: entry.description ?? null,
                idempotencyKey: entry.idempotencyKey ?? null,
                actorId: entry.actorId ?? null,
            }),
        );

        return true;
    }

    async credit(
        manager: EntityManager,
        params: { userId: string; amountCents: number; type: TransactionType; projectId?: string; description?: string; idempotencyKey?: string },
    ): Promise<boolean> {
        return this.apply(manager, {
            userId: params.userId,
            kind: TransactionKind.BALANCE,
            amount: params.amountCents,
            type: params.type,
            projectId: params.projectId,
            description: params.description,
            idempotencyKey: params.idempotencyKey,
        });
    }

    async applyStandalone(entry: LedgerEntry): Promise<{ applied: boolean; summary: WalletSummary }> {
        const applied = await this.dataSource.transaction((manager) => this.apply(manager, entry));
        return { applied, summary: await this.getSummary(entry.userId) };
    }

    chargePro(userId: string, idempotencyKey: string) {
        return this.applyStandalone({
            userId,
            kind: TransactionKind.BALANCE,
            type: TransactionType.PRO_SUBSCRIPTION,
            amount: -toCents(PRO_MONTHLY_USD),
            description: "WorkZora Pro, 30 days",
            idempotencyKey: `pro:${idempotencyKey}`,
        });
    }

    refundPro(userId: string, idempotencyKey: string) {
        return this.applyStandalone({
            userId,
            kind: TransactionKind.BALANCE,
            type: TransactionType.PRO_REFUND,
            amount: toCents(PRO_MONTHLY_USD),
            description: "WorkZora Pro refund",
            idempotencyKey: `pro-refund:${idempotencyKey}`,
        });
    }

    async getSummary(userId: string): Promise<WalletSummary> {
        const wallet = await this.walletRepo.findOne({ where: { userId } });

        const pending = await this.withdrawalRepo
            .createQueryBuilder("w")
            .select("COALESCE(SUM(w.amount), 0)", "sum")
            .where("w.userId = :userId AND w.status = :status", { userId, status: WithdrawalStatus.PROCESSING })
            .getRawOne<{ sum: string }>();

        const earned = await this.txRepo
            .createQueryBuilder("t")
            .select("COALESCE(SUM(t.amount), 0)", "sum")
            .where("t.userId = :userId AND t.kind = :kind AND t.amount > 0 AND t.type <> :refund", {
                userId,
                kind: TransactionKind.BONUS,
                refund: TransactionType.SHOP_REFUND,
            })
            .getRawOne<{ sum: string }>();

        return {
            balance: toUsd(wallet?.balance ?? 0),
            bonus: wallet?.bonus ?? 0,
            affiliate: toUsd(wallet?.affiliate ?? 0),
            pendingWithdrawals: toUsd(Number(pending?.sum ?? 0)),
            totalBonusEarned: Number(earned?.sum ?? 0),
        };
    }

    async sumByType(userId: string, kind: TransactionKind, type: TransactionType, from?: Date): Promise<number> {
        const query = this.txRepo
            .createQueryBuilder("t")
            .select("COALESCE(SUM(t.amount), 0)", "sum")
            .where("t.userId = :userId AND t.kind = :kind AND t.type = :type", { userId, kind, type });
        if (from) query.andWhere("t.createdAt >= :from", { from });
        const row = await query.getRawOne<{ sum: string }>();
        return Number(row?.sum ?? 0);
    }

    private serializeTransaction = (row: WalletTransaction) => ({
        ...row,
        amount: row.kind === TransactionKind.BONUS ? row.amount : toUsd(row.amount),
    });

    async listTransactions(userId: string, kind: TransactionKind = TransactionKind.BALANCE, from?: string) {
        const where: FindOptionsWhere<WalletTransaction> = { userId, kind };
        if (from) where.createdAt = MoreThanOrEqual(new Date(from));

        const rows = await this.txRepo.find({ where, order: { createdAt: "DESC" }, take: 200 });
        return rows.map(this.serializeTransaction);
    }

    async adminListTransactions(params: { userId?: string; kind?: TransactionKind; type?: TransactionType; from?: string; to?: string; page?: number; limit?: number }) {
        const page = Number(params.page) || 1;
        const limit = Number(params.limit) || 20;

        const query = this.txRepo.createQueryBuilder("t").orderBy("t.createdAt", "DESC").skip((page - 1) * limit).take(limit);
        if (params.userId) query.andWhere("t.userId = :userId", { userId: params.userId });
        if (params.kind) query.andWhere("t.kind = :kind", { kind: params.kind });
        if (params.type) query.andWhere("t.type = :type", { type: params.type });
        if (params.from) query.andWhere("t.createdAt >= :from", { from: new Date(params.from) });
        if (params.to) query.andWhere("t.createdAt <= :to", { to: new Date(params.to) });

        const [rows, total] = await query.getManyAndCount();
        return { data: rows.map(this.serializeTransaction), total, page, limit, totalPages: Math.ceil(total / limit) };
    }

    async adminAdjust(params: { userId: string; kind: TransactionKind; amount: number; reason: string; adminId: string }) {
        if (params.kind === TransactionKind.AFFILIATE) {
            throw rpcError(HttpStatus.BAD_REQUEST, "Affiliate balance cannot be adjusted manually");
        }
        const amount = params.kind === TransactionKind.BONUS ? Math.trunc(params.amount) : toCents(params.amount);
        const result = await this.applyStandalone({
            userId: params.userId,
            kind: params.kind,
            amount,
            type: params.kind === TransactionKind.BONUS ? TransactionType.BONUS_ADMIN : TransactionType.BALANCE_ADMIN,
            description: params.reason,
            actorId: params.adminId,
        });

        this.notifier.notify({
            userId: params.userId,
            type: "payments",
            key: params.kind === TransactionKind.BONUS ? "bonusAdjusted" : "balanceAdjusted",
            params: { amount: params.kind === TransactionKind.BONUS ? amount : toUsd(amount).toFixed(2) },
            link: "/payment-data",
        });

        return result.summary;
    }

    async affiliateSummary(userId: string, isPro: boolean) {
        const wallet = await this.walletRepo.findOne({ where: { userId } });
        const [totalEarned, transferredThisWeek] = await Promise.all([
            this.sumByType(userId, TransactionKind.AFFILIATE, TransactionType.AFFILIATE_REWARD),
            this.sumByType(userId, TransactionKind.AFFILIATE, TransactionType.AFFILIATE_TRANSFER, weekStartKyiv()),
        ]);
        const weeklyLimit = isPro ? AFFILIATE_WEEKLY_LIMIT_USD.pro : AFFILIATE_WEEKLY_LIMIT_USD.regular;
        const usedThisWeek = toUsd(-transferredThisWeek);

        return {
            available: toUsd(wallet?.affiliate ?? 0),
            totalEarned: toUsd(totalEarned),
            weeklyLimit,
            usedThisWeek,
            remainingThisWeek: Math.max(0, weeklyLimit - usedThisWeek),
            limits: AFFILIATE_WEEKLY_LIMIT_USD,
        };
    }

    async affiliateTransfer(params: { userId: string; amount: number; isPro: boolean }) {
        const amountCents = toCents(params.amount);
        if (!Number.isFinite(amountCents) || amountCents <= 0) {
            throw rpcError(HttpStatus.BAD_REQUEST, "Amount must be positive");
        }
        const limitCents = toCents(params.isPro ? AFFILIATE_WEEKLY_LIMIT_USD.pro : AFFILIATE_WEEKLY_LIMIT_USD.regular);

        await this.dataSource.transaction(async (manager) => {
            await this.lockWallet(manager, params.userId);
            const used = -(await manager
                .getRepository(WalletTransaction)
                .createQueryBuilder("t")
                .select("COALESCE(SUM(t.amount), 0)", "sum")
                .where("t.userId = :userId AND t.kind = :kind AND t.type = :type AND t.createdAt >= :from", {
                    userId: params.userId,
                    kind: TransactionKind.AFFILIATE,
                    type: TransactionType.AFFILIATE_TRANSFER,
                    from: weekStartKyiv(),
                })
                .getRawOne<{ sum: string }>()
                .then((row) => Number(row?.sum ?? 0)));

            if (used + amountCents > limitCents) {
                throw rpcError(HttpStatus.BAD_REQUEST, "Weekly transfer limit exceeded", {
                    code: "WEEKLY_LIMIT",
                    remaining: toUsd(Math.max(0, limitCents - used)),
                });
            }

            const transferId = randomUUID();
            await this.apply(manager, {
                userId: params.userId,
                kind: TransactionKind.AFFILIATE,
                type: TransactionType.AFFILIATE_TRANSFER,
                amount: -amountCents,
                idempotencyKey: `aff-transfer-out:${transferId}`,
            });
            await this.apply(manager, {
                userId: params.userId,
                kind: TransactionKind.BALANCE,
                type: TransactionType.AFFILIATE_TRANSFER,
                amount: amountCents,
                idempotencyKey: `aff-transfer-in:${transferId}`,
            });
        });

        return this.affiliateSummary(params.userId, params.isPro);
    }

    async listWithdrawals(userId: string, from?: string) {
        const where: FindOptionsWhere<Withdrawal> = { userId };
        if (from) where.createdAt = MoreThanOrEqual(new Date(from));

        const rows = await this.withdrawalRepo.find({ where, order: { createdAt: "DESC" }, take: 200 });
        return rows.map(this.serializeWithdrawal);
    }

    async createWithdrawal(params: { userId: string; amount: number; maskedCard: string; cardId?: string }) {
        const amountCents = toCents(params.amount);
        if (!Number.isFinite(amountCents) || amountCents < toCents(MIN_WITHDRAWAL_USD)) {
            throw rpcError(HttpStatus.BAD_REQUEST, `Minimum withdrawal amount is $${MIN_WITHDRAWAL_USD}`);
        }

        const withdrawal = await this.dataSource.transaction(async (manager) => {
            const created = await manager.getRepository(Withdrawal).save(
                manager.getRepository(Withdrawal).create({
                    userId: params.userId,
                    amount: amountCents,
                    maskedCard: params.maskedCard,
                    cardId: params.cardId ?? null,
                }),
            );

            await this.apply(manager, {
                userId: params.userId,
                kind: TransactionKind.BALANCE,
                type: TransactionType.WITHDRAWAL,
                amount: -amountCents,
                withdrawalId: created.id,
            });

            return created;
        });

        return this.serializeWithdrawal(withdrawal);
    }

    async adminListWithdrawals(params: { status?: WithdrawalStatus; page?: number; limit?: number }) {
        const page = Number(params.page) || 1;
        const limit = Number(params.limit) || 10;

        const [rows, total] = await this.withdrawalRepo.findAndCount({
            where: params.status ? { status: params.status } : {},
            order: { createdAt: "DESC" },
            skip: (page - 1) * limit,
            take: limit,
        });

        return {
            data: rows.map(this.serializeWithdrawal),
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        };
    }

    async getWithdrawal(id: string) {
        const withdrawal = await this.withdrawalRepo.findOne({ where: { id } });
        if (!withdrawal) throw rpcError(HttpStatus.NOT_FOUND, "Withdrawal not found");
        return this.serializeWithdrawal(withdrawal);
    }

    async completeWithdrawal(id: string, adminId: string) {
        const withdrawal = await this.dataSource.transaction(async (manager) => {
            const row = await this.lockProcessingWithdrawal(manager, id);
            row.status = WithdrawalStatus.COMPLETED;
            row.processedBy = adminId;
            row.processedAt = new Date();
            return manager.getRepository(Withdrawal).save(row);
        });

        this.notifyWithdrawal(withdrawal, "withdrawalCompleted");
        return this.serializeWithdrawal(withdrawal);
    }

    async rejectWithdrawal(id: string, adminId: string, note?: string) {
        const withdrawal = await this.dataSource.transaction(async (manager) => {
            const row = await this.lockProcessingWithdrawal(manager, id);
            row.status = WithdrawalStatus.REJECTED;
            row.processedBy = adminId;
            row.processedAt = new Date();
            row.note = note ?? null;
            await manager.getRepository(Withdrawal).save(row);

            await this.apply(manager, {
                userId: row.userId,
                kind: TransactionKind.BALANCE,
                type: TransactionType.WITHDRAWAL_REFUND,
                amount: row.amount,
                withdrawalId: row.id,
                description: note ?? null,
                actorId: adminId,
            });

            return row;
        });

        this.notifyWithdrawal(withdrawal, "withdrawalRejected");
        return this.serializeWithdrawal(withdrawal);
    }

    private notifyWithdrawal(withdrawal: Withdrawal, key: "withdrawalCompleted" | "withdrawalRejected") {
        this.notifier.notify({
            userId: withdrawal.userId,
            type: "payments",
            key,
            params: { amount: (withdrawal.amount / 100).toFixed(2) },
            link: "/payment-data",
        });
    }

    private async lockProcessingWithdrawal(manager: EntityManager, id: string) {
        const row = await manager.getRepository(Withdrawal).findOne({
            where: { id },
            lock: { mode: "pessimistic_write" },
        });
        if (!row) throw rpcError(HttpStatus.NOT_FOUND, "Withdrawal not found");
        if (row.status !== WithdrawalStatus.PROCESSING) {
            throw rpcError(HttpStatus.BAD_REQUEST, `Withdrawal is already ${row.status}`);
        }
        return row;
    }

    private serializeWithdrawal = (row: Withdrawal) => ({ ...row, amount: toUsd(row.amount) });
}

import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

export enum TransactionType {
    PROJECT_PAYOUT = "project_payout",
    WITHDRAWAL = "withdrawal",
    WITHDRAWAL_REFUND = "withdrawal_refund",
    BONUS = "bonus",
    DEPOSIT = "deposit",
    ESCROW_HOLD = "escrow_hold",
    ESCROW_REFUND = "escrow_refund",
    AFFILIATE_REWARD = "affiliate_reward",
    AFFILIATE_TRANSFER = "affiliate_transfer",
    BONUS_ACHIEVEMENT = "bonus_achievement",
    BONUS_PROMO = "bonus_promo",
    BONUS_REFERRAL = "bonus_referral",
    BONUS_ADMIN = "bonus_admin",
    BALANCE_ADMIN = "balance_admin",
    SHOP_PURCHASE = "shop_purchase",
    SHOP_REFUND = "shop_refund",
    PRO_SUBSCRIPTION = "pro_subscription",
    PRO_REFUND = "pro_refund",
}

export enum TransactionKind {
    BALANCE = "balance",
    BONUS = "bonus",
    AFFILIATE = "affiliate",
}

@Entity({ schema: "wallet", name: "transactions" })
export class WalletTransaction {
    @PrimaryGeneratedColumn("uuid")
    id!: string;

    @Index()
    @Column("uuid")
    userId!: string;

    @Column({ type: "enum", enum: TransactionType })
    type!: TransactionType;

    @Column({ type: "enum", enum: TransactionKind, default: TransactionKind.BALANCE })
    kind!: TransactionKind;

    @Column({ type: "int" })
    amount!: number;

    @Column({ type: "uuid", nullable: true })
    projectId!: string | null;

    @Column({ type: "uuid", nullable: true })
    withdrawalId!: string | null;

    @Column({ type: "varchar", nullable: true })
    description!: string | null;

    @Index({ unique: true, where: '"idempotencyKey" IS NOT NULL' })
    @Column({ type: "varchar", length: 200, nullable: true })
    idempotencyKey!: string | null;

    @Column({ type: "uuid", nullable: true })
    actorId!: string | null;

    @CreateDateColumn()
    createdAt!: Date;
}

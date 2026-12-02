import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

export enum EscrowStatus {
    CREATED,
    HELD,
    DISPUTED,
    CAPTURED,
    PAID_OUT,
    REFUNDED,
    EXPIRED,
}

export type EscrowSource = "monobank" | "wallet";

export enum WonDispute {
    CLIENT, FREELANCER
}

@Entity({ schema: "invoice" })
export class Invoice {
    @PrimaryGeneratedColumn("uuid")
    id!: string;

    @Column({ type: "varchar", nullable: true })
    monobankInvoiceId!: string | null;

    @Column({ type: "varchar", length: 20, default: "monobank" })
    source!: EscrowSource;

    @Column()
    amount!: number;

    @Column()
    commissionAmount!: number;

    @Column()
    currencyCode!: number;

    @Column()
    projectId!: string;

    @Column()
    clientId!: string;

    @Column()
    freelancerId!: string;

    @Column({
        type: 'enum',
        enum: EscrowStatus,
        default: EscrowStatus.CREATED,
    })
    status!: EscrowStatus;

    @Column({
        nullable: true,
        default: null
    })
    disputeReason?: string;

    @Column({
        type: 'enum',
        enum: WonDispute,
        nullable: true
    })
    wonDispute?: WonDispute;

    @CreateDateColumn()
    createdAt!: Date;

    @UpdateDateColumn()
    updatedAt!: Date;
}
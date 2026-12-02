import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

export enum DepositStatus {
    CREATED = "created",
    SUCCESS = "success",
    FAILURE = "failure",
    EXPIRED = "expired",
}

@Entity({ schema: "wallet", name: "deposits" })
export class Deposit {
    @PrimaryGeneratedColumn("uuid")
    id!: string;

    @Index()
    @Column("uuid")
    userId!: string;

    @Column({ type: "int" })
    amount!: number;

    @Index({ unique: true })
    @Column({ type: "varchar", length: 100 })
    monobankInvoiceId!: string;

    @Column({ type: "enum", enum: DepositStatus, default: DepositStatus.CREATED })
    status!: DepositStatus;

    @Column({ type: "uuid", nullable: true })
    projectId!: string | null;

    @CreateDateColumn()
    createdAt!: Date;

    @UpdateDateColumn()
    updatedAt!: Date;
}

export type TransactionKind = "balance" | "bonus" | "affiliate";

export interface FinanceUser {
    id: string;
    email?: string;
    firstName: string;
    lastName: string;
}

export interface LedgerTransaction {
    id: string;
    userId: string;
    type: string;
    kind: TransactionKind;
    amount: number;
    projectId: string | null;
    description: string | null;
    actorId: string | null;
    createdAt: string;
    user: FinanceUser | null;
    actor: FinanceUser | null;
}

export interface AdminUserWallet {
    user: FinanceUser & { email: string; role: string };
    wallet: WalletSummary;
}

export interface WalletSummary {
    balance: number;
    bonus: number;
    affiliate: number;
    pendingWithdrawals: number;
    totalBonusEarned: number;
}

export const EscrowStatus = {
    CREATED: 0,
    HELD: 1,
    DISPUTED: 2,
    CAPTURED: 3,
    PAID_OUT: 4,
    REFUNDED: 5,
    EXPIRED: 6,
} as const;

export type EscrowStatus = (typeof EscrowStatus)[keyof typeof EscrowStatus];

export const WonDispute = {
    CLIENT: 0,
    FREELANCER: 1,
} as const;

export type WonDispute = (typeof WonDispute)[keyof typeof WonDispute];

export interface EscrowRow {
    id: string;
    projectId: string;
    projectTitle: string | null;
    amount: number;
    commissionAmount: number;
    source: "monobank" | "wallet";
    status: EscrowStatus;
    disputeReason: string | null;
    clientId: string;
    freelancerId: string;
    client: FinanceUser | null;
    freelancer: FinanceUser | null;
    updatedAt: string;
}

export interface Paginated<T> {
    data: T[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
}

export interface TransactionsParams {
    email?: string;
    kind?: TransactionKind;
    page: number;
    limit: number;
}

export interface AdjustPayload {
    email: string;
    kind: "balance" | "bonus";
    amount: number;
    reason: string;
}

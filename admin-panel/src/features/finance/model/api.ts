import { api } from "@/shared/http";
import type { AdjustPayload, AdminUserWallet, EscrowRow, EscrowStatus, LedgerTransaction, Paginated, TransactionsParams, WalletSummary, WonDispute } from "./types";

export const getTransactions = async (params: TransactionsParams) =>
    (await api.get<Paginated<LedgerTransaction>>("/wallet/admin/transactions", { params })).data;

export const getUserWallet = async (email: string) =>
    (await api.get<AdminUserWallet>("/wallet/admin/wallet", { params: { email } })).data;

export const adjustWallet = async (data: AdjustPayload) =>
    (await api.post<WalletSummary>("/wallet/admin/adjust", data)).data;

export const getEscrows = async (params: { status?: EscrowStatus; page: number; limit: number }) =>
    (await api.get<Paginated<EscrowRow>>("/escrow/admin/list", { params })).data;

export const resolveDispute = async ({ id, decision, note }: { id: string; decision: WonDispute; note?: string }) =>
    (await api.post(`/escrow/${id}/dispute/resolve`, { decision, note })).data;

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adjustWallet, getEscrows, getTransactions, getUserWallet, resolveDispute } from "./api";
import type { EscrowStatus, TransactionsParams } from "./types";

export const FINANCE_KEYS = {
    all: ["finance"] as const,
    transactions: (params: TransactionsParams) => [...FINANCE_KEYS.all, "transactions", params] as const,
    wallet: (email: string) => [...FINANCE_KEYS.all, "wallet", email] as const,
    escrows: (params: { status?: EscrowStatus; page: number; limit: number }) => [...FINANCE_KEYS.all, "escrows", params] as const,
};

export const useTransactions = (params: TransactionsParams) =>
    useQuery({
        queryKey: FINANCE_KEYS.transactions(params),
        queryFn: () => getTransactions(params),
        placeholderData: (previous) => previous,
        retry: false,
    });

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export const useUserWallet = (email: string) =>
    useQuery({
        queryKey: FINANCE_KEYS.wallet(email),
        queryFn: () => getUserWallet(email),
        enabled: isEmail(email),
        retry: false,
    });

export const useEscrows = (params: { status?: EscrowStatus; page: number; limit: number }) =>
    useQuery({
        queryKey: FINANCE_KEYS.escrows(params),
        queryFn: () => getEscrows(params),
        placeholderData: (previous) => previous,
        retry: false,
    });

const useInvalidateFinance = () => {
    const queryClient = useQueryClient();
    return () => queryClient.invalidateQueries({ queryKey: FINANCE_KEYS.all });
};

export const useAdjustWallet = () => {
    const invalidate = useInvalidateFinance();
    return useMutation({ mutationFn: adjustWallet, onSuccess: invalidate });
};

export const useResolveDispute = () => {
    const invalidate = useInvalidateFinance();
    return useMutation({ mutationFn: resolveDispute, onSuccess: invalidate });
};

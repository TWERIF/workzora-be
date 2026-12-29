import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import Pagination from "@/shared/components/Pagination";
import { formatDate, formatUsd } from "@/shared/utils/format";
import { useState } from "react";
import type { TransactionKind } from "../model/types";
import { isEmail, useTransactions } from "../model/useFinance";
import { AdjustDialog } from "./AdjustDialog";

const LIMIT = 20;

const KINDS: { value: TransactionKind | undefined; label: string }[] = [
    { value: undefined, label: "Усі" },
    { value: "balance", label: "Баланс" },
    { value: "bonus", label: "Бонуси" },
    { value: "affiliate", label: "Партнерський" },
];

export const TYPE_LABELS: Record<string, string> = {
    project_payout: "Виплата за проєкт",
    withdrawal: "Виведення",
    withdrawal_refund: "Повернення виведення",
    bonus: "Бонуси",
    deposit: "Поповнення",
    escrow_hold: "Резерв під проєкт",
    escrow_refund: "Повернення резерву",
    affiliate_reward: "Партнерська винагорода",
    affiliate_transfer: "Переказ з партнерського",
    bonus_achievement: "Досягнення",
    bonus_promo: "Промокод",
    bonus_referral: "Реферальний бонус",
    bonus_admin: "Коригування бонусів",
    balance_admin: "Коригування балансу",
    shop_purchase: "Покупка в магазині",
    pro_subscription: "Підписка Pro",
    pro_refund: "Повернення за Pro",
    shop_refund: "Повернення з магазину",
};

export const TransactionsTab = () => {
    const [page, setPage] = useState(1);
    const [kind, setKind] = useState<TransactionKind | undefined>(undefined);
    const [email, setEmail] = useState("");
    const [isAdjustOpen, setIsAdjustOpen] = useState(false);
    const filterEmail = isEmail(email.trim()) ? email.trim() : undefined;

    const { data, isLoading, isFetching, isError } = useTransactions({ page, limit: LIMIT, kind, email: filterEmail });
    const rows = data?.data ?? [];

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                {KINDS.map((item) => (
                    <Button
                        key={item.label}
                        variant={item.value === kind ? "default" : "outline"}
                        onClick={() => {
                            setKind(item.value);
                            setPage(1);
                        }}
                    >
                        {item.label}
                    </Button>
                ))}
                <Input
                    className="max-w-xs"
                    type="email"
                    placeholder="Фільтр за email користувача"
                    value={email}
                    onChange={(event) => {
                        setEmail(event.target.value);
                        setPage(1);
                    }}
                />
                <Button className="ml-auto" onClick={() => setIsAdjustOpen(true)}>
                    Коригування
                </Button>
            </div>

            {isError && filterEmail ? (
                <p className="rounded-xl border border-dashed border-border py-16 text-center text-sm text-muted-foreground">Користувача з таким email не знайдено</p>
            ) : isLoading ? (
                <Skeleton className="h-64 w-full rounded-xl" />
            ) : rows.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border py-16 text-center text-sm text-muted-foreground">Транзакцій не знайдено</p>
            ) : (
                <div className="overflow-x-auto rounded-xl border border-border">
                    <table className="w-full text-left text-sm">
                        <thead className="bg-muted/50 text-muted-foreground">
                            <tr>
                                <th className="px-3 py-2">Дата</th>
                                <th className="px-3 py-2">Користувач</th>
                                <th className="px-3 py-2">Тип</th>
                                <th className="px-3 py-2">Сума</th>
                                <th className="px-3 py-2">Опис</th>
                                <th className="px-3 py-2">Ініціатор</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row) => (
                                <tr key={row.id} className="border-t border-border">
                                    <td className="px-3 py-2 whitespace-nowrap">{formatDate(row.createdAt)}</td>
                                    <td className="px-3 py-2">
                                        <button
                                            type="button"
                                            className="text-left hover:underline disabled:no-underline"
                                            disabled={!row.user?.email}
                                            onClick={() => {
                                                setEmail(row.user?.email ?? "");
                                                setPage(1);
                                            }}
                                        >
                                            <span className="block">{row.user ? `${row.user.firstName} ${row.user.lastName}`.trim() || row.user.email : "Видалений користувач"}</span>
                                            {row.user?.email && <span className="block text-xs text-muted-foreground">{row.user.email}</span>}
                                        </button>
                                    </td>
                                    <td className="px-3 py-2">{TYPE_LABELS[row.type] ?? row.type}</td>
                                    <td className={`px-3 py-2 tabular-nums ${row.amount > 0 ? "text-green-600" : "text-foreground"}`}>
                                        {row.kind === "bonus" ? `${row.amount > 0 ? "+" : ""}${row.amount} б.` : formatUsd(row.amount)}
                                    </td>
                                    <td className="px-3 py-2 text-muted-foreground">{row.description ?? "—"}</td>
                                    <td className="px-3 py-2 text-muted-foreground">{row.actor?.email ?? (row.actorId ? row.actorId : "Система")}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            <Pagination page={page} totalPages={Number(data?.totalPages ?? 1)} disabled={isFetching} onChange={setPage} />

            {isAdjustOpen && <AdjustDialog open initialEmail={filterEmail} onOpenChange={setIsAdjustOpen} />}
        </div>
    );
};

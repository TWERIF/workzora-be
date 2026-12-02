import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import Pagination from "@/shared/components/Pagination";
import { formatDate, formatUsd } from "@/shared/utils/format";
import { useState } from "react";
import { EscrowStatus, WonDispute, type EscrowRow } from "../model/types";
import { useEscrows, useResolveDispute } from "../model/useFinance";

const LIMIT = 12;

export const ESCROW_STATUS_LABELS: Record<EscrowStatus, string> = {
    [EscrowStatus.CREATED]: "Очікує оплати",
    [EscrowStatus.HELD]: "Зарезервовано",
    [EscrowStatus.DISPUTED]: "Спір",
    [EscrowStatus.CAPTURED]: "Підтверджено",
    [EscrowStatus.PAID_OUT]: "Виплачено",
    [EscrowStatus.REFUNDED]: "Повернено клієнту",
    [EscrowStatus.EXPIRED]: "Прострочено",
};

const FILTERS: EscrowStatus[] = [EscrowStatus.DISPUTED, EscrowStatus.HELD, EscrowStatus.PAID_OUT, EscrowStatus.REFUNDED];

const fullName = (user: EscrowRow["client"]) => (user ? `${user.firstName} ${user.lastName}`.trim() : "—");

const DisputeCard = ({ row }: { row: EscrowRow }) => {
    const [note, setNote] = useState("");
    const mutation = useResolveDispute();

    const resolve = (decision: WonDispute) => {
        const winner = decision === WonDispute.CLIENT ? "клієнта" : "фрилансера";
        if (!window.confirm(`Вирішити спір на користь ${winner}?`)) return;
        mutation.mutate({ id: row.id, decision, note: note.trim() || undefined });
    };

    return (
        <div className="space-y-3 rounded-xl border border-border p-4">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="font-medium text-foreground">{row.projectTitle ?? row.projectId}</p>
                    <p className="text-sm text-muted-foreground">
                        Клієнт: {fullName(row.client)} · Фрилансер: {fullName(row.freelancer)}
                    </p>
                </div>
                <div className="text-right">
                    <p className="font-semibold tabular-nums">{formatUsd(row.amount / 100)}</p>
                    <p className="text-xs text-muted-foreground">
                        {ESCROW_STATUS_LABELS[row.status]} · {row.source === "wallet" ? "з балансу" : "Monobank"} · {formatDate(row.updatedAt)}
                    </p>
                </div>
            </div>

            {row.disputeReason && <p className="whitespace-pre-line rounded-lg bg-muted/50 p-3 text-sm">{row.disputeReason}</p>}

            {row.status === EscrowStatus.DISPUTED && (
                <>
                    <Textarea placeholder="Коментар до рішення" value={note} onChange={(event) => setNote(event.target.value)} />
                    <div className="flex flex-wrap gap-2">
                        <Button variant="outline" disabled={mutation.isPending} onClick={() => resolve(WonDispute.CLIENT)}>
                            Повернути клієнту
                        </Button>
                        <Button disabled={mutation.isPending} onClick={() => resolve(WonDispute.FREELANCER)}>
                            Виплатити фрилансеру
                        </Button>
                    </div>
                    {mutation.error && <p className="text-sm text-destructive">Не вдалося вирішити спір</p>}
                </>
            )}
        </div>
    );
};

export const EscrowsTab = () => {
    const [page, setPage] = useState(1);
    const [status, setStatus] = useState<EscrowStatus>(EscrowStatus.DISPUTED);
    const { data, isLoading, isFetching } = useEscrows({ status, page, limit: LIMIT });
    const rows = data?.data ?? [];

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
                {FILTERS.map((item) => (
                    <Button
                        key={item}
                        variant={item === status ? "default" : "outline"}
                        onClick={() => {
                            setStatus(item);
                            setPage(1);
                        }}
                    >
                        {ESCROW_STATUS_LABELS[item]}
                    </Button>
                ))}
            </div>

            {isLoading ? (
                <Skeleton className="h-64 w-full rounded-xl" />
            ) : rows.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border py-16 text-center text-sm text-muted-foreground">Записів не знайдено</p>
            ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                    {rows.map((row) => (
                        <DisputeCard key={row.id} row={row} />
                    ))}
                </div>
            )}

            <Pagination page={page} totalPages={Number(data?.totalPages ?? 1)} disabled={isFetching} onChange={setPage} />
        </div>
    );
};

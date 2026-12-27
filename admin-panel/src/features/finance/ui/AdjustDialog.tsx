import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatUsd } from "@/shared/utils/format";
import { useState } from "react";
import { isEmail, useAdjustWallet, useUserWallet } from "../model/useFinance";

interface AdjustDialogProps {
    open: boolean;
    initialEmail?: string;
    onOpenChange: (open: boolean) => void;
}

export const AdjustDialog = ({ open, initialEmail = "", onOpenChange }: AdjustDialogProps) => {
    const [email, setEmail] = useState(initialEmail);
    const [kind, setKind] = useState<"balance" | "bonus">("bonus");
    const [amount, setAmount] = useState("");
    const [reason, setReason] = useState("");
    const trimmedEmail = email.trim();
    const { data: target, isError: isNotFound, isFetching: isLookingUp } = useUserWallet(trimmedEmail);
    const mutation = useAdjustWallet();

    const value = Number(amount.replace(",", "."));
    const isValid = Boolean(target) && Number.isFinite(value) && value !== 0 && reason.trim().length >= 3;

    const submit = () => {
        if (!isValid) return;
        mutation.mutate(
            { email: trimmedEmail, kind, amount: value, reason: reason.trim() },
            {
                onSuccess: () => {
                    setAmount("");
                    setReason("");
                    onOpenChange(false);
                },
            },
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Коригування гаманця</DialogTitle>
                    <DialogDescription>Додатна сума нараховує, відʼємна списує. Причина бачить користувач в історії.</DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <Input type="email" placeholder="Email користувача" value={email} onChange={(event) => setEmail(event.target.value)} />

                    {isEmail(trimmedEmail) && isNotFound && !isLookingUp && <p className="text-sm text-destructive">Користувача з таким email не знайдено</p>}

                    {target && (
                        <div className="text-sm text-muted-foreground">
                            <p className="font-medium text-foreground">
                                {`${target.user.firstName} ${target.user.lastName}`.trim() || target.user.email} · {target.user.role}
                            </p>
                            <p>
                                Баланс {formatUsd(target.wallet.balance)} · Бонуси {target.wallet.bonus} · Партнерський {formatUsd(target.wallet.affiliate)}
                            </p>
                        </div>
                    )}

                    <div className="flex gap-2">
                        <Button variant={kind === "bonus" ? "default" : "outline"} onClick={() => setKind("bonus")}>
                            Бонуси
                        </Button>
                        <Button variant={kind === "balance" ? "default" : "outline"} onClick={() => setKind("balance")}>
                            Баланс, $
                        </Button>
                    </div>

                    <Input
                        inputMode="decimal"
                        placeholder={kind === "bonus" ? "Кількість бонусів, напр. 100 або -50" : "Сума в USD, напр. 10 або -5.5"}
                        value={amount}
                        onChange={(event) => setAmount(event.target.value)}
                    />

                    <Textarea placeholder="Причина" value={reason} onChange={(event) => setReason(event.target.value)} />

                    {mutation.error && <p className="text-sm text-destructive">Не вдалося виконати коригування</p>}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Скасувати
                    </Button>
                    <Button disabled={!isValid || mutation.isPending} onClick={submit}>
                        Застосувати
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

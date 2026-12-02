import { Button } from "@/components/ui/button";
import { EscrowsTab } from "@/features/finance/ui/EscrowsTab";
import { TransactionsTab } from "@/features/finance/ui/TransactionsTab";
import { useState } from "react";

type Tab = "transactions" | "escrows";

export default function FinancePage() {
    const [tab, setTab] = useState<Tab>("transactions");

    return (
        <div className="mx-auto mt-10 max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
            <div className="mb-6">
                <h1 className="text-2xl font-semibold tracking-tight text-foreground">Фінанси</h1>
                <p className="mt-1 text-sm text-muted-foreground">Рух коштів і бонусів, коригування гаманців, спори за ескроу</p>
            </div>

            <div className="mb-6 flex gap-2">
                <Button variant={tab === "transactions" ? "default" : "outline"} onClick={() => setTab("transactions")}>
                    Транзакції
                </Button>
                <Button variant={tab === "escrows" ? "default" : "outline"} onClick={() => setTab("escrows")}>
                    Ескроу і спори
                </Button>
            </div>

            {tab === "transactions" ? <TransactionsTab /> : <EscrowsTab />}
        </div>
    );
}

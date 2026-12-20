import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { ShopSlot } from "@/features/rewards/model/api";
import {
    useAchievementSettings,
    usePromoCodes,
    useSavePromoCode,
    useSaveShopItem,
    useShopItems,
    useUpdateAchievement,
} from "@/features/rewards/model/useRewards";
import { formatDate } from "@/shared/utils/format";
import { useState } from "react";

type Tab = "achievements" | "promo" | "shop";

const ROLE_LABELS = { any: "Усі", freelancer: "Фрилансер", client: "Клієнт" } as const;
const SLOTS: ShopSlot[] = ["frame", "background", "role", "name_highlight", "name_glow", "badge"];

const AchievementsTab = () => {
    const { data, isLoading } = useAchievementSettings();
    const update = useUpdateAchievement();
    const [drafts, setDrafts] = useState<Record<string, string>>({});

    if (isLoading) return <Skeleton className="h-64 w-full rounded-xl" />;

    return (
        <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-sm">
                <thead className="bg-muted/50 text-muted-foreground">
                    <tr>
                        <th className="px-3 py-2">Код</th>
                        <th className="px-3 py-2">Роль</th>
                        <th className="px-3 py-2">Категорія</th>
                        <th className="px-3 py-2">Ціль</th>
                        <th className="px-3 py-2">Бонуси</th>
                        <th className="px-3 py-2">Стан</th>
                    </tr>
                </thead>
                <tbody>
                    {(data ?? []).map((item) => (
                        <tr key={item.code} className="border-t border-border">
                            <td className="px-3 py-2 font-mono">{item.code}</td>
                            <td className="px-3 py-2">{ROLE_LABELS[item.role]}</td>
                            <td className="px-3 py-2">{item.category}</td>
                            <td className="px-3 py-2 tabular-nums">{item.target}</td>
                            <td className="px-3 py-2">
                                <div className="flex items-center gap-2">
                                    <Input
                                        className="w-24"
                                        inputMode="numeric"
                                        value={drafts[item.code] ?? String(item.reward)}
                                        onChange={(event) => setDrafts((current) => ({ ...current, [item.code]: event.target.value }))}
                                    />
                                    {drafts[item.code] !== undefined && drafts[item.code] !== String(item.reward) && (
                                        <Button
                                            size="sm"
                                            disabled={update.isPending || !/^\d+$/.test(drafts[item.code])}
                                            onClick={() =>
                                                update.mutate(
                                                    { code: item.code, reward: Number(drafts[item.code]) },
                                                    { onSuccess: () => setDrafts(({ [item.code]: _saved, ...rest }) => rest) },
                                                )
                                            }
                                        >
                                            Зберегти
                                        </Button>
                                    )}
                                </div>
                            </td>
                            <td className="px-3 py-2">
                                <Button
                                    size="sm"
                                    variant={item.isActive ? "outline" : "default"}
                                    disabled={update.isPending}
                                    onClick={() => update.mutate({ code: item.code, isActive: !item.isActive })}
                                >
                                    {item.isActive ? "Вимкнути" : "Увімкнути"}
                                </Button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

const PromoTab = () => {
    const { data, isLoading } = usePromoCodes();
    const save = useSavePromoCode();
    const [code, setCode] = useState("");
    const [reward, setReward] = useState("");
    const [maxUses, setMaxUses] = useState("");
    const [expiresAt, setExpiresAt] = useState("");

    const isValid = /^[A-Za-z0-9_-]{3,40}$/.test(code) && /^\d+$/.test(reward) && Number(reward) > 0 && (!maxUses || /^\d+$/.test(maxUses));

    const create = () =>
        save.mutate(
            {
                code,
                reward: Number(reward),
                maxUses: maxUses ? Number(maxUses) : null,
                expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
                isActive: true,
            },
            {
                onSuccess: () => {
                    setCode("");
                    setReward("");
                    setMaxUses("");
                    setExpiresAt("");
                },
            },
        );

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border p-4">
                <Input className="w-44" placeholder="Код" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} />
                <Input className="w-32" placeholder="Бонуси" inputMode="numeric" value={reward} onChange={(event) => setReward(event.target.value)} />
                <Input className="w-40" placeholder="Ліміт використань" inputMode="numeric" value={maxUses} onChange={(event) => setMaxUses(event.target.value)} />
                <Input className="w-44" type="date" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} />
                <Button disabled={!isValid || save.isPending} onClick={create}>
                    Створити
                </Button>
                {save.error && <p className="text-sm text-destructive">Не вдалося зберегти промокод</p>}
            </div>

            {isLoading ? (
                <Skeleton className="h-40 w-full rounded-xl" />
            ) : (
                <div className="overflow-x-auto rounded-xl border border-border">
                    <table className="w-full text-left text-sm">
                        <thead className="bg-muted/50 text-muted-foreground">
                            <tr>
                                <th className="px-3 py-2">Код</th>
                                <th className="px-3 py-2">Бонуси</th>
                                <th className="px-3 py-2">Використано</th>
                                <th className="px-3 py-2">Діє до</th>
                                <th className="px-3 py-2">Стан</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(data ?? []).map((promo) => (
                                <tr key={promo.id} className="border-t border-border">
                                    <td className="px-3 py-2 font-mono">{promo.code}</td>
                                    <td className="px-3 py-2 tabular-nums">{promo.reward}</td>
                                    <td className="px-3 py-2 tabular-nums">
                                        {promo.usedCount}
                                        {promo.maxUses ? ` / ${promo.maxUses}` : ""}
                                    </td>
                                    <td className="px-3 py-2">{promo.expiresAt ? formatDate(promo.expiresAt) : "—"}</td>
                                    <td className="px-3 py-2">
                                        <Button
                                            size="sm"
                                            variant={promo.isActive ? "outline" : "default"}
                                            disabled={save.isPending}
                                            onClick={() => save.mutate({ id: promo.id, code: promo.code, reward: promo.reward, maxUses: promo.maxUses, expiresAt: promo.expiresAt, isActive: !promo.isActive })}
                                        >
                                            {promo.isActive ? "Вимкнути" : "Увімкнути"}
                                        </Button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
};

const ShopTab = () => {
    const { data, isLoading } = useShopItems();
    const save = useSaveShopItem();
    const [slot, setSlot] = useState<ShopSlot>("frame");
    const [code, setCode] = useState("");
    const [price, setPrice] = useState("");
    const [assetUrl, setAssetUrl] = useState("");

    const isValid = /^[a-z0-9_]{2,40}$/.test(code) && /^\d+$/.test(price);

    const create = () =>
        save.mutate(
            { slot, code, price: Number(price), assetUrl: assetUrl.trim() || null, isActive: true, sortOrder: 0 },
            {
                onSuccess: () => {
                    setCode("");
                    setPrice("");
                    setAssetUrl("");
                },
            },
        );

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border p-4">
                <select
                    className="h-10 rounded-md border border-border bg-transparent px-2 text-sm"
                    value={slot}
                    onChange={(event) => setSlot(event.target.value as ShopSlot)}
                >
                    {SLOTS.map((item) => (
                        <option key={item} value={item}>
                            {item}
                        </option>
                    ))}
                </select>
                <Input className="w-44" placeholder="code_name" value={code} onChange={(event) => setCode(event.target.value)} />
                <Input className="w-28" placeholder="Ціна" inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value)} />
                <Input className="w-64" placeholder="URL зображення (необовʼязково)" value={assetUrl} onChange={(event) => setAssetUrl(event.target.value)} />
                <Button disabled={!isValid || save.isPending} onClick={create}>
                    Додати
                </Button>
                {save.error && <p className="text-sm text-destructive">Не вдалося зберегти предмет</p>}
            </div>
            <p className="text-xs text-muted-foreground">
                Новий предмет без зображення потребує стилю на сайті (ролі, підсвітка і світіння імені). Назви предметів беруться з перекладів сайту за кодом.
            </p>

            {isLoading ? (
                <Skeleton className="h-40 w-full rounded-xl" />
            ) : (
                <div className="overflow-x-auto rounded-xl border border-border">
                    <table className="w-full text-left text-sm">
                        <thead className="bg-muted/50 text-muted-foreground">
                            <tr>
                                <th className="px-3 py-2">Слот</th>
                                <th className="px-3 py-2">Код</th>
                                <th className="px-3 py-2">Ціна</th>
                                <th className="px-3 py-2">Зображення</th>
                                <th className="px-3 py-2">Стан</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(data ?? []).map((item) => (
                                <tr key={item.id} className="border-t border-border">
                                    <td className="px-3 py-2">{item.slot}</td>
                                    <td className="px-3 py-2 font-mono">{item.code}</td>
                                    <td className="px-3 py-2 tabular-nums">{item.price}</td>
                                    <td className="px-3 py-2 text-muted-foreground">{item.assetUrl ?? "—"}</td>
                                    <td className="px-3 py-2">
                                        <Button
                                            size="sm"
                                            variant={item.isActive ? "outline" : "default"}
                                            disabled={save.isPending}
                                            onClick={() => save.mutate({ ...item, isActive: !item.isActive })}
                                        >
                                            {item.isActive ? "Сховати" : "Показати"}
                                        </Button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
};

export default function RewardsPage() {
    const [tab, setTab] = useState<Tab>("achievements");

    return (
        <div className="mx-auto mt-10 max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
            <div className="mb-6">
                <h1 className="text-2xl font-semibold tracking-tight text-foreground">Бонуси</h1>
                <p className="mt-1 text-sm text-muted-foreground">Нагороди за досягнення, промокоди і магазин профілю</p>
            </div>

            <div className="mb-6 flex gap-2">
                <Button variant={tab === "achievements" ? "default" : "outline"} onClick={() => setTab("achievements")}>
                    Досягнення
                </Button>
                <Button variant={tab === "promo" ? "default" : "outline"} onClick={() => setTab("promo")}>
                    Промокоди
                </Button>
                <Button variant={tab === "shop" ? "default" : "outline"} onClick={() => setTab("shop")}>
                    Магазин
                </Button>
            </div>

            {tab === "achievements" && <AchievementsTab />}
            {tab === "promo" && <PromoTab />}
            {tab === "shop" && <ShopTab />}
        </div>
    );
}

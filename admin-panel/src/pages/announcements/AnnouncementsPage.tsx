import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncements, useDeleteAnnouncement, useSaveAnnouncement } from "@/features/announcements/model/useAnnouncements";
import type { Announcement, AnnouncementInput } from "@/features/announcements/model/types";
import DeleteDialog from "@/shared/components/DeleteDialog";
import { useState } from "react";
import { toast } from "sonner";

const EMPTY: AnnouncementInput = { title: "", text: "", youtubeUrl: "", linkUrl: "", linkLabel: "", locale: null, isActive: true };
const selectClass = "h-9 rounded-md border border-input bg-transparent px-3 text-sm";
const LOCALE_LABELS: Record<string, string> = { uk: "Українська", en: "English" };

const toInput = (item: Announcement): AnnouncementInput => ({
    title: item.title,
    text: item.text,
    youtubeUrl: item.youtubeUrl ?? "",
    linkUrl: item.linkUrl ?? "",
    linkLabel: item.linkLabel ?? "",
    locale: item.locale,
    isActive: item.isActive,
});

export default function AnnouncementsPage() {
    const { data = [], isLoading } = useAnnouncements();
    const save = useSaveAnnouncement();
    const deleteMutation = useDeleteAnnouncement();
    const [editingId, setEditingId] = useState<string | undefined>();
    const [form, setForm] = useState<AnnouncementInput>(EMPTY);
    const [toDelete, setToDelete] = useState<string | null>(null);

    const set = <K extends keyof AnnouncementInput>(key: K, value: AnnouncementInput[K]) => setForm((current) => ({ ...current, [key]: value }));

    const reset = () => {
        setEditingId(undefined);
        setForm(EMPTY);
    };

    const submit = async () => {
        if (form.title.trim().length < 3) {
            toast.error("Заголовок має містити щонайменше 3 символи");
            return;
        }
        try {
            await save.mutateAsync({ id: editingId, body: form });
            toast.success(editingId ? "Оголошення оновлено" : "Оголошення створено");
            reset();
        } catch {
            toast.error("Не вдалося зберегти. Перевірте посилання на YouTube (https://www.youtube.com/... або https://youtu.be/...)");
        }
    };

    const toggle = (item: Announcement) =>
        save.mutate({ id: item.id, body: { ...toInput(item), isActive: !item.isActive } }, { onError: () => toast.error("Не вдалося змінити статус") });

    const remove = async () => {
        if (toDelete) await deleteMutation.mutateAsync(toDelete);
        if (toDelete === editingId) reset();
        setToDelete(null);
    };

    return (
        <div className="mx-auto mt-10 max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
            <div className="mb-6">
                <h1 className="text-2xl font-semibold tracking-tight text-foreground">Оголошення</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Спливне вікно на сайті з текстом, відео YouTube і кнопкою. Показується найновіше активне оголошення, кожному користувачу один раз.
                </p>
            </div>

            <div className="mb-8 grid gap-3 rounded-lg border p-4">
                <h2 className="font-medium">{editingId ? "Редагування" : "Нове оголошення"}</h2>
                <Input value={form.title} onChange={(event) => set("title", event.target.value)} placeholder="Заголовок" maxLength={160} />
                <Textarea value={form.text} onChange={(event) => set("text", event.target.value)} placeholder="Текст" rows={4} maxLength={2000} />
                <Input value={form.youtubeUrl ?? ""} onChange={(event) => set("youtubeUrl", event.target.value)} placeholder="Посилання на YouTube (необов'язково)" />
                <div className="grid gap-3 sm:grid-cols-2">
                    <Input value={form.linkUrl ?? ""} onChange={(event) => set("linkUrl", event.target.value)} placeholder="Посилання кнопки, напр. /pro (необов'язково)" />
                    <Input value={form.linkLabel ?? ""} onChange={(event) => set("linkLabel", event.target.value)} placeholder="Текст кнопки" maxLength={60} />
                </div>
                <div className="flex flex-wrap items-center gap-4">
                    <select
                        value={form.locale ?? ""}
                        onChange={(event) => set("locale", event.target.value === "uk" || event.target.value === "en" ? event.target.value : null)}
                        className={selectClass}
                        aria-label="Мова"
                    >
                        <option value="">Усі мови</option>
                        <option value="uk">Українська</option>
                        <option value="en">English</option>
                    </select>
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={form.isActive} onChange={(event) => set("isActive", event.target.checked)} />
                        Активне
                    </label>
                    <div className="ml-auto flex gap-2">
                        {editingId && (
                            <Button variant="outline" onClick={reset}>
                                Скасувати
                            </Button>
                        )}
                        <Button onClick={submit} disabled={save.isPending}>
                            {editingId ? "Зберегти" : "Створити"}
                        </Button>
                    </div>
                </div>
            </div>

            {isLoading ? (
                <p className="text-sm text-muted-foreground">Завантаження...</p>
            ) : data.length === 0 ? (
                <p className="text-sm text-muted-foreground">Оголошень ще немає</p>
            ) : (
                <div className="divide-y rounded-lg border">
                    {data.map((item) => (
                        <div key={item.id} className="flex flex-wrap items-center gap-3 p-4">
                            <div className="min-w-0 flex-1">
                                <p className="truncate font-medium">{item.title}</p>
                                <p className="text-xs text-muted-foreground">
                                    {item.locale ? LOCALE_LABELS[item.locale] : "Усі мови"}
                                    {item.youtubeUrl ? " · відео" : ""} · {new Date(item.updatedAt).toLocaleString("uk-UA")}
                                </p>
                            </div>
                            <span className={`rounded-full px-2 py-0.5 text-xs ${item.isActive ? "bg-green-100 text-green-700" : "bg-muted text-muted-foreground"}`}>
                                {item.isActive ? "Активне" : "Вимкнене"}
                            </span>
                            <Button size="sm" variant="outline" onClick={() => toggle(item)}>
                                {item.isActive ? "Вимкнути" : "Увімкнути"}
                            </Button>
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                    setEditingId(item.id);
                                    setForm(toInput(item));
                                }}
                            >
                                Редагувати
                            </Button>
                            <Button size="sm" variant="destructive" onClick={() => setToDelete(item.id)}>
                                Видалити
                            </Button>
                        </div>
                    ))}
                </div>
            )}

            <DeleteDialog open={Boolean(toDelete)} onOpenChange={(open) => !open && setToDelete(null)} onDelete={remove} />
        </div>
    );
}

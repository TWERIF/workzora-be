import { api } from "@/shared/http";

export interface AchievementSetting {
    code: string;
    role: "any" | "freelancer" | "client";
    category: string;
    target: number;
    reward: number;
    isActive: boolean;
}

export interface PromoCode {
    id: string;
    code: string;
    reward: number;
    maxUses: number | null;
    usedCount: number;
    expiresAt: string | null;
    isActive: boolean;
}

export type ShopSlot = "frame" | "background" | "role" | "name_highlight" | "name_glow" | "badge";

export interface ShopItem {
    id: string;
    slot: ShopSlot;
    code: string;
    price: number;
    assetUrl: string | null;
    isActive: boolean;
    sortOrder: number;
}

export type SavePromoPayload = Omit<PromoCode, "id" | "usedCount"> & { id?: string };
export type SaveShopItemPayload = Omit<ShopItem, "id"> & { id?: string };

export const getAchievements = async () => (await api.get<AchievementSetting[]>("/rewards/admin/achievements")).data;

export const updateAchievement = async ({ code, ...body }: { code: string; reward?: number; isActive?: boolean }) =>
    (await api.patch<AchievementSetting[]>(`/rewards/admin/achievements/${code}`, body)).data;

export const getPromoCodes = async () => (await api.get<PromoCode[]>("/rewards/admin/promo")).data;

export const savePromoCode = async (data: SavePromoPayload) => (await api.post<PromoCode>("/rewards/admin/promo", data)).data;

export const getShopItems = async () => (await api.get<ShopItem[]>("/rewards/admin/shop")).data;

export const saveShopItem = async (data: SaveShopItemPayload) => (await api.post<ShopItem>("/rewards/admin/shop", data)).data;

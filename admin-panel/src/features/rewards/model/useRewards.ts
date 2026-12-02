import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getAchievements, getPromoCodes, getShopItems, saveShopItem, savePromoCode, updateAchievement } from "./api";

export const REWARDS_KEYS = {
    all: ["rewards"] as const,
    achievements: () => [...REWARDS_KEYS.all, "achievements"] as const,
    promo: () => [...REWARDS_KEYS.all, "promo"] as const,
    shop: () => [...REWARDS_KEYS.all, "shop"] as const,
};

const useInvalidate = () => {
    const queryClient = useQueryClient();
    return () => queryClient.invalidateQueries({ queryKey: REWARDS_KEYS.all });
};

export const useAchievementSettings = () => useQuery({ queryKey: REWARDS_KEYS.achievements(), queryFn: getAchievements });

export const useUpdateAchievement = () => {
    const invalidate = useInvalidate();
    return useMutation({ mutationFn: updateAchievement, onSuccess: invalidate });
};

export const usePromoCodes = () => useQuery({ queryKey: REWARDS_KEYS.promo(), queryFn: getPromoCodes });

export const useSavePromoCode = () => {
    const invalidate = useInvalidate();
    return useMutation({ mutationFn: savePromoCode, onSuccess: invalidate });
};

export const useShopItems = () => useQuery({ queryKey: REWARDS_KEYS.shop(), queryFn: getShopItems });

export const useSaveShopItem = () => {
    const invalidate = useInvalidate();
    return useMutation({ mutationFn: saveShopItem, onSuccess: invalidate });
};

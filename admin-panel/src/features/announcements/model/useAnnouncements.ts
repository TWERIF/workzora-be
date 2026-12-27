import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createAnnouncement, deleteAnnouncement, findAnnouncements, updateAnnouncement } from "./api";
import type { AnnouncementInput } from "./types";

const KEY = ["admin-announcements"] as const;

export const useAnnouncements = () => useQuery({ queryKey: KEY, queryFn: findAnnouncements });

const useInvalidate = () => {
    const client = useQueryClient();
    return () => client.invalidateQueries({ queryKey: KEY });
};

export const useSaveAnnouncement = () => {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: ({ id, body }: { id?: string; body: AnnouncementInput }) => (id ? updateAnnouncement({ id, body }) : createAnnouncement(body)),
        onSuccess: invalidate,
    });
};

export const useDeleteAnnouncement = () => {
    const invalidate = useInvalidate();
    return useMutation({ mutationFn: deleteAnnouncement, onSuccess: invalidate });
};

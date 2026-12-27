import { api } from "@/shared/http";
import type { Announcement, AnnouncementInput } from "./types";

export const findAnnouncements = async () => (await api.get<Announcement[]>("/announcements")).data;

export const createAnnouncement = async (body: AnnouncementInput) => (await api.post<Announcement>("/announcements", body)).data;

export const updateAnnouncement = async ({ id, body }: { id: string; body: AnnouncementInput }) =>
    (await api.put<Announcement>(`/announcements/${id}`, body)).data;

export const deleteAnnouncement = async (id: string) => (await api.delete(`/announcements/${id}`)).data;

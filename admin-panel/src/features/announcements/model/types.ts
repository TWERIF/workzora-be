export interface Announcement {
    id: string;
    title: string;
    text: string;
    youtubeUrl: string | null;
    linkUrl: string | null;
    linkLabel: string | null;
    locale: "en" | "uk" | null;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
}

export type AnnouncementInput = Omit<Announcement, "id" | "createdAt" | "updatedAt">;

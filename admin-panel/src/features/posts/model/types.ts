export interface CreatePostDto {
    title: string;
    teaser: string;
    imageUrl: File | null;
    article: string;
    tag: string;
    locale: PostLocale | "";
    metaTitle: string;
    metaDescription: string;
}

export type PostLocale = "en" | "uk";


export type UpdatePostDto = Partial<CreatePostDto>;


export interface Post {
    id: string;
    userId: string;
    title: string;
    teaser: string;
    imageUrl: string;
    article: string;
    tag: string;
    locale: PostLocale | null;
    metaTitle: string | null;
    metaDescription: string | null;
    createdAt: string;
    updatedAt: string;
}
import { POST_LOCALES, POST_TAGS } from '../tags';
import type { PostLocale } from '../tags';
import {
    IsIn,
    IsNotEmpty,
    IsOptional,
    IsString,
    IsUUID,
    MaxLength
} from 'class-validator';

export class CreatePostDto {
    @IsUUID()
    userId!: string;

    @IsString()
    @IsNotEmpty()
    @MaxLength(255)
    title!: string;

    @IsIn(POST_TAGS)
    tag!: string;

    @IsString()
    imageUrl!: string;

    @IsString()
    @IsNotEmpty()
    @MaxLength(500)
    teaser!: string;

    @IsString()
    @IsNotEmpty()
    article!: string;

    @IsOptional()
    @IsIn(POST_LOCALES)
    locale?: PostLocale;

    @IsOptional()
    @IsString()
    @MaxLength(70)
    metaTitle?: string;

    @IsOptional()
    @IsString()
    @MaxLength(170)
    metaDescription?: string;
}

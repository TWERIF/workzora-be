import { POST_LOCALES } from '../tags';
import type { PostLocale } from '../tags';
import {
    IsIn,
    IsNotEmpty,
    IsOptional,
    IsString,
    IsUUID,
    MaxLength
} from 'class-validator';

export class UpdatePostDto {
    @IsUUID()
    id!: string;

    @IsString()
    @IsOptional()
    @IsNotEmpty()
    @MaxLength(255)
    title!: string;

    @IsString()
    @IsOptional()
    @IsNotEmpty()
    @MaxLength(72)
    tag!: string;

    @IsString()
    @IsOptional()
    imageUrl!: string;

    @IsString()
    @IsOptional()
    @IsNotEmpty()
    @MaxLength(500)
    teaser!: string;

    @IsString()
    @IsOptional()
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

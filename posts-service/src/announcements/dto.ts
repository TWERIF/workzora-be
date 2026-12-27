import { IsBoolean, IsIn, IsOptional, IsString, IsUrl, IsUUID, MaxLength, MinLength, ValidateIf } from 'class-validator';

export class AnnouncementDto {
    @IsString()
    @MinLength(3)
    @MaxLength(160)
    title!: string;

    @IsOptional()
    @IsString()
    @MaxLength(2000)
    text?: string;

    @IsOptional()
    @ValidateIf((_, value) => value !== null && value !== '')
    @IsUrl({ protocols: ['https'], require_protocol: true, host_whitelist: ['youtube.com', 'www.youtube.com', 'youtu.be', 'm.youtube.com'] })
    @MaxLength(300)
    youtubeUrl?: string | null;

    @IsOptional()
    @ValidateIf((_, value) => value !== null && value !== '')
    @IsString()
    @MaxLength(300)
    linkUrl?: string | null;

    @IsOptional()
    @ValidateIf((_, value) => value !== null && value !== '')
    @IsString()
    @MaxLength(60)
    linkLabel?: string | null;

    @IsOptional()
    @ValidateIf((_, value) => value !== null)
    @IsIn(['en', 'uk'])
    locale?: string | null;

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}

export class AnnouncementUpdateDto extends AnnouncementDto {
    @IsUUID()
    id!: string;
}

export class AnnouncementIdDto {
    @IsUUID()
    id!: string;
}

export class AnnouncementLocaleDto {
    @IsOptional()
    @IsIn(['en', 'uk'])
    locale?: string;
}

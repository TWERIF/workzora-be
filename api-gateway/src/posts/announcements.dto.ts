import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, IsUrl, MaxLength, MinLength, ValidateIf } from 'class-validator';

export class AnnouncementLocaleQueryDto {
  @ApiPropertyOptional({ enum: ['en', 'uk'] })
  @IsOptional()
  @IsIn(['en', 'uk'])
  locale?: string;
}

export class AnnouncementDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  text?: string;

  @ApiPropertyOptional({ description: 'YouTube link shown as an embedded video' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUrl({ protocols: ['https'], require_protocol: true, host_whitelist: ['youtube.com', 'www.youtube.com', 'youtu.be', 'm.youtube.com'] })
  @MaxLength(300)
  youtubeUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsString()
  @MaxLength(300)
  linkUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsString()
  @MaxLength(60)
  linkLabel?: string | null;

  @ApiPropertyOptional({ enum: ['en', 'uk'], nullable: true, description: 'Empty for all languages' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsIn(['en', 'uk'])
  locale?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

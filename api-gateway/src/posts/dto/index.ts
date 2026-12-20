import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUrl, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';

export const POST_TAGS = ['freelance', 'marketing', 'ai', 'telegram', 'case-studies'] as const;
export const POST_LOCALES = ['en', 'uk'] as const;

export class PostsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 10;

  @ApiPropertyOptional({ enum: POST_TAGS })
  @IsOptional()
  @IsIn(POST_TAGS)
  tag?: string;

  @ApiPropertyOptional({ description: 'Article id to leave out, for example the featured one' })
  @IsOptional()
  @IsUUID()
  exclude?: string;

  @ApiPropertyOptional({ enum: POST_LOCALES })
  @IsOptional()
  @IsIn(POST_LOCALES)
  locale?: string;
}

export class CreatePostDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  title!: string;

  @ApiProperty({ enum: POST_TAGS })
  @IsIn(POST_TAGS)
  tag!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  teaser!: string;

  @ApiProperty({ description: 'HTML' })
  @IsString()
  @MinLength(1)
  @MaxLength(200000)
  article!: string;

  @ApiPropertyOptional({ enum: POST_LOCALES, description: 'Detected from the text when empty' })
  @IsOptional()
  @IsIn(POST_LOCALES)
  locale?: string;

  @ApiPropertyOptional({ maxLength: 70 })
  @IsOptional()
  @IsString()
  @MaxLength(70)
  metaTitle?: string;

  @ApiPropertyOptional({ maxLength: 170 })
  @IsOptional()
  @IsString()
  @MaxLength(170)
  metaDescription?: string;
}

export class UpdatePostDto extends PartialType(CreatePostDto) {
  @ApiPropertyOptional({ description: 'Keep the current cover' })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  imageUrl?: string;
}

export class SearchPostsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  searchTerm?: string;
}

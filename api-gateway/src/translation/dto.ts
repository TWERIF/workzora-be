import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, IsUUID, MaxLength } from 'class-validator';

export const TRANSLATION_ENTITIES = ['project', 'bid', 'message'] as const;
export const TRANSLATION_LOCALES = ['en', 'uk'] as const;

export class TranslateBodyDto {
  @ApiProperty({ enum: TRANSLATION_ENTITIES })
  @IsIn(TRANSLATION_ENTITIES)
  entityType!: (typeof TRANSLATION_ENTITIES)[number];

  @ApiProperty()
  @IsUUID()
  entityId!: string;

  @ApiProperty({ description: 'project: title or description, bid: description, message: content' })
  @IsString()
  @MaxLength(32)
  field!: string;

  @ApiProperty({ enum: TRANSLATION_LOCALES })
  @IsIn(TRANSLATION_LOCALES)
  targetLocale!: (typeof TRANSLATION_LOCALES)[number];
}

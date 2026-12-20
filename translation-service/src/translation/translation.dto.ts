import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { ENTITY_TYPES, TARGET_LOCALES } from './translation.entity';
import type { EntityType, TargetLocale } from './translation.entity';

export class TranslateDto {
  @IsIn(ENTITY_TYPES)
  entityType!: EntityType;

  @IsUUID()
  entityId!: string;

  @IsString()
  @MaxLength(32)
  field!: string;

  @IsIn(TARGET_LOCALES)
  targetLocale!: TargetLocale;

  @IsUUID()
  userId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  role?: string;
}

import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export const TARGET_LOCALES = ['en', 'uk'] as const;
export type TargetLocale = (typeof TARGET_LOCALES)[number];

export const TRANSLATABLE_FIELDS = {
  project: ['title', 'description'],
  bid: ['description'],
  message: ['content'],
} as const;

export type EntityType = keyof typeof TRANSLATABLE_FIELDS;
export const ENTITY_TYPES = Object.keys(TRANSLATABLE_FIELDS) as EntityType[];

@Entity({ name: 'translations', schema: 'translation' })
@Index(['entityType', 'entityId', 'field', 'targetLocale', 'sourceHash'], { unique: true })
@Index(['requestedBy', 'createdAt'])
export class Translation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 16 })
  entityType!: EntityType;

  @Column({ type: 'uuid' })
  entityId!: string;

  @Column({ type: 'varchar', length: 32 })
  field!: string;

  @Column({ type: 'varchar', length: 2 })
  targetLocale!: TargetLocale;

  @Column({ type: 'char', length: 64 })
  sourceHash!: string;

  @Column({ type: 'varchar', length: 8, nullable: true })
  sourceLocale!: string | null;

  @Column({ type: 'text' })
  text!: string;

  @Column({ type: 'int' })
  characters!: number;

  @Column({ type: 'uuid' })
  requestedBy!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

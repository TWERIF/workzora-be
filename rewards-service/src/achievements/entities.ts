import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type FactType =
  | 'bid'
  | 'project_completed'
  | 'client_completed'
  | 'project_posted'
  | 'hire'
  | 'deposit'
  | 'review_received'
  | 'review_given'
  | 'kyc'
  | 'chat'
  | 'fast_reply'
  | 'referral';

export interface FactMeta {
  counterpartId?: string;
  disputed?: boolean;
}

@Entity({ schema: 'rewards', name: 'facts' })
@Index(['userId', 'type', 'refId'], { unique: true })
export class Fact {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  userId!: string;

  @Column({ type: 'varchar', length: 40 })
  type!: FactType;

  @Column({ type: 'varchar', length: 100 })
  refId!: string;

  @Column({ type: 'double precision', nullable: true })
  value!: number | null;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  meta!: FactMeta;

  @CreateDateColumn()
  createdAt!: Date;
}

@Entity({ schema: 'rewards', name: 'activity_days' })
export class ActivityDay {
  @PrimaryColumn('uuid')
  userId!: string;

  @PrimaryColumn({ type: 'date' })
  day!: string;
}

@Entity({ schema: 'rewards', name: 'snapshots' })
export class UserSnapshot {
  @PrimaryColumn('uuid')
  userId!: string;

  @Column({ type: 'int', default: 0 })
  completion!: number;

  @Column({ default: false })
  hasBasics!: boolean;

  @Column({ type: 'int', default: 0 })
  skillsCount!: number;

  @Column({ type: 'int', default: 0 })
  portfolioCount!: number;

  @Column({ type: 'double precision', default: 0 })
  rating!: number;

  @Column({ type: 'int', default: 0 })
  reviewsCount!: number;

  @UpdateDateColumn()
  updatedAt!: Date;
}

@Entity({ schema: 'rewards', name: 'user_achievements' })
export class UserAchievement {
  @PrimaryColumn('uuid')
  userId!: string;

  @PrimaryColumn({ type: 'varchar', length: 40 })
  code!: string;

  @Column({ type: 'int' })
  reward!: number;

  @Column({ default: false })
  rewardGranted!: boolean;

  @CreateDateColumn()
  completedAt!: Date;
}

@Entity({ schema: 'rewards', name: 'achievement_settings' })
export class AchievementSetting {
  @PrimaryColumn({ type: 'varchar', length: 40 })
  code!: string;

  @Column({ type: 'int' })
  reward!: number;

  @Column({ default: true })
  isActive!: boolean;

  @UpdateDateColumn()
  updatedAt!: Date;
}

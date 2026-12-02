import { HttpStatus, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { Notifier, rpcError, WalletClient } from '../common/common.module';
import { ACHIEVEMENTS, ACHIEVEMENT_BY_CODE, forRole, Metrics } from './catalog';
import { AchievementSetting, ActivityDay, Fact, FactMeta, FactType, UserAchievement, UserSnapshot } from './entities';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SnapshotUpdate {
  completion?: number;
  hasBasics?: boolean;
  skillsCount?: number;
  portfolioCount?: number;
  rating?: number;
  reviewsCount?: number;
}

const kyivDay = (date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);

const dayNumber = (day: string) => Math.round(new Date(`${day}T00:00:00Z`).getTime() / DAY_MS);

export const activityScores = (days: string[]) => {
  const numbers = [...new Set(days.map(dayNumber))].sort((a, b) => a - b);
  let bestStreak = 0;
  let streak = 0;
  let bestWeek = 0;
  let windowStart = 0;
  numbers.forEach((value, index) => {
    streak = index > 0 && numbers[index - 1] === value - 1 ? streak + 1 : 1;
    bestStreak = Math.max(bestStreak, streak);
    while (numbers[windowStart] <= value - 7) windowStart++;
    bestWeek = Math.max(bestWeek, index - windowStart + 1);
  });
  return { bestStreak, bestWeek };
};

@Injectable()
export class AchievementsService implements OnModuleInit {
  private readonly logger = new Logger(AchievementsService.name);

  constructor(
    @InjectRepository(Fact) private readonly facts: Repository<Fact>,
    @InjectRepository(ActivityDay) private readonly days: Repository<ActivityDay>,
    @InjectRepository(UserSnapshot) private readonly snapshots: Repository<UserSnapshot>,
    @InjectRepository(UserAchievement) private readonly achieved: Repository<UserAchievement>,
    @InjectRepository(AchievementSetting) private readonly settings: Repository<AchievementSetting>,
    private readonly wallet: WalletClient,
    private readonly notifier: Notifier,
  ) {}

  async onModuleInit() {
    await this.settings
      .createQueryBuilder()
      .insert()
      .values(ACHIEVEMENTS.map((item) => ({ code: item.code, reward: item.reward, isActive: true })))
      .orIgnore()
      .execute();
  }

  async addFact(userId: string, type: FactType, refId: string, value: number | null = null, meta: FactMeta = {}): Promise<boolean> {
    const result = await this.facts
      .createQueryBuilder()
      .insert()
      .values({ userId, type, refId, value, meta })
      .orIgnore()
      .returning('id')
      .execute();
    return Array.isArray(result.raw) && result.raw.length > 0;
  }

  async countFacts(userId: string, type: FactType) {
    return this.facts.count({ where: { userId, type } });
  }

  async markActive(userId: string, day = kyivDay()) {
    await this.days.createQueryBuilder().insert().values({ userId, day }).orIgnore().execute();
  }

  async updateSnapshot(userId: string, update: SnapshotUpdate) {
    const values = Object.fromEntries(Object.entries(update).filter(([, value]) => value !== undefined && value !== null));
    await this.snapshots.upsert({ userId, ...values }, ['userId']);
  }

  async metrics(userId: string): Promise<Metrics> {
    const [snapshot, dayRows, grouped, extra] = await Promise.all([
      this.snapshots.findOne({ where: { userId } }),
      this.days.find({ where: { userId }, select: { day: true } }),
      this.facts
        .createQueryBuilder('f')
        .select('f.type', 'type')
        .addSelect('COUNT(*)', 'count')
        .addSelect('COALESCE(MAX(f.value), 0)', 'max')
        .addSelect('COALESCE(SUM(f.value), 0)', 'sum')
        .addSelect(`COUNT(*) FILTER (WHERE COALESCE((f.meta->>'disputed')::boolean, false) = false)`, 'clean')
        .addSelect('COUNT(*) FILTER (WHERE f.value >= 4)', 'positive')
        .addSelect('COUNT(*) FILTER (WHERE f.value >= 5)', 'perfect')
        .where('f.userId = :userId', { userId })
        .groupBy('f.type')
        .getRawMany<{ type: FactType; count: string; max: string; sum: string; clean: string; positive: string; perfect: string }>(),
      this.facts.manager
        .createQueryBuilder()
        .select(`COALESCE(MAX(c.total), 0)`, 'loyalty')
        .from((query) =>
          query
            .select(`f2.meta->>'counterpartId'`, 'counterpart')
            .addSelect('COUNT(*)', 'total')
            .from(Fact, 'f2')
            .where('f2.userId = :userId AND f2.type = :type', { userId, type: 'client_completed' })
            .groupBy(`f2.meta->>'counterpartId'`),
          'c',
        )
        .getRawOne<{ loyalty: string }>(),
    ]);

    const byType = new Map(grouped.map((row) => [row.type, row]));
    const count = (type: FactType) => Number(byType.get(type)?.count ?? 0);
    const field = (type: FactType, key: 'max' | 'sum' | 'clean' | 'positive' | 'perfect') => Number(byType.get(type)?.[key] ?? 0);
    const { bestStreak, bestWeek } = activityScores(dayRows.map((row) => row.day));

    return {
      hasBasics: snapshot?.hasBasics ?? false,
      completion: snapshot?.completion ?? 0,
      skillsCount: snapshot?.skillsCount ?? 0,
      portfolioCount: snapshot?.portfolioCount ?? 0,
      rating: snapshot?.rating ?? 0,
      reviewsCount: snapshot?.reviewsCount ?? 0,
      bestStreak,
      bestWeek,
      bids: count('bid'),
      completed: count('project_completed'),
      cleanCompleted: field('project_completed', 'clean'),
      maxCompletedAmount: field('project_completed', 'max'),
      clientCompleted: count('client_completed'),
      cleanClientCompleted: field('client_completed', 'clean'),
      maxClientAmount: field('client_completed', 'max'),
      clientSpent: field('client_completed', 'sum'),
      loyalty: Number(extra?.loyalty ?? 0),
      posted: count('project_posted'),
      hires: count('hire'),
      deposits: count('deposit'),
      positiveReviews: field('review_received', 'positive'),
      fiveStarReviews: field('review_received', 'perfect'),
      reviewsGiven: count('review_given'),
      kyc: count('kyc'),
      chats: count('chat'),
      fastReplies: count('fast_reply'),
      referrals: count('referral'),
    };
  }

  async evaluate(userId: string): Promise<void> {
    const [metrics, done, settings] = await Promise.all([
      this.metrics(userId),
      this.achieved.find({ where: { userId }, select: { code: true } }),
      this.settingsMap(),
    ]);
    const doneCodes = new Set(done.map((row) => row.code));

    for (const item of ACHIEVEMENTS) {
      const setting = settings.get(item.code);
      if (doneCodes.has(item.code) || setting?.isActive === false) continue;
      if (item.metric(metrics) < item.target) continue;

      const reward = setting?.reward ?? item.reward;
      const inserted = await this.achieved
        .createQueryBuilder()
        .insert()
        .values({ userId, code: item.code, reward, rewardGranted: false })
        .orIgnore()
        .returning('code')
        .execute();
      if (!Array.isArray(inserted.raw) || inserted.raw.length === 0) continue;

      await this.grant(userId, item.code, reward);
    }
  }

  private async grant(userId: string, code: string, reward: number) {
    try {
      if (reward > 0) {
        await this.wallet.apply({
          userId,
          kind: 'bonus',
          type: 'bonus_achievement',
          amount: reward,
          idempotencyKey: `ach:${userId}:${code}`,
          description: code,
        });
      }
      await this.achieved.update({ userId, code }, { rewardGranted: true });
      this.notifier.notify({
        userId,
        type: 'system',
        key: 'achievementUnlocked',
        params: { code, reward },
        link: '/profile/achievements',
        dedupeKey: `ach:${code}`,
      });
    } catch (error) {
      this.logger.warn(`Reward for ${code} of ${userId} is pending: ${String(error)}`);
    }
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async retryPendingRewards() {
    const pending = await this.achieved.find({
      where: { rewardGranted: false, completedAt: LessThan(new Date(Date.now() - 60_000)) },
      take: 100,
    });
    for (const row of pending) await this.grant(row.userId, row.code, row.reward);
  }

  private async settingsMap() {
    const rows = await this.settings.find();
    return new Map(rows.map((row) => [row.code, row]));
  }

  async forUser(userId: string, role: string) {
    const [metrics, done, settings] = await Promise.all([
      this.metrics(userId),
      this.achieved.find({ where: { userId } }),
      this.settingsMap(),
    ]);
    const doneByCode = new Map(done.map((row) => [row.code, row]));

    const items = forRole(role)
      .filter((item) => settings.get(item.code)?.isActive !== false || doneByCode.has(item.code))
      .map((item) => {
        const completed = doneByCode.get(item.code);
        const current = Math.min(item.metric(metrics), item.target);
        return {
          code: item.code,
          category: item.category,
          target: item.target,
          progress: completed ? item.target : current,
          reward: completed?.reward ?? settings.get(item.code)?.reward ?? item.reward,
          status: completed ? 'completed' : current > 0 ? 'in_progress' : 'locked',
          completedAt: completed?.completedAt ?? null,
        };
      });

    return {
      completed: items.filter((item) => item.status === 'completed').length,
      total: items.length,
      items,
    };
  }

  async listSettings() {
    const settings = await this.settingsMap();
    return ACHIEVEMENTS.map((item) => ({
      code: item.code,
      role: item.role,
      category: item.category,
      target: item.target,
      reward: settings.get(item.code)?.reward ?? item.reward,
      isActive: settings.get(item.code)?.isActive ?? true,
    }));
  }

  async updateSetting(code: string, changes: { reward?: number; isActive?: boolean }) {
    if (!ACHIEVEMENT_BY_CODE.has(code)) throw rpcError(HttpStatus.NOT_FOUND, 'Achievement not found');
    await this.settings.update({ code }, Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)));
    return this.listSettings();
  }
}

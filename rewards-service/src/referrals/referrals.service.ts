import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, Repository } from 'typeorm';
import { AchievementsService } from '../achievements/achievements.service';
import { Notifier, WalletClient } from '../common/common.module';

export const AFFILIATE_RATE = 0.02;
export const REFERRAL_WINDOW_DAYS = 365;
export const REFERRAL_FIRST_PROJECT_BONUS = 100;

@Entity({ schema: 'rewards', name: 'referrals' })
export class Referral {
  @PrimaryColumn('uuid')
  refereeId!: string;

  @Index()
  @Column('uuid')
  referrerId!: string;

  @CreateDateColumn()
  createdAt!: Date;
}

export interface PaidOutEvent {
  invoiceId: string;
  projectId: string;
  clientId: string;
  freelancerId: string;
  amount: number;
}

@Injectable()
export class ReferralsService {
  private readonly logger = new Logger(ReferralsService.name);

  constructor(
    @InjectRepository(Referral) private readonly referrals: Repository<Referral>,
    private readonly achievements: AchievementsService,
    private readonly wallet: WalletClient,
    private readonly notifier: Notifier,
  ) {}

  async register(refereeId: string, referrerId: string) {
    if (refereeId === referrerId) return;
    const result = await this.referrals
      .createQueryBuilder()
      .insert()
      .values({ refereeId, referrerId })
      .orIgnore()
      .returning('"refereeId"')
      .execute();
    if (!Array.isArray(result.raw) || result.raw.length === 0) return;

    await this.achievements.addFact(referrerId, 'referral', refereeId);
    this.notifier.notify({ userId: referrerId, type: 'system', key: 'referralJoined', link: '/affiliate' });
    await this.achievements.evaluate(referrerId);
  }

  async onPaidOut(event: PaidOutEvent) {
    const parties = [event.clientId, event.freelancerId];
    for (const refereeId of parties) {
      const referral = await this.referrals.findOne({ where: { refereeId } });
      if (!referral || parties.includes(referral.referrerId)) continue;
      if (Date.now() - referral.createdAt.getTime() > REFERRAL_WINDOW_DAYS * 24 * 60 * 60 * 1000) continue;

      const reward = Math.round(event.amount * AFFILIATE_RATE);
      try {
        if (reward > 0) {
          const { applied } = await this.wallet.apply({
            userId: referral.referrerId,
            kind: 'affiliate',
            type: 'affiliate_reward',
            amount: reward,
            projectId: event.projectId,
            idempotencyKey: `aff:${event.invoiceId}:${refereeId}`,
          });
          if (applied) {
            this.notifier.notify({
              userId: referral.referrerId,
              type: 'payments',
              key: 'affiliateReward',
              params: { amount: (reward / 100).toFixed(2) },
              link: '/affiliate',
            });
          }
        }

        await this.wallet.apply({
          userId: referral.referrerId,
          kind: 'bonus',
          type: 'bonus_referral',
          amount: REFERRAL_FIRST_PROJECT_BONUS,
          idempotencyKey: `refbonus:${refereeId}`,
        });
      } catch (error) {
        this.logger.error(`Affiliate reward for invoice ${event.invoiceId} failed: ${String(error)}`);
      }
    }
  }

  async stats(userId: string) {
    const referrals = await this.referrals.count({ where: { referrerId: userId } });
    return { referrals };
  }
}

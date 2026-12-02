import { Controller, Logger, Module } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { AchievementsModule } from '../achievements/achievements.module';
import { AchievementsService } from '../achievements/achievements.service';
import { ReferralsModule } from '../referrals/referrals.module';
import { ReferralsService } from '../referrals/referrals.service';

export const REWARD_EVENT_TYPES = [
  'user.registered',
  'user.active',
  'user.profile',
  'review.created',
  'kyc.approved',
  'bid.created',
  'project.published',
  'chat.message',
  'deposit.success',
  'escrow.held',
  'escrow.paidOut',
] as const;

export class RewardEventDto {
  @IsIn(REWARD_EVENT_TYPES)
  type!: (typeof REWARD_EVENT_TYPES)[number];

  @IsUUID()
  userId!: string;

  @IsOptional()
  @IsUUID()
  referredBy?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  completion?: number;

  @IsOptional()
  @IsBoolean()
  hasBasics?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skillsCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  portfolioCount?: number;

  @IsOptional()
  @IsUUID()
  reviewId?: string;

  @IsOptional()
  @IsUUID()
  authorId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  rating?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  targetRating?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  targetReviews?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  refId?: string;

  @IsOptional()
  @IsUUID()
  chatId?: string;

  @IsOptional()
  @IsBoolean()
  fastReply?: boolean;

  @IsOptional()
  @IsUUID()
  invoiceId?: string;

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsUUID()
  clientId?: string;

  @IsOptional()
  @IsUUID()
  freelancerId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  amount?: number;

  @IsOptional()
  @IsBoolean()
  disputed?: boolean;
}

@Controller()
export class EventsController {
  private readonly logger = new Logger(EventsController.name);

  constructor(
    private readonly achievements: AchievementsService,
    private readonly referrals: ReferralsService,
  ) {}

  @EventPattern('rewards.event')
  async handle(@Payload() event: RewardEventDto) {
    try {
      const affected = await this.apply(event);
      for (const userId of affected) await this.achievements.evaluate(userId);
    } catch (error) {
      this.logger.error(`Reward event ${event.type} failed: ${String(error)}`);
    }
  }

  private async apply(event: RewardEventDto): Promise<string[]> {
    const { userId } = event;
    await this.achievements.markActive(userId);

    switch (event.type) {
      case 'user.registered':
        if (event.referredBy) await this.referrals.register(userId, event.referredBy);
        return [userId];
      case 'user.active':
        return [userId];
      case 'user.profile':
        await this.achievements.updateSnapshot(userId, {
          completion: event.completion,
          hasBasics: event.hasBasics,
          skillsCount: event.skillsCount,
          portfolioCount: event.portfolioCount,
        });
        return [userId];
      case 'review.created':
        if (!event.reviewId || !event.authorId) return [];
        await this.achievements.addFact(userId, 'review_received', event.reviewId, event.rating ?? null);
        await this.achievements.addFact(event.authorId, 'review_given', event.reviewId, event.rating ?? null);
        await this.achievements.updateSnapshot(userId, { rating: event.targetRating, reviewsCount: event.targetReviews });
        return [userId, event.authorId];
      case 'kyc.approved':
        await this.achievements.addFact(userId, 'kyc', userId);
        return [userId];
      case 'bid.created':
        if (!event.refId) return [];
        await this.achievements.addFact(userId, 'bid', event.refId);
        return [userId];
      case 'project.published':
        if (!event.projectId) return [];
        await this.achievements.addFact(userId, 'project_posted', event.projectId);
        return [userId];
      case 'chat.message':
        if (event.chatId) await this.achievements.addFact(userId, 'chat', event.chatId);
        if (event.fastReply && event.refId) await this.achievements.addFact(userId, 'fast_reply', event.refId);
        return [userId];
      case 'deposit.success':
        await this.achievements.addFact(userId, 'deposit', event.refId ?? `${Date.now()}`, event.amount ?? null);
        return [userId];
      case 'escrow.held':
        if (!event.projectId) return [];
        await this.achievements.addFact(userId, 'hire', event.projectId, event.amount ?? null);
        return [userId];
      case 'escrow.paidOut': {
        if (!event.projectId || !event.clientId || !event.freelancerId || !event.invoiceId) return [];
        const meta = { disputed: event.disputed ?? false };
        await this.achievements.addFact(event.freelancerId, 'project_completed', event.projectId, event.amount ?? null, {
          ...meta,
          counterpartId: event.clientId,
        });
        await this.achievements.addFact(event.clientId, 'client_completed', event.projectId, event.amount ?? null, {
          ...meta,
          counterpartId: event.freelancerId,
        });
        await this.referrals.onPaidOut({
          invoiceId: event.invoiceId,
          projectId: event.projectId,
          clientId: event.clientId,
          freelancerId: event.freelancerId,
          amount: event.amount ?? 0,
        });
        return [event.freelancerId, event.clientId];
      }
    }
  }
}

@Module({
  imports: [AchievementsModule, ReferralsModule],
  controllers: [EventsController],
})
export class EventsModule {}

import { Controller, Module } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IsUUID } from 'class-validator';
import { AchievementsModule } from '../achievements/achievements.module';
import { Referral, ReferralsService } from './referrals.service';

export class ReferralUserDto {
  @IsUUID()
  userId!: string;
}

@Controller()
export class ReferralsController {
  constructor(private readonly referrals: ReferralsService) {}

  @MessagePattern('rewards.referrals.stats')
  stats(@Payload() data: ReferralUserDto) {
    return this.referrals.stats(data.userId);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Referral]), AchievementsModule],
  providers: [ReferralsService],
  controllers: [ReferralsController],
  exports: [ReferralsService],
})
export class ReferralsModule {}

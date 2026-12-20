import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AchievementsController } from './achievements.controller';
import { AchievementsService } from './achievements.service';
import { AchievementSetting, ActivityDay, Fact, UserAchievement, UserSnapshot } from './entities';

@Module({
  imports: [TypeOrmModule.forFeature([Fact, ActivityDay, UserSnapshot, UserAchievement, AchievementSetting])],
  providers: [AchievementsService],
  controllers: [AchievementsController],
  exports: [AchievementsService],
})
export class AchievementsModule {}

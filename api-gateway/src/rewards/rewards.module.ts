import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { rmqClient } from '../common/rmq';
import { AffiliateController, RewardsController } from './rewards.controller';

@Module({
  imports: [ClientsModule.register([rmqClient('REWARDS_SERVICE'), rmqClient('INVOICES_SERVICE')])],
  controllers: [RewardsController, AffiliateController],
})
export class RewardsModule {}

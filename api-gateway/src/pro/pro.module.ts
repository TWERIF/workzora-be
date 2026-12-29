import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { rmqClient } from '../common/rmq';
import { ProController } from './pro.controller';

@Module({
  imports: [ClientsModule.register([rmqClient('USER_SERVICE'), rmqClient('INVOICES_SERVICE'), rmqClient('NOTIFICATIONS_SERVICE')])],
  controllers: [ProController],
})
export class ProModule {}

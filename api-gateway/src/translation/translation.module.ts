import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { rmqClient } from '../common/rmq';
import { TranslationController } from './translation.controller';

@Module({
  imports: [ClientsModule.register([rmqClient('TRANSLATION_SERVICE')])],
  controllers: [TranslationController],
})
export class TranslationModule {}

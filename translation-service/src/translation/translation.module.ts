import { Controller, Module } from '@nestjs/common';
import { ClientsModule, MessagePattern, Payload, Transport } from '@nestjs/microservices';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BIDS_CLIENT, PROJECTS_CLIENT, SourceReader } from './sources';
import { TranslateDto } from './translation.dto';
import { Translation } from './translation.entity';
import { TranslationService } from './translation.service';
import { DeepLTranslator, Translator } from './translator';

const rmq = (name: string, queue: string) => ({
  name,
  transport: Transport.RMQ as const,
  options: {
    urls: [process.env.RABBITMQ_URL || 'amqp://rabbitmq:5672'],
    queue,
    queueOptions: { durable: true },
  },
});

@Controller()
export class TranslationController {
  constructor(private readonly translations: TranslationService) {}

  @MessagePattern('translation.translate')
  translate(@Payload() data: TranslateDto) {
    return this.translations.translate(data);
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([Translation]),
    ClientsModule.register([rmq(PROJECTS_CLIENT, 'projects_queue'), rmq(BIDS_CLIENT, 'bids_queue')]),
  ],
  controllers: [TranslationController],
  providers: [TranslationService, SourceReader, { provide: Translator, useClass: DeepLTranslator }],
})
export class TranslationModule {}

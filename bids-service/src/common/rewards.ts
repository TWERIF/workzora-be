import { Global, Inject, Injectable, Logger, Module } from '@nestjs/common';
import { ClientProxy, ClientsModule, Transport } from '@nestjs/microservices';

export interface RewardEvent {
  type: string;
  userId: string;
  [field: string]: string | number | boolean | null | undefined;
}

const REWARDS_CLIENT = 'REWARDS_CLIENT';

@Injectable()
export class Rewards {
  private readonly logger = new Logger(Rewards.name);

  constructor(@Inject(REWARDS_CLIENT) private readonly client: ClientProxy) {}

  emit(event: RewardEvent) {
    this.client.emit('rewards.event', event).subscribe({
      error: (error: unknown) => this.logger.warn(`Reward event ${event.type} was not sent: ${String(error)}`),
    });
  }
}

@Global()
@Module({
  imports: [
    ClientsModule.register([
      {
        name: REWARDS_CLIENT,
        transport: Transport.RMQ,
        options: {
          urls: [process.env.RABBITMQ_URL || 'amqp://rabbitmq:5672'],
          queue: 'rewards_queue',
          queueOptions: { durable: true },
        },
      },
    ]),
  ],
  providers: [Rewards],
  exports: [Rewards],
})
export class RewardsModule {}

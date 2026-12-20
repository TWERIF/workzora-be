import { Global, Inject, Injectable, Logger, Module } from '@nestjs/common';
import { ClientProxy, ClientsModule, Transport } from '@nestjs/microservices';

export type NotificationType = 'projects' | 'messages' | 'payments' | 'system';

export interface NotificationEvent {
  userId: string;
  type: NotificationType;
  key: string;
  params?: Record<string, string | number>;
  link?: string;
  dedupeKey?: string;
}

export interface RewardEvent {
  type: string;
  userId: string;
  [field: string]: string | number | boolean | null | undefined;
}

const NOTIFICATIONS_CLIENT = 'NOTIFICATIONS_CLIENT';
const REWARDS_CLIENT = 'REWARDS_CLIENT';

const rmq = (name: string, queue: string) => ({
  name,
  transport: Transport.RMQ as const,
  options: {
    urls: [process.env.RABBITMQ_URL || 'amqp://rabbitmq:5672'],
    queue,
    queueOptions: { durable: true },
  },
});

@Injectable()
export class Notifier {
  private readonly logger = new Logger(Notifier.name);

  constructor(
    @Inject(NOTIFICATIONS_CLIENT) private readonly client: ClientProxy,
    @Inject(REWARDS_CLIENT) private readonly rewards: ClientProxy,
  ) {}

  notify(event: NotificationEvent) {
    this.client.emit('notification.create', event).subscribe({
      error: (error: unknown) => this.logger.warn(`Notification ${event.key} was not sent: ${String(error)}`),
    });
  }

  reward(event: RewardEvent) {
    this.rewards.emit('rewards.event', event).subscribe({
      error: (error: unknown) => this.logger.warn(`Reward event ${event.type} was not sent: ${String(error)}`),
    });
  }
}

@Global()
@Module({
  imports: [ClientsModule.register([rmq(NOTIFICATIONS_CLIENT, 'notifications_queue'), rmq(REWARDS_CLIENT, 'rewards_queue')])],
  providers: [Notifier],
  exports: [Notifier],
})
export class NotifierModule {}

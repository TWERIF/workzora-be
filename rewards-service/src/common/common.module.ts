import { Global, HttpStatus, Inject, Injectable, Logger, Module } from '@nestjs/common';
import { ClientProxy, ClientsModule, RpcException, Transport } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';

export type NotificationType = 'projects' | 'messages' | 'payments' | 'system';

export interface NotificationEvent {
  userId: string;
  type: NotificationType;
  key: string;
  params?: Record<string, string | number>;
  link?: string;
  dedupeKey?: string;
}

export type LedgerKind = 'bonus' | 'affiliate';

export type LedgerType =
  | 'affiliate_reward'
  | 'bonus_achievement'
  | 'bonus_promo'
  | 'bonus_referral'
  | 'shop_purchase'
  | 'shop_refund';

export interface LedgerEntry {
  userId: string;
  kind: LedgerKind;
  type: LedgerType;
  amount: number;
  idempotencyKey: string;
  projectId?: string;
  description?: string;
}

export interface WalletSummary {
  balance: number;
  bonus: number;
  affiliate: number;
  pendingWithdrawals: number;
  totalBonusEarned: number;
}

interface RpcErrorPayload {
  statusCode?: number;
  message?: string;
}

const NOTIFICATIONS_CLIENT = 'NOTIFICATIONS_CLIENT';
const ESCROW_CLIENT = 'ESCROW_CLIENT';

const rmq = (name: string, queue: string) => ({
  name,
  transport: Transport.RMQ as const,
  options: {
    urls: [process.env.RABBITMQ_URL || 'amqp://rabbitmq:5672'],
    queue,
    queueOptions: { durable: true },
  },
});

export const rpcError = (statusCode: HttpStatus, message: string, extra?: Record<string, string | number>) =>
  new RpcException({ statusCode, message, ...extra });

@Injectable()
export class Notifier {
  private readonly logger = new Logger(Notifier.name);

  constructor(@Inject(NOTIFICATIONS_CLIENT) private readonly client: ClientProxy) {}

  notify(event: NotificationEvent) {
    this.client.emit('notification.create', event).subscribe({
      error: (error: unknown) => this.logger.warn(`Notification ${event.key} was not sent: ${String(error)}`),
    });
  }
}

@Injectable()
export class WalletClient {
  constructor(@Inject(ESCROW_CLIENT) private readonly client: ClientProxy) {}

  async apply(entry: LedgerEntry): Promise<{ applied: boolean; summary: WalletSummary }> {
    try {
      return await firstValueFrom(this.client.send<{ applied: boolean; summary: WalletSummary }>('wallet.ledger.apply', entry));
    } catch (error: unknown) {
      const payload: RpcErrorPayload = typeof error === 'object' && error !== null ? (error as RpcErrorPayload) : {};
      throw new RpcException({ ...payload, statusCode: payload.statusCode ?? HttpStatus.BAD_GATEWAY, message: payload.message ?? 'Wallet is unavailable' });
    }
  }

  summary(userId: string): Promise<WalletSummary> {
    return firstValueFrom(this.client.send<WalletSummary>('wallet.summary', { userId }));
  }
}

@Global()
@Module({
  imports: [ClientsModule.register([rmq(NOTIFICATIONS_CLIENT, 'notifications_queue'), rmq(ESCROW_CLIENT, 'escrow_queue')])],
  providers: [Notifier, WalletClient],
  exports: [Notifier, WalletClient],
})
export class CommonModule {}

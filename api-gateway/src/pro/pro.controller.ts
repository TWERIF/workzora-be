import { Controller, Get, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { RolesGuard } from '../auth/guards/role-guard';
import { CurrentUser, isPro } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { sendRpc } from '../common/rpc';

const PRO_PRICE_USD = 5;
const PRO_PERIOD_DAYS = 30;

@ApiTags('Pro')
@ApiCookieAuth()
@Controller('pro')
@UseGuards(RolesGuard)
export class ProController {
  constructor(
    @Inject('USER_SERVICE') private readonly userClient: ClientProxy,
    @Inject('INVOICES_SERVICE') private readonly escrowClient: ClientProxy,
    @Inject('NOTIFICATIONS_SERVICE') private readonly notificationsClient: ClientProxy,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Pro status and price' })
  status(@CurrentUser() user: AuthUser) {
    return { isPro: isPro(user), proUntil: user.proUntil ?? null, priceUsd: PRO_PRICE_USD, periodDays: PRO_PERIOD_DAYS };
  }

  @Post('subscribe')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Buy 30 days of Pro from the balance' })
  async subscribe(@CurrentUser() user: AuthUser) {
    const key = `${user.id}:${user.proUntil ? new Date(user.proUntil).toISOString() : 'none'}:${Math.floor(Date.now() / 60000)}`;
    const { applied } = await sendRpc<{ applied: boolean }>(this.escrowClient, 'wallet.pro.charge', { userId: user.id, idempotencyKey: key });
    if (!applied) return this.status(user);

    try {
      const { proUntil } = await sendRpc<{ proUntil: string }>(this.userClient, 'users.extendPro', { userId: user.id, days: PRO_PERIOD_DAYS });
      this.notificationsClient
        .emit('notification.create', { userId: user.id, type: 'payments', key: 'proActivated', params: {}, link: '/pro' })
        .subscribe({ error: () => undefined });
      return { isPro: true, proUntil, priceUsd: PRO_PRICE_USD, periodDays: PRO_PERIOD_DAYS };
    } catch (error) {
      await sendRpc(this.escrowClient, 'wallet.pro.refund', { userId: user.id, idempotencyKey: key });
      throw error;
    }
  }
}

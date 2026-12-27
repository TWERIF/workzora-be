import { BadRequestException, Body, Controller, Get, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles, RolesGuard } from '../auth/guards/role-guard';
import { Public } from '../auth/public.decorator';
import { CurrentUser } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { sendRpc } from '../common/rpc';
import {
  AdminAdjustDto,
  AdminTransactionsQueryDto,
  AdminUserEmailDto,
  AdminWithdrawalsQueryDto,
  CreateDepositDto,
  CreateWithdrawalDto,
  HistoryQueryDto,
  RejectWithdrawalDto,
  TransactionsQueryDto,
} from './dto/invoice.dto';

interface WithdrawalRecord {
  id: string;
  userId: string;
  cardId?: string | null;
}

interface UserRecord {
  id: string;
}

interface TransactionRecord {
  userId: string;
  actorId?: string | null;
}

interface AdminUserRecord {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
}

interface PaymentCard {
  id: string;
  maskedCardNumber?: string;
}

@ApiTags('wallet')
@Controller('wallet')
@UseGuards(RolesGuard)
export class WalletController {
  constructor(
    @Inject('INVOICES_SERVICE') private readonly escrowClient: ClientProxy,
    @Inject('USER_SERVICE') private readonly userClient: ClientProxy,
  ) {}

  @Public()
  @Get('rate')
  @ApiOperation({ summary: 'USD to UAH rate' })
  rate() {
    return sendRpc(this.escrowClient, 'wallet.rate');
  }

  @Get('me')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Own balance and bonuses' })
  summary(@CurrentUser() user: AuthUser) {
    return sendRpc(this.escrowClient, 'wallet.summary', { userId: user.id });
  }

  @Get('transactions')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Own balance or bonus history' })
  transactions(@CurrentUser() user: AuthUser, @Query() query: TransactionsQueryDto) {
    return sendRpc(this.escrowClient, 'wallet.transactions', { ...query, userId: user.id });
  }

  @Post('deposits')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Top up the balance, returns the payment page' })
  createDeposit(@CurrentUser() user: AuthUser, @Body() body: CreateDepositDto) {
    return sendRpc(this.escrowClient, 'wallet.deposits.create', { ...body, userId: user.id });
  }

  @Get('deposits/:id')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Top up status' })
  depositStatus(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return sendRpc(this.escrowClient, 'wallet.deposits.status', { id, userId: user.id });
  }

  @Get('withdrawals')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Own withdrawal requests' })
  withdrawals(@CurrentUser() user: AuthUser, @Query() query: HistoryQueryDto) {
    return sendRpc(this.escrowClient, 'wallet.withdrawals', { ...query, userId: user.id });
  }

  @Post('withdrawals')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Request a withdrawal to the linked card' })
  async createWithdrawal(@CurrentUser() user: AuthUser, @Body() body: CreateWithdrawalDto) {
    const card = await sendRpc<PaymentCard | null>(
      this.userClient,
      body.cardId ? 'paymentData.getCard' : 'paymentData.getByUserId',
      body.cardId ? { userId: user.id, id: body.cardId } : { userId: user.id },
    ).catch(() => null);
    if (!card?.maskedCardNumber) {
      throw new BadRequestException('Add a card before requesting a withdrawal');
    }

    return sendRpc(this.escrowClient, 'wallet.withdrawals.create', {
      userId: user.id,
      amount: body.amount,
      maskedCard: card.maskedCardNumber,
      cardId: card.id,
    });
  }

  @Roles('admin')
  @Get('admin/transactions')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'All wallet transactions (admin)' })
  async adminTransactions(@Query() query: AdminTransactionsQueryDto) {
    const { email, ...params } = query;
    if (email) params.userId = (await this.userByEmail(email)).id;
    const result = await sendRpc<{ data: TransactionRecord[] }>(this.escrowClient, 'wallet.admin.transactions', params);
    const actorIds = [...new Set(result.data.map((row) => row.actorId).filter((id): id is string => Boolean(id)))];
    const [rows, actors] = await Promise.all([
      this.withUsers(result.data),
      actorIds.length ? sendRpc<UserRecord[]>(this.userClient, 'users.getMany', actorIds) : Promise.resolve<UserRecord[]>([]),
    ]);
    const actorsById = new Map(actors.map((actor) => [actor.id, actor]));
    return { ...result, data: rows.map((row) => ({ ...row, actor: row.actorId ? actorsById.get(row.actorId) ?? null : null })) };
  }

  @Roles('admin')
  @Post('admin/adjust')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Credit or debit a balance or bonuses (admin)' })
  async adjust(@CurrentUser() user: AuthUser, @Body() body: AdminAdjustDto) {
    const { email, ...rest } = body;
    const target = await this.userByEmail(email);
    return sendRpc(this.escrowClient, 'wallet.admin.adjust', { ...rest, userId: target.id, adminId: user.id });
  }

  @Roles('admin')
  @Get('admin/wallet')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Wallet of a user by email (admin)' })
  async userWallet(@Query() query: AdminUserEmailDto) {
    const user = await this.userByEmail(query.email);
    const wallet = await sendRpc(this.escrowClient, 'wallet.summary', { userId: user.id });
    return { user, wallet };
  }

  private async userByEmail(email: string): Promise<AdminUserRecord> {
    const trimmed = email.trim();
    const candidates = [...new Set([trimmed, trimmed.toLowerCase()])];
    for (const candidate of candidates) {
      const user = await sendRpc<AdminUserRecord | null>(this.userClient, 'users.findByEmail', { email: candidate });
      if (user) return { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: user.role };
    }
    throw new NotFoundException('User with this email not found');
  }

  @Roles('admin')
  @Get('admin/withdrawals')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Withdrawal requests (admin)' })
  async adminWithdrawals(@Query() query: AdminWithdrawalsQueryDto) {
    const result = await sendRpc<{ data: WithdrawalRecord[] }>(this.escrowClient, 'wallet.admin.withdrawals', query);
    return { ...result, data: await this.withUsers(result.data) };
  }

  private async withUsers<T extends { userId: string }>(rows: T[]) {
    const userIds = [...new Set(rows.map((row) => row.userId))];
    const users = userIds.length ? await sendRpc<UserRecord[]>(this.userClient, 'users.getMany', userIds) : [];
    const usersById = new Map(users.map((user) => [user.id, user]));
    return rows.map((row) => ({ ...row, user: usersById.get(row.userId) ?? null }));
  }

  @Roles('admin')
  @Get('admin/withdrawals/:id')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Withdrawal with the full card number (admin)' })
  async adminWithdrawal(@Param('id', ParseUUIDPipe) id: string) {
    const withdrawal = await sendRpc<WithdrawalRecord>(this.escrowClient, 'wallet.admin.withdrawals.getOne', { id });

    const [user, cardNumber] = await Promise.all([
      sendRpc(this.userClient, 'users.get', { id: withdrawal.userId }).catch(() => null),
      sendRpc<string>(this.userClient, 'paymentData.getFullCardNumber', {
        userId: withdrawal.userId,
        ...(withdrawal.cardId ? { cardId: withdrawal.cardId } : {}),
      }).catch(() => null),
    ]);

    return { ...withdrawal, user, cardNumber };
  }

  @Roles('admin')
  @Patch('admin/withdrawals/:id/complete')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Mark a withdrawal as paid (admin)' })
  complete(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return sendRpc(this.escrowClient, 'wallet.admin.withdrawals.complete', { id, adminId: user.id });
  }

  @Roles('admin')
  @Patch('admin/withdrawals/:id/reject')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Reject a withdrawal and return the money (admin)' })
  reject(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser, @Body() body: RejectWithdrawalDto) {
    return sendRpc(this.escrowClient, 'wallet.admin.withdrawals.reject', { id, adminId: user.id, note: body.note });
  }
}

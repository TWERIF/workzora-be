import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { DepositsService } from './deposits.service';
import { ProChargeDto,
  AdminAdjustDto,
  AdminTransactionsDto,
  AdminWithdrawalsDto,
  AffiliateDto,
  AffiliateTransferDto,
  CompleteWithdrawalDto,
  CreateDepositDto,
  CreateWithdrawalDto,
  DepositStatusDto,
  LedgerApplyDto,
  RejectWithdrawalDto,
  TransactionsDto,
  UserIdDto,
  WithdrawalIdDto,
  WithdrawalsDto,
} from './dto';
import { ExchangeRateService } from './exchange-rate.service';
import { WalletService } from './wallet.service';

@Controller()
export class WalletController {
  constructor(
    private readonly walletService: WalletService,
    private readonly depositsService: DepositsService,
    private readonly exchangeRate: ExchangeRateService,
  ) {}

  @MessagePattern('wallet.rate')
  rate() {
    return this.exchangeRate.getUsdRate();
  }

  @MessagePattern('wallet.summary')
  summary(@Payload() data: UserIdDto) {
    return this.walletService.getSummary(data.userId);
  }

  @MessagePattern('wallet.transactions')
  transactions(@Payload() data: TransactionsDto) {
    return this.walletService.listTransactions(data.userId, data.kind, data.from);
  }

  @MessagePattern('wallet.deposits.create')
  createDeposit(@Payload() data: CreateDepositDto) {
    return this.depositsService.create(data);
  }

  @MessagePattern('wallet.deposits.status')
  depositStatus(@Payload() data: DepositStatusDto) {
    return this.depositsService.status(data.id, data.userId);
  }

  @MessagePattern('wallet.ledger.apply')
  applyLedger(@Payload() data: LedgerApplyDto) {
    return this.walletService.applyStandalone(data);
  }

  @MessagePattern('wallet.pro.charge')
  chargePro(@Payload() data: ProChargeDto) {
    return this.walletService.chargePro(data.userId, data.idempotencyKey);
  }

  @MessagePattern('wallet.pro.refund')
  refundPro(@Payload() data: ProChargeDto) {
    return this.walletService.refundPro(data.userId, data.idempotencyKey);
  }

  @MessagePattern('wallet.affiliate.summary')
  affiliateSummary(@Payload() data: AffiliateDto) {
    return this.walletService.affiliateSummary(data.userId, data.isPro);
  }

  @MessagePattern('wallet.affiliate.transfer')
  affiliateTransfer(@Payload() data: AffiliateTransferDto) {
    return this.walletService.affiliateTransfer(data);
  }

  @MessagePattern('wallet.withdrawals')
  withdrawals(@Payload() data: WithdrawalsDto) {
    return this.walletService.listWithdrawals(data.userId, data.from);
  }

  @MessagePattern('wallet.withdrawals.create')
  createWithdrawal(@Payload() data: CreateWithdrawalDto) {
    return this.walletService.createWithdrawal(data);
  }

  @MessagePattern('wallet.admin.transactions')
  adminTransactions(@Payload() data: AdminTransactionsDto) {
    return this.walletService.adminListTransactions(data);
  }

  @MessagePattern('wallet.admin.adjust')
  adminAdjust(@Payload() data: AdminAdjustDto) {
    return this.walletService.adminAdjust(data);
  }

  @MessagePattern('wallet.admin.withdrawals')
  adminWithdrawals(@Payload() data: AdminWithdrawalsDto) {
    return this.walletService.adminListWithdrawals(data);
  }

  @MessagePattern('wallet.admin.withdrawals.getOne')
  adminWithdrawal(@Payload() data: WithdrawalIdDto) {
    return this.walletService.getWithdrawal(data.id);
  }

  @MessagePattern('wallet.admin.withdrawals.complete')
  completeWithdrawal(@Payload() data: CompleteWithdrawalDto) {
    return this.walletService.completeWithdrawal(data.id, data.adminId);
  }

  @MessagePattern('wallet.admin.withdrawals.reject')
  rejectWithdrawal(@Payload() data: RejectWithdrawalDto) {
    return this.walletService.rejectWithdrawal(data.id, data.adminId, data.note);
  }
}

import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsInt, IsISO8601, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { TransactionKind, TransactionType } from '../entities/wallet-transaction.entity';
import { WithdrawalStatus } from '../entities/withdrawal.entity';

export class UserIdDto {
  @IsUUID()
  userId!: string;
}

export class TransactionsDto extends UserIdDto {
  @IsOptional()
  @IsEnum(TransactionKind)
  kind?: TransactionKind;

  @IsOptional()
  @IsISO8601()
  from?: string;
}

export class WithdrawalsDto extends UserIdDto {
  @IsOptional()
  @IsISO8601()
  from?: string;
}

export class CreateWithdrawalDto extends UserIdDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;

  @IsString()
  @MaxLength(40)
  maskedCard!: string;

  @IsOptional()
  @IsUUID()
  cardId?: string;
}

export class AdminWithdrawalsDto {
  @IsOptional()
  @IsEnum(WithdrawalStatus)
  status?: WithdrawalStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class WithdrawalIdDto {
  @IsUUID()
  id!: string;
}

export class CompleteWithdrawalDto extends WithdrawalIdDto {
  @IsUUID()
  adminId!: string;
}

export class RejectWithdrawalDto extends CompleteWithdrawalDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CreateDepositDto extends UserIdDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsIn(['en', 'uk'])
  locale?: string;
}

export class DepositStatusDto extends UserIdDto {
  @IsUUID()
  id!: string;
}

const INTERNAL_TYPES = [
  TransactionType.AFFILIATE_REWARD,
  TransactionType.BONUS_ACHIEVEMENT,
  TransactionType.BONUS_PROMO,
  TransactionType.BONUS_REFERRAL,
  TransactionType.SHOP_PURCHASE,
  TransactionType.SHOP_REFUND,
];

export class LedgerApplyDto extends UserIdDto {
  @IsIn([TransactionKind.BONUS, TransactionKind.AFFILIATE])
  kind!: TransactionKind;

  @IsIn(INTERNAL_TYPES)
  type!: TransactionType;

  @Type(() => Number)
  @IsInt()
  amount!: number;

  @IsString()
  @MaxLength(200)
  idempotencyKey!: string;

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class AffiliateDto extends UserIdDto {
  @IsBoolean()
  isPro!: boolean;
}

export class AffiliateTransferDto extends AffiliateDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;
}

export class AdminTransactionsDto {
  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsEnum(TransactionKind)
  kind?: TransactionKind;

  @IsOptional()
  @IsEnum(TransactionType)
  type?: TransactionType;

  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class AdminAdjustDto extends UserIdDto {
  @IsIn([TransactionKind.BALANCE, TransactionKind.BONUS])
  kind!: TransactionKind;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  amount!: number;

  @IsString()
  @MaxLength(500)
  reason!: string;

  @IsUUID()
  adminId!: string;
}

export class ProChargeDto extends UserIdDto {
  @IsString()
  @MaxLength(200)
  idempotencyKey!: string;
}

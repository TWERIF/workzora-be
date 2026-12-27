import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEmail, IsIn, IsISO8601, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination.dto';

export enum WonDispute {
  CLIENT,
  FREELANCER,
}

export class CreateEscrowBodyDto {
  @ApiProperty()
  @IsUUID()
  projectId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(458)
  description?: string;
}

export class AdminEscrowQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: '0 created, 1 held, 2 disputed, 3 captured, 4 paid out, 5 refunded, 6 expired' })
  @IsOptional()
  @Type(() => Number)
  @IsIn([0, 1, 2, 3, 4, 5, 6])
  status?: number;
}

export class OpenDisputeBodyDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  reason!: string;
}

export class ResolveDisputeBodyDto {
  @ApiProperty({ enum: WonDispute, description: '0 client, 1 freelancer' })
  @Type(() => Number)
  @IsIn([WonDispute.CLIENT, WonDispute.FREELANCER])
  decision!: WonDispute;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class HistoryQueryDto {
  @ApiPropertyOptional({ description: 'ISO date, only newer entries' })
  @IsOptional()
  @IsISO8601()
  from?: string;
}

export class TransactionsQueryDto extends HistoryQueryDto {
  @ApiPropertyOptional({ enum: ['balance', 'bonus', 'affiliate'] })
  @IsOptional()
  @IsIn(['balance', 'bonus', 'affiliate'])
  kind?: 'balance' | 'bonus' | 'affiliate';
}

export class CreateDepositDto {
  @ApiProperty({ description: 'USD, from 5 to 10000' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(5)
  @Max(10_000)
  amount!: number;

  @ApiPropertyOptional({ description: 'Project to return to after payment' })
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @ApiPropertyOptional({ enum: ['en', 'uk'] })
  @IsOptional()
  @IsIn(['en', 'uk'])
  locale?: string;
}

export class AdminTransactionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  email?: string;

  @ApiPropertyOptional({ enum: ['balance', 'bonus', 'affiliate'] })
  @IsOptional()
  @IsIn(['balance', 'bonus', 'affiliate'])
  kind?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  type?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class AdminUserEmailDto {
  @ApiProperty()
  @IsEmail()
  @MaxLength(320)
  email!: string;
}

export class AdminAdjustDto extends AdminUserEmailDto {
  @ApiProperty({ enum: ['balance', 'bonus'] })
  @IsIn(['balance', 'bonus'])
  kind!: 'balance' | 'bonus';

  @ApiProperty({ description: 'USD for balance, points for bonus, negative to debit' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-1_000_000)
  @Max(1_000_000)
  amount!: number;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class CreateWithdrawalDto {
  @ApiProperty({ description: 'USD, at least 10' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(10)
  @Max(1_000_000)
  amount!: number;

  @ApiPropertyOptional({ description: 'Card to pay out to, the primary card when omitted' })
  @IsOptional()
  @IsUUID()
  cardId?: string;
}

export class AdminWithdrawalsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['processing', 'completed', 'rejected'] })
  @IsOptional()
  @IsIn(['processing', 'completed', 'rejected'])
  status?: string;
}

export class RejectWithdrawalDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

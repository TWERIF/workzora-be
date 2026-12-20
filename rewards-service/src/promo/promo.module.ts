import { Controller, HttpStatus, Injectable, Module } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { Column, CreateDateColumn, DataSource, Entity, PrimaryColumn, PrimaryGeneratedColumn, Repository } from 'typeorm';
import { rpcError, WalletClient } from '../common/common.module';

@Entity({ schema: 'rewards', name: 'promo_codes' })
export class PromoCode {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 40, unique: true })
  code!: string;

  @Column({ type: 'int' })
  reward!: number;

  @Column({ type: 'int', nullable: true })
  maxUses!: number | null;

  @Column({ type: 'int', default: 0 })
  usedCount!: number;

  @Column({ type: 'timestamptz', nullable: true })
  expiresAt!: Date | null;

  @Column({ default: true })
  isActive!: boolean;

  @CreateDateColumn()
  createdAt!: Date;
}

@Entity({ schema: 'rewards', name: 'promo_redemptions' })
export class PromoRedemption {
  @PrimaryColumn('uuid')
  promoId!: string;

  @PrimaryColumn('uuid')
  userId!: string;

  @CreateDateColumn()
  createdAt!: Date;
}

export class RedeemPromoDto {
  @IsUUID()
  userId!: string;

  @IsString()
  @MaxLength(40)
  code!: string;
}

export class SavePromoDto {
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsString()
  @Matches(/^[A-Za-z0-9_-]{3,40}$/)
  code!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  reward!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxUses?: number | null;

  @IsOptional()
  @IsISO8601()
  expiresAt?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

@Injectable()
export class PromoService {
  constructor(
    @InjectRepository(PromoCode) private readonly promos: Repository<PromoCode>,
    private readonly dataSource: DataSource,
    private readonly wallet: WalletClient,
  ) {}

  async redeem(userId: string, rawCode: string) {
    const code = rawCode.trim().toUpperCase();
    return this.dataSource.transaction(async (manager) => {
      const promo = await manager.getRepository(PromoCode).findOne({ where: { code }, lock: { mode: 'pessimistic_write' } });
      if (!promo || !promo.isActive) throw rpcError(HttpStatus.NOT_FOUND, 'Promo code not found', { code: 'PROMO_NOT_FOUND' });
      if (promo.expiresAt && promo.expiresAt.getTime() < Date.now()) {
        throw rpcError(HttpStatus.BAD_REQUEST, 'Promo code expired', { code: 'PROMO_EXPIRED' });
      }
      if (promo.maxUses !== null && promo.usedCount >= promo.maxUses) {
        throw rpcError(HttpStatus.BAD_REQUEST, 'Promo code is used up', { code: 'PROMO_USED_UP' });
      }
      const used = await manager.getRepository(PromoRedemption).findOne({ where: { promoId: promo.id, userId } });
      if (used) throw rpcError(HttpStatus.CONFLICT, 'Promo code already used', { code: 'PROMO_ALREADY_USED' });

      await manager.getRepository(PromoRedemption).insert({ promoId: promo.id, userId });
      await manager.getRepository(PromoCode).increment({ id: promo.id }, 'usedCount', 1);

      const { summary } = await this.wallet.apply({
        userId,
        kind: 'bonus',
        type: 'bonus_promo',
        amount: promo.reward,
        idempotencyKey: `promo:${promo.id}:${userId}`,
        description: promo.code,
      });
      return { reward: promo.reward, bonus: summary.bonus };
    });
  }

  list() {
    return this.promos.find({ order: { createdAt: 'DESC' } });
  }

  async save(data: SavePromoDto) {
    const values = {
      code: data.code.trim().toUpperCase(),
      reward: data.reward,
      maxUses: data.maxUses ?? null,
      expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
      isActive: data.isActive ?? true,
    };
    const duplicate = await this.promos.findOne({ where: { code: values.code } });
    if (duplicate && duplicate.id !== data.id) throw rpcError(HttpStatus.CONFLICT, 'Promo code already exists');

    if (data.id) {
      await this.promos.update({ id: data.id }, values);
      return this.promos.findOneOrFail({ where: { id: data.id } });
    }
    return this.promos.save(this.promos.create(values));
  }
}

@Controller()
export class PromoController {
  constructor(private readonly promo: PromoService) {}

  @MessagePattern('rewards.promo.redeem')
  redeem(@Payload() data: RedeemPromoDto) {
    return this.promo.redeem(data.userId, data.code);
  }

  @MessagePattern('rewards.admin.promo')
  list() {
    return this.promo.list();
  }

  @MessagePattern('rewards.admin.promo.save')
  save(@Payload() data: SavePromoDto) {
    return this.promo.save(data);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([PromoCode, PromoRedemption])],
  providers: [PromoService],
  controllers: [PromoController],
})
export class PromoModule {}

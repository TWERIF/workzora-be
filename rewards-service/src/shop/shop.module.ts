import { Controller, HttpStatus, Injectable, Logger, Module, OnModuleInit } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { randomUUID } from 'crypto';
import { Column, CreateDateColumn, DataSource, Entity, In, Index, PrimaryColumn, PrimaryGeneratedColumn, Repository } from 'typeorm';
import { rpcError, WalletClient } from '../common/common.module';

export const SHOP_SLOTS = ['frame', 'background', 'role', 'name_highlight', 'name_glow', 'badge'] as const;
export type ShopSlot = (typeof SHOP_SLOTS)[number];
export const MAX_BADGES = 3;

@Entity({ schema: 'rewards', name: 'shop_items' })
export class ShopItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 20 })
  slot!: ShopSlot;

  @Column({ type: 'varchar', length: 40, unique: true })
  code!: string;

  @Column({ type: 'int' })
  price!: number;

  @Column({ type: 'varchar', length: 300, nullable: true })
  assetUrl!: string | null;

  @Column({ default: true })
  isActive!: boolean;

  @Column({ type: 'int', default: 0 })
  sortOrder!: number;
}

@Entity({ schema: 'rewards', name: 'user_items' })
export class UserItem {
  @PrimaryColumn('uuid')
  userId!: string;

  @PrimaryColumn('uuid')
  itemId!: string;

  @Column({ default: false })
  equipped!: boolean;

  @CreateDateColumn()
  purchasedAt!: Date;
}

@Entity({ schema: 'rewards', name: 'shop_orders' })
export class ShopOrder {
  @PrimaryColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  userId!: string;

  @Column({ type: 'int' })
  total!: number;

  @Column({ type: 'jsonb' })
  itemIds!: string[];

  @Column({ type: 'varchar', length: 20, default: 'paid' })
  status!: 'paid' | 'refunded';

  @CreateDateColumn()
  createdAt!: Date;
}

const SEED: Pick<ShopItem, 'slot' | 'code' | 'price' | 'assetUrl' | 'sortOrder'>[] = [
  { slot: 'frame', code: 'wz_energy', price: 100, assetUrl: '/shop/frame-wz-energy.png', sortOrder: 1 },
  { slot: 'frame', code: 'royal', price: 150, assetUrl: '/shop/frame-royal.png', sortOrder: 2 },
  { slot: 'background', code: 'your_power', price: 150, assetUrl: '/shop/bg-your-power.jpg', sortOrder: 1 },
  { slot: 'background', code: 'gold', price: 100, assetUrl: '/shop/bg-gold.jpg', sortOrder: 2 },
  { slot: 'role', code: 'top_freelancer', price: 500, assetUrl: null, sortOrder: 1 },
  { slot: 'role', code: 'creative_expert', price: 350, assetUrl: null, sortOrder: 2 },
  { slot: 'name_highlight', code: 'highlight_green', price: 500, assetUrl: null, sortOrder: 1 },
  { slot: 'name_highlight', code: 'highlight_purple', price: 350, assetUrl: null, sortOrder: 2 },
  { slot: 'name_glow', code: 'glow_purple', price: 500, assetUrl: null, sortOrder: 1 },
  { slot: 'name_glow', code: 'glow_red', price: 350, assetUrl: null, sortOrder: 2 },
  { slot: 'badge', code: 'early_adopter', price: 200, assetUrl: '/shop/badge-early-adopter.png', sortOrder: 1 },
  { slot: 'badge', code: 'top_rated', price: 300, assetUrl: '/shop/badge-top-rated.png', sortOrder: 2 },
];

export interface EquippedItem {
  code: string;
  slot: ShopSlot;
  assetUrl: string | null;
}

export type Cosmetics = Partial<Record<Exclude<ShopSlot, 'badge'>, EquippedItem>> & { badges: EquippedItem[] };

export class CatalogDto {
  @IsOptional()
  @IsUUID()
  userId?: string;
}

export class BuyDto {
  @IsUUID()
  userId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  itemIds!: string[];
}

export class EquipDto {
  @IsUUID()
  userId!: string;

  @IsUUID()
  itemId!: string;

  @IsBoolean()
  equipped!: boolean;
}

export class CosmeticsDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  userIds!: string[];
}

export class SaveItemDto {
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsIn(SHOP_SLOTS)
  slot!: ShopSlot;

  @IsString()
  @Matches(/^[a-z0-9_]{2,40}$/)
  code!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  price!: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  assetUrl?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;
}

@Injectable()
export class ShopService implements OnModuleInit {
  private readonly logger = new Logger(ShopService.name);

  constructor(
    @InjectRepository(ShopItem) private readonly items: Repository<ShopItem>,
    @InjectRepository(UserItem) private readonly owned: Repository<UserItem>,
    @InjectRepository(ShopOrder) private readonly orders: Repository<ShopOrder>,
    private readonly dataSource: DataSource,
    private readonly wallet: WalletClient,
  ) {}

  async onModuleInit() {
    await this.items.createQueryBuilder().insert().values(SEED).orIgnore().execute();
  }

  async catalog(userId?: string) {
    const [items, mine] = await Promise.all([
      this.items.find({ where: { isActive: true }, order: { slot: 'ASC', sortOrder: 'ASC' } }),
      userId ? this.owned.find({ where: { userId } }) : Promise.resolve<UserItem[]>([]),
    ]);
    const mineById = new Map(mine.map((row) => [row.itemId, row]));
    const activeIds = new Set(items.map((item) => item.id));
    const ownedInactive = mine.filter((row) => !activeIds.has(row.itemId)).map((row) => row.itemId);
    const extra = ownedInactive.length ? await this.items.find({ where: { id: In(ownedInactive) } }) : [];

    return [...items, ...extra].map((item) => ({
      ...item,
      owned: mineById.has(item.id),
      equipped: mineById.get(item.id)?.equipped ?? false,
    }));
  }

  async buy(userId: string, itemIds: string[]) {
    const ids = [...new Set(itemIds)];
    const items = await this.items.find({ where: { id: In(ids), isActive: true } });
    if (items.length !== ids.length) throw rpcError(HttpStatus.BAD_REQUEST, 'Some items are not available');

    const already = await this.owned.find({ where: { userId, itemId: In(ids) } });
    if (already.length) throw rpcError(HttpStatus.CONFLICT, 'Some items are already purchased', { code: 'ALREADY_OWNED' });

    const total = items.reduce((sum, item) => sum + item.price, 0);
    const orderId = randomUUID();
    await this.orders.insert({ id: orderId, userId, total, itemIds: ids });

    if (total > 0) {
      try {
        await this.wallet.apply({
          userId,
          kind: 'bonus',
          type: 'shop_purchase',
          amount: -total,
          idempotencyKey: `shop:${orderId}`,
          description: items.map((item) => item.code).join(', '),
        });
      } catch (error) {
        await this.orders.delete({ id: orderId });
        throw error;
      }
    }

    try {
      await this.owned.createQueryBuilder().insert().values(ids.map((itemId) => ({ userId, itemId }))).orIgnore().execute();
    } catch (error) {
      this.logger.error(`Shop order ${orderId} failed after payment: ${String(error)}`);
      if (total > 0) {
        await this.wallet.apply({ userId, kind: 'bonus', type: 'shop_refund', amount: total, idempotencyKey: `shop-refund:${orderId}` });
      }
      await this.orders.update({ id: orderId }, { status: 'refunded' });
      throw rpcError(HttpStatus.INTERNAL_SERVER_ERROR, 'Purchase failed, bonuses were returned');
    }

    return { orderId, total, items: await this.catalog(userId) };
  }

  async equip(userId: string, itemId: string, equipped: boolean) {
    const row = await this.owned.findOne({ where: { userId, itemId } });
    if (!row) throw rpcError(HttpStatus.NOT_FOUND, 'Item is not purchased');
    const item = await this.items.findOneOrFail({ where: { id: itemId } });

    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(UserItem);
      if (equipped) {
        const sameSlot = await repo
          .createQueryBuilder('u')
          .innerJoin(ShopItem, 'i', 'i.id = u."itemId"')
          .where('u."userId" = :userId AND u.equipped = true AND i.slot = :slot', { userId, slot: item.slot })
          .orderBy('u."purchasedAt"', 'ASC')
          .getMany();
        const limit = item.slot === 'badge' ? MAX_BADGES - 1 : 0;
        const toRelease = sameSlot.filter((other) => other.itemId !== itemId).slice(0, Math.max(0, sameSlot.length - limit));
        for (const other of toRelease) await repo.update({ userId, itemId: other.itemId }, { equipped: false });
      }
      await repo.update({ userId, itemId }, { equipped });
    });

    return this.catalog(userId);
  }

  async cosmetics(userIds: string[]): Promise<Record<string, Cosmetics>> {
    if (!userIds.length) return {};
    const rows = await this.owned
      .createQueryBuilder('u')
      .innerJoin(ShopItem, 'i', 'i.id = u."itemId"')
      .select('u."userId"', 'userId')
      .addSelect('i.code', 'code')
      .addSelect('i.slot', 'slot')
      .addSelect('i."assetUrl"', 'assetUrl')
      .where('u."userId" IN (:...userIds) AND u.equipped = true', { userIds })
      .orderBy('u."purchasedAt"', 'ASC')
      .getRawMany<{ userId: string; code: string; slot: ShopSlot; assetUrl: string | null }>();

    const result: Record<string, Cosmetics> = {};
    for (const row of rows) {
      const entry = (result[row.userId] ??= { badges: [] });
      const item: EquippedItem = { code: row.code, slot: row.slot, assetUrl: row.assetUrl };
      if (row.slot === 'badge') entry.badges.push(item);
      else entry[row.slot] = item;
    }
    return result;
  }

  adminList() {
    return this.items.find({ order: { slot: 'ASC', sortOrder: 'ASC' } });
  }

  async save(data: SaveItemDto) {
    const duplicate = await this.items.findOne({ where: { code: data.code } });
    if (duplicate && duplicate.id !== data.id) throw rpcError(HttpStatus.CONFLICT, 'Item code already exists');
    const values = {
      slot: data.slot,
      code: data.code,
      price: data.price,
      assetUrl: data.assetUrl ?? null,
      isActive: data.isActive ?? true,
      sortOrder: data.sortOrder ?? 0,
    };
    if (data.id) {
      await this.items.update({ id: data.id }, values);
      return this.items.findOneOrFail({ where: { id: data.id } });
    }
    return this.items.save(this.items.create(values));
  }
}

@Controller()
export class ShopController {
  constructor(private readonly shop: ShopService) {}

  @MessagePattern('rewards.shop.catalog')
  catalog(@Payload() data: CatalogDto) {
    return this.shop.catalog(data.userId);
  }

  @MessagePattern('rewards.shop.buy')
  buy(@Payload() data: BuyDto) {
    return this.shop.buy(data.userId, data.itemIds);
  }

  @MessagePattern('rewards.shop.equip')
  equip(@Payload() data: EquipDto) {
    return this.shop.equip(data.userId, data.itemId, data.equipped);
  }

  @MessagePattern('rewards.cosmetics.byUsers')
  cosmetics(@Payload() data: CosmeticsDto) {
    return this.shop.cosmetics(data.userIds);
  }

  @MessagePattern('rewards.admin.shop')
  adminList() {
    return this.shop.adminList();
  }

  @MessagePattern('rewards.admin.shop.save')
  save(@Payload() data: SaveItemDto) {
    return this.shop.save(data);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([ShopItem, UserItem, ShopOrder])],
  providers: [ShopService],
  controllers: [ShopController],
})
export class ShopModule {}

import { Body, Controller, Get, Inject, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles, RolesGuard } from '../auth/guards/role-guard';
import { Public } from '../auth/public.decorator';
import { CurrentUser } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { sendRpc } from '../common/rpc';
import {
  AffiliateTransferDto,
  BuyItemsDto,
  CosmeticsQueryDto,
  EquipItemDto,
  RedeemPromoBodyDto,
  SavePromoDto,
  SaveShopItemDto,
  UpdateAchievementDto,
} from './dto';

const IS_PRO = false;

@ApiTags('rewards')
@Controller('rewards')
@UseGuards(RolesGuard)
export class RewardsController {
  constructor(@Inject('REWARDS_SERVICE') private readonly rewardsClient: ClientProxy) {}

  @Get('achievements')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Own achievements with progress' })
  achievements(@CurrentUser() user: AuthUser) {
    return sendRpc(this.rewardsClient, 'rewards.achievements.me', { userId: user.id, role: user.role });
  }

  @Post('promo')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Redeem a promo code' })
  redeem(@CurrentUser() user: AuthUser, @Body() body: RedeemPromoBodyDto) {
    return sendRpc(this.rewardsClient, 'rewards.promo.redeem', { userId: user.id, code: body.code });
  }

  @Get('shop')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Store items with own purchases' })
  shop(@CurrentUser() user: AuthUser) {
    return sendRpc(this.rewardsClient, 'rewards.shop.catalog', { userId: user.id });
  }

  @Post('shop/buy')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Buy store items for bonuses' })
  buy(@CurrentUser() user: AuthUser, @Body() body: BuyItemsDto) {
    return sendRpc(this.rewardsClient, 'rewards.shop.buy', { userId: user.id, itemIds: body.itemIds });
  }

  @Patch('shop/equip')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Turn a purchased item on or off' })
  equip(@CurrentUser() user: AuthUser, @Body() body: EquipItemDto) {
    return sendRpc(this.rewardsClient, 'rewards.shop.equip', { userId: user.id, ...body });
  }

  @Public()
  @Get('cosmetics')
  @ApiOperation({ summary: 'Active profile items of users' })
  cosmetics(@Query() query: CosmeticsQueryDto) {
    return sendRpc(this.rewardsClient, 'rewards.cosmetics.byUsers', { userIds: query.ids });
  }

  @Roles('admin')
  @Get('admin/achievements')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Achievement settings (admin)' })
  adminAchievements() {
    return sendRpc(this.rewardsClient, 'rewards.admin.achievements');
  }

  @Roles('admin')
  @Patch('admin/achievements/:code')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Change achievement reward or turn it off (admin)' })
  updateAchievement(@Param('code') code: string, @Body() body: UpdateAchievementDto) {
    return sendRpc(this.rewardsClient, 'rewards.admin.achievements.update', { code, ...body });
  }

  @Roles('admin')
  @Get('admin/promo')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Promo codes (admin)' })
  promoList() {
    return sendRpc(this.rewardsClient, 'rewards.admin.promo');
  }

  @Roles('admin')
  @Post('admin/promo')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Create or update a promo code (admin)' })
  savePromo(@Body() body: SavePromoDto) {
    return sendRpc(this.rewardsClient, 'rewards.admin.promo.save', body);
  }

  @Roles('admin')
  @Get('admin/shop')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Store items (admin)' })
  shopList() {
    return sendRpc(this.rewardsClient, 'rewards.admin.shop');
  }

  @Roles('admin')
  @Post('admin/shop')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Create or update a store item (admin)' })
  saveItem(@Body() body: SaveShopItemDto) {
    return sendRpc(this.rewardsClient, 'rewards.admin.shop.save', body);
  }
}

@ApiTags('affiliate')
@Controller('affiliate')
export class AffiliateController {
  constructor(
    @Inject('REWARDS_SERVICE') private readonly rewardsClient: ClientProxy,
    @Inject('INVOICES_SERVICE') private readonly escrowClient: ClientProxy,
  ) {}

  @Get('me')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Affiliate balance, limits and referrals' })
  async me(@CurrentUser() user: AuthUser) {
    const [wallet, stats] = await Promise.all([
      sendRpc<Record<string, number | Record<string, number>>>(this.escrowClient, 'wallet.affiliate.summary', { userId: user.id, isPro: IS_PRO }),
      sendRpc<{ referrals: number }>(this.rewardsClient, 'rewards.referrals.stats', { userId: user.id }),
    ]);
    return { ...wallet, referrals: stats.referrals, username: user.username, isPro: IS_PRO };
  }

  @Post('transfer')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Move affiliate earnings to the main balance' })
  transfer(@CurrentUser() user: AuthUser, @Body() body: AffiliateTransferDto) {
    return sendRpc(this.escrowClient, 'wallet.affiliate.transfer', { userId: user.id, amount: body.amount, isPro: IS_PRO });
  }
}

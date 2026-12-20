import { Body, Controller, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { sendRpc } from '../common/rpc';
import { TranslateBodyDto } from './dto';

@ApiTags('translation')
@Controller('translate')
@UseGuards(ThrottlerGuard)
export class TranslationController {
  constructor(@Inject('TRANSLATION_SERVICE') private readonly translationClient: ClientProxy) {}

  @Post()
  @HttpCode(200)
  @Throttle({ default: { ttl: 60 * 1000, limit: 60 } })
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Translate a project, proposal or chat message' })
  translate(@CurrentUser() user: AuthUser, @Body() body: TranslateBodyDto) {
    return sendRpc(this.translationClient, 'translation.translate', { ...body, userId: user.id, role: user.role });
  }
}

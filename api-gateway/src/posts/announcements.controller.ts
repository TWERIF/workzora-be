import { Body, Controller, Delete, Get, Inject, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles, RolesGuard } from '../auth/guards/role-guard';
import { Public } from '../auth/public.decorator';
import { sendRpc } from '../common/rpc';
import { AnnouncementDto, AnnouncementLocaleQueryDto } from './announcements.dto';

@ApiTags('Announcements')
@Controller('announcements')
@UseGuards(RolesGuard)
export class AnnouncementsController {
  constructor(@Inject('POSTS_SERVICE') private readonly postsClient: ClientProxy) {}

  @Public()
  @Get('active')
  @ApiOperation({ summary: 'Active popup announcement' })
  async active(@Query() { locale }: AnnouncementLocaleQueryDto) {
    const announcement = await sendRpc<object | null>(this.postsClient, 'announcements.active', { locale });
    return { announcement: announcement ?? null };
  }

  @Roles('admin')
  @Get()
  @ApiCookieAuth()
  @ApiOperation({ summary: 'All announcements (admin)' })
  list() {
    return sendRpc(this.postsClient, 'announcements.list', {});
  }

  @Roles('admin')
  @Post()
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Create an announcement (admin)' })
  create(@Body() body: AnnouncementDto) {
    return sendRpc(this.postsClient, 'announcements.create', body);
  }

  @Roles('admin')
  @Put(':id')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Edit an announcement (admin)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: AnnouncementDto) {
    return sendRpc(this.postsClient, 'announcements.update', { ...body, id });
  }

  @Roles('admin')
  @Delete(':id')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Delete an announcement (admin)' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return sendRpc(this.postsClient, 'announcements.delete', { id });
  }
}

import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Roles, RolesGuard } from '../auth/guards/role-guard';
import { Public } from '../auth/public.decorator';
import { CurrentUser, UserRole } from '../common/auth-user';
import type { AuthUser } from '../common/auth-user';
import { ProjectRecord } from '../common/project';
import { sendRpc } from '../common/rpc';
import { AdminEscrowQueryDto, CreateEscrowBodyDto, OpenDisputeBodyDto, ResolveDisputeBodyDto } from './dto/invoice.dto';

interface EscrowRecord {
  id: string;
  projectId: string;
  clientId: string;
  freelancerId: string;
}

interface EscrowUser {
  id: string;
  firstName: string;
  lastName: string;
}

@ApiTags('escrow')
@Controller('escrow')
@UseGuards(RolesGuard)
export class EscrowController {
  constructor(
    @Inject('INVOICES_SERVICE') private readonly invoicesClient: ClientProxy,
    @Inject('PROJECT_SERVICE') private readonly projectClient: ClientProxy,
    @Inject('USER_SERVICE') private readonly userClient: ClientProxy,
  ) {}

  @Roles('client')
  @Post()
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Reserve the project budget from the balance' })
  async create(@Body() data: CreateEscrowBodyDto, @CurrentUser() user: AuthUser) {
    const project = await sendRpc<ProjectRecord | null>(this.projectClient, 'projects.findOneProject', { id: data.projectId });

    if (!project || project.clientId !== user.id) {
      throw new ForbiddenException('Only the project owner can reserve funds');
    }
    if (project.status !== 'awaiting_payment' || !project.freelancerId) {
      throw new BadRequestException('This project is not awaiting payment');
    }

    return sendRpc(this.invoicesClient, 'invoices.createFromWallet', {
      amount: Math.round(Number(project.price) * 100),
      projectId: project.id,
      clientId: project.clientId,
      freelancerId: project.freelancerId,
    });
  }

  @Roles('admin')
  @Get('admin/list')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Escrows by status (admin)' })
  async adminList(@Query() query: AdminEscrowQueryDto) {
    const result = await sendRpc<{ data: EscrowRecord[] }>(this.invoicesClient, 'invoices.admin.list', query);
    const projectIds = [...new Set(result.data.map((row) => row.projectId))];
    const userIds = [...new Set(result.data.flatMap((row) => [row.clientId, row.freelancerId]))];
    const [projects, users] = await Promise.all([
      projectIds.length ? sendRpc<ProjectRecord[]>(this.projectClient, 'projects.findManyByIds', { ids: projectIds }) : Promise.resolve<ProjectRecord[]>([]),
      userIds.length ? sendRpc<EscrowUser[]>(this.userClient, 'users.getMany', userIds) : Promise.resolve<EscrowUser[]>([]),
    ]);
    const projectsById = new Map(projects.map((project) => [project.id, project]));
    const usersById = new Map(users.map((user) => [user.id, user]));

    return {
      ...result,
      data: result.data.map((row) => ({
        ...row,
        projectTitle: projectsById.get(row.projectId)?.title ?? null,
        client: usersById.get(row.clientId) ?? null,
        freelancer: usersById.get(row.freelancerId) ?? null,
      })),
    };
  }

  @Get('project/:projectId')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Escrow of a project for its parties' })
  async getByProject(@Param('projectId', ParseUUIDPipe) projectId: string, @CurrentUser() user: AuthUser) {
    const project = await sendRpc<ProjectRecord | null>(this.projectClient, 'projects.findOneProject', { id: projectId });
    const isParty = project && (project.clientId === user.id || project.freelancerId === user.id);
    if (!isParty && user.role !== UserRole.ADMIN) throw new ForbiddenException('Only the parties of the project can see its escrow');
    const invoice = await sendRpc<{ id: string; status: number } | null>(this.invoicesClient, 'invoices.getByProjectId', { id: projectId }).catch(() => null);
    return invoice ? { id: invoice.id, status: invoice.status } : null;
  }

  @Get(':id')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Escrow details for its parties or an admin' })
  getById(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return sendRpc(this.invoicesClient, 'invoices.getForUser', {
      id,
      userId: user.id,
      isAdmin: user.role === UserRole.ADMIN,
    });
  }

  @Get('status/:invoiceId')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Payment status by Monobank invoice id' })
  getStatus(@Param('invoiceId') invoiceId: string, @CurrentUser() user: AuthUser) {
    return sendRpc(this.invoicesClient, 'invoices.status', { invoiceId, userId: user.id });
  }

  @Post(':id/confirm')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Client confirms the work and releases the funds' })
  confirm(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return sendRpc(this.invoicesClient, 'invoices.confirm', { clientId: user.id, invoiceId: id });
  }

  @Post(':id/dispute')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Open a dispute' })
  openDispute(@Param('id', ParseUUIDPipe) id: string, @Body() data: OpenDisputeBodyDto, @CurrentUser() user: AuthUser) {
    return sendRpc(this.invoicesClient, 'invoices.dispute.open', { reason: data.reason, initiatorId: user.id, invoiceId: id });
  }

  @Roles('admin')
  @Post(':id/dispute/resolve')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Resolve a dispute (admin)' })
  resolveDispute(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() data: ResolveDisputeBodyDto,
    @CurrentUser() user: AuthUser,
  ) {
    return sendRpc(this.invoicesClient, 'invoices.dispute.resolve', { ...data, adminId: user.id, invoiceId: id });
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('webhook/status')
  @HttpCode(200)
  @ApiOperation({ summary: 'Monobank webhook, the status is re-read from Monobank' })
  handleWebhookStatus(@Body('invoiceId') invoiceId: unknown) {
    if (typeof invoiceId !== 'string' || !invoiceId || invoiceId.length > 100) {
      throw new BadRequestException('invoiceId is required');
    }
    return sendRpc(this.invoicesClient, 'invoices.webhook.status', { invoiceId });
  }
}

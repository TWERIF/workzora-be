import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ClientProxy } from '@nestjs/microservices';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CloudinaryService } from '../cloudinary/cloudinary/cloudinary.service';
import { assertAttachment, DOCUMENT_UPLOAD_LIMIT } from '../common/files';
import { Roles, RolesGuard } from '../auth/guards/role-guard';
import { Public } from '../auth/public.decorator';
import { CurrentUser, UserRole } from '../common/auth-user';
import type { AuthUser, RequestWithUser } from '../common/auth-user';
import { canViewProject, ProjectRecord } from '../common/project';
import { sendRpc } from '../common/rpc';
import {
  AdminProjectsQueryDto,
  AwaitingPaymentDto,
  CreateProjectDto,
  FeaturedDto,
  FindProjectsQueryDto,
  MyProjectsQueryDto,
  SearchQueryDto,
  UpdateProjectDto,
} from './dto';

interface TokenPayload {
  id: string;
  role: string;
}

interface InvitedFreelancer {
  id: string;
  role: string;
}

interface ClientSummary {
  id: string;
  firstName: string;
  lastName?: string;
}

@ApiTags('projects')
@Controller('projects')
@UseGuards(RolesGuard)
export class ProjectsController {
  constructor(
    @Inject('PROJECT_SERVICE') private readonly projectClient: ClientProxy,
    @Inject('USER_SERVICE') private readonly userClient: ClientProxy,
    @Inject('SEARCH_SERVICE') private readonly searchClient: ClientProxy,
    @Inject('AUTH_SERVICE') private readonly authClient: ClientProxy,
    @Inject('NOTIFICATIONS_SERVICE') private readonly notificationsClient: ClientProxy,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  @Roles('client')
  @Post('attachments')
  @ApiCookieAuth()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiOperation({ summary: 'Upload a project attachment' })
  @UseInterceptors(FileInterceptor('file', { limits: DOCUMENT_UPLOAD_LIMIT }))
  async uploadAttachment(@UploadedFile() file: Express.Multer.File | undefined) {
    const checked = assertAttachment(file);
    const url = await this.cloudinaryService.uploadProjectAttachment(checked);
    return { url, name: Buffer.from(checked.originalname, 'latin1').toString('utf8').slice(0, 200), size: checked.size, type: checked.mimetype.slice(0, 100) };
  }

  @Get('search')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Full text search over projects' })
  searchProjects(@Query() query: SearchQueryDto) {
    if (!query.searchTerm?.trim()) return [];
    return sendRpc(this.searchClient, 'projects.search', { searchTerm: query.searchTerm });
  }

  @Get('my')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Own projects by status' })
  getMyProjects(@CurrentUser() user: AuthUser, @Query() query: MyProjectsQueryDto) {
    return sendRpc(this.projectClient, 'projects.findMyProjects', { ...query, userId: user.id });
  }

  @Public()
  @Get('count')
  @ApiOperation({ summary: 'Number of projects' })
  count() {
    return sendRpc<number>(this.projectClient, 'projects.count', {});
  }

  @Public()
  @Get('topProjects')
  @ApiOperation({ summary: 'Projects for the home page' })
  async getTopProjects() {
    const projects = await sendRpc<ProjectRecord[]>(this.projectClient, 'projects.getTopProjects', {});
    return this.withClientNames(projects);
  }

  private async withClientNames<T extends { clientId: string }>(projects: T[]) {
    const clientIds = [...new Set(projects.map((project) => project.clientId))];
    const clients = await Promise.all(
      clientIds.map((id) => sendRpc<ClientSummary>(this.userClient, 'users.getPublic', { id }).catch(() => null)),
    );
    const namesById = new Map(
      clients.filter((client): client is ClientSummary => !!client).map((c) => [c.id, [c.firstName, c.lastName].filter(Boolean).join(' ')]),
    );
    return projects.map((project) => ({ ...project, clientName: namesById.get(project.clientId) ?? null }));
  }

  @Roles('admin')
  @Get('admin')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'All projects with status filter (admin)' })
  adminList(@Query() query: AdminProjectsQueryDto) {
    return sendRpc(this.projectClient, 'projects.adminList', query);
  }

  @Roles('client')
  @Post()
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Post a project' })
  async create(@CurrentUser() user: AuthUser, @Body() body: CreateProjectDto) {
    if (body.invitedFreelancerId) {
      if (body.invitedFreelancerId === user.id) throw new BadRequestException('You cannot offer a project to yourself');
      const freelancer = await sendRpc<InvitedFreelancer | null>(this.userClient, 'users.getPublic', { id: body.invitedFreelancerId }).catch(() => null);
      if (!freelancer || freelancer.role !== UserRole.FREELANCER) throw new BadRequestException('Freelancer not found');
    }

    const project = await sendRpc<ProjectRecord>(this.projectClient, 'projects.create', { ...body, clientId: user.id });
    if (project.invitedFreelancerId) {
      this.notificationsClient
        .emit('notification.create', {
          userId: project.invitedFreelancerId,
          type: 'projects',
          key: 'projectInvitation',
          params: { project: project.title },
          link: `/activeProjects/discussion/${project.id}`,
        })
        .subscribe({ error: () => undefined });
    }
    return project;
  }

  private async viewer(request: RequestWithUser): Promise<TokenPayload | null> {
    const token: unknown = request.cookies?.['access_token'];
    if (typeof token !== 'string' || !token) return null;
    return sendRpc<TokenPayload>(this.authClient, 'auth.verify', token).catch(() => null);
  }

  @Roles('client')
  @Patch(':id')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Edit own project, the price only while it is open' })
  async updateProject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateProjectDto,
    @CurrentUser() user: AuthUser,
  ) {
    const project = await this.getOwnedProject(id, user);
    if (body.price !== undefined && Number(body.price) !== Number(project.price) && project.status !== 'open') {
      throw new BadRequestException('The price cannot be changed after a freelancer was chosen');
    }
    if (body.time !== undefined && Number(body.time) !== Number(project.time) && project.status !== 'open') {
      throw new BadRequestException('The deadline cannot be changed after a freelancer was chosen');
    }
    return sendRpc(this.projectClient, 'projects.update', { ...body, id });
  }

  @Roles('client', 'admin')
  @Delete(':id')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Delete an unpaid project' })
  async deleteProject(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const project = await this.getOwnedProject(id, user);
    if (!['open', 'awaiting_payment'].includes(project.status)) {
      throw new BadRequestException('Only an unpaid project can be deleted');
    }
    return sendRpc(this.projectClient, 'projects.delete', { id });
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Project with its client' })
  async getOne(@Param('id', ParseUUIDPipe) id: string, @Req() request: RequestWithUser) {
    const project = await sendRpc<ProjectRecord | null>(this.projectClient, 'projects.findOneProject', { id });
    if (!project) throw new NotFoundException('Project not found');
    if (project.invitedFreelancerId && !canViewProject(project, await this.viewer(request))) {
      throw new ForbiddenException('This project is a private offer');
    }

    const client = await sendRpc(this.userClient, 'users.getPublic', { id: project.clientId }).catch(() => null);
    const { clientId: _clientId, ...rest } = project;
    return { ...rest, client };
  }

  @Get()
  @Public()
  @ApiOperation({ summary: 'Open projects with search and filters' })
  async findProjects(@Query() query: FindProjectsQueryDto) {
    const result = await sendRpc<{ data: ProjectRecord[] }>(this.projectClient, 'projects.findProjects', query);
    return { ...result, data: await this.withClientNames(result.data) };
  }

  @Roles('client')
  @Patch(':id/awaiting-payment')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Choose the freelancer, the project waits for payment' })
  toAwaitingPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AwaitingPaymentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return sendRpc(this.projectClient, 'projects.toAwaitingPayment', { id, freelancerId: body.freelancerId, clientId: user.id });
  }

  @Roles('client')
  @Patch(':id/completed')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Complete the project and release the escrow to the freelancer' })
  toCompleted(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return sendRpc(this.projectClient, 'projects.toInCompleted', { id, clientId: user.id });
  }

  @Roles('admin')
  @Patch(':id/featured')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Feature a project in the top list (admin)' })
  setFeatured(@Param('id', ParseUUIDPipe) id: string, @Body() body: FeaturedDto) {
    return sendRpc(this.projectClient, 'projects.setFeatured', { id, isFeatured: body.isFeatured });
  }

  @Roles('client', 'admin')
  @Patch(':id/closed')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Close an unpaid project (owner or admin)' })
  async toClosed(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const project = await this.getOwnedProject(id, user);
    if (!['open', 'awaiting_payment'].includes(project.status)) {
      throw new BadRequestException('Only an unpaid project can be closed');
    }
    return sendRpc(this.projectClient, 'projects.toClosed', { id });
  }

  private async getOwnedProject(id: string, user: AuthUser) {
    const project = await sendRpc<ProjectRecord | null>(this.projectClient, 'projects.findOneProject', { id });
    if (!project) throw new NotFoundException('Project not found');
    if (project.clientId !== user.id && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only the project owner can change it');
    }
    return project;
  }
}

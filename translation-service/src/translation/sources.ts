import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { rpcError } from '../common/rpc-validation.pipe';
import type { TranslateDto } from './translation.dto';

export const PROJECTS_CLIENT = 'PROJECTS_CLIENT';
export const BIDS_CLIENT = 'BIDS_CLIENT';

interface RpcErrorPayload {
  statusCode?: number;
  message?: string;
}

interface ChatMessageSource {
  content: string;
  clientId: string;
  freelancerId: string | null;
}

type SourceRecord = Record<string, unknown> | null;

@Injectable()
export class SourceReader {
  constructor(
    @Inject(PROJECTS_CLIENT) private readonly projectsClient: ClientProxy,
    @Inject(BIDS_CLIENT) private readonly bidsClient: ClientProxy,
  ) {}

  async read({ entityType, entityId, field, userId, role }: TranslateDto): Promise<string> {
    if (entityType === 'message') {
      const message = await this.send<ChatMessageSource>(this.projectsClient, 'chat.getMessage', { messageId: entityId });
      const isParticipant = message.clientId === userId || message.freelancerId === userId;
      if (!isParticipant && role !== 'admin') throw rpcError(HttpStatus.FORBIDDEN, 'Not a participant of this chat');
      return message.content;
    }

    const record =
      entityType === 'project'
        ? await this.send<SourceRecord>(this.projectsClient, 'projects.findOneProject', { id: entityId })
        : await this.send<SourceRecord>(this.bidsClient, 'bids.findOne', { id: entityId });
    if (!record) throw rpcError(HttpStatus.NOT_FOUND, `${entityType === 'project' ? 'Project' : 'Proposal'} not found`);
    const value = record[field];
    return typeof value === 'string' ? value : '';
  }

  private async send<T>(client: ClientProxy, pattern: string, data: unknown): Promise<T> {
    try {
      return await firstValueFrom(client.send<T>(pattern, data));
    } catch (error: unknown) {
      const payload: RpcErrorPayload = typeof error === 'object' && error !== null ? (error as RpcErrorPayload) : {};
      throw new RpcException({
        statusCode: payload.statusCode ?? HttpStatus.BAD_GATEWAY,
        message: payload.message ?? 'Source service is unavailable',
      });
    }
  }
}

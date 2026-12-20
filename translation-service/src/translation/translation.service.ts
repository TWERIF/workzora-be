import { createHash } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, QueryFailedError, Repository } from 'typeorm';
import { rpcError } from '../common/rpc-validation.pipe';
import { SourceReader } from './sources';
import type { TranslateDto } from './translation.dto';
import { TRANSLATABLE_FIELDS, Translation } from './translation.entity';
import { Translator } from './translator';
import type { TextFormat } from './translator';

const MAX_CHARS = 10000;
const HTML_FIELDS = new Set(['project.description', 'bid.description']);
const USER_HOURLY_LIMIT = Number(process.env.TRANSLATION_USER_HOURLY_LIMIT) || 200;
const MONTHLY_CHAR_LIMIT = Number(process.env.TRANSLATION_MONTHLY_CHAR_LIMIT) || 450000;

export interface TranslationView {
  text: string;
  sourceLocale: string | null;
  targetLocale: string;
  sameLanguage: boolean;
  cached: boolean;
}

const isUniqueViolation = (error: unknown) =>
  error instanceof QueryFailedError && (error.driverError as { code?: string } | undefined)?.code === '23505';

@Injectable()
export class TranslationService {
  constructor(
    @InjectRepository(Translation) private readonly repo: Repository<Translation>,
    private readonly sources: SourceReader,
    private readonly translator: Translator,
  ) {}

  async translate(dto: TranslateDto): Promise<TranslationView> {
    const fields: readonly string[] = TRANSLATABLE_FIELDS[dto.entityType];
    if (!fields.includes(dto.field)) throw rpcError(HttpStatus.BAD_REQUEST, 'This field cannot be translated');

    const source = await this.sources.read(dto);
    if (!source.trim()) throw rpcError(HttpStatus.BAD_REQUEST, 'Nothing to translate');
    if (source.length > MAX_CHARS) throw rpcError(HttpStatus.BAD_REQUEST, `Text is longer than ${MAX_CHARS} characters`);

    const key = {
      entityType: dto.entityType,
      entityId: dto.entityId,
      field: dto.field,
      targetLocale: dto.targetLocale,
      sourceHash: createHash('sha256').update(source).digest('hex'),
    };
    const cached = await this.repo.findOne({ where: key });
    if (cached) return this.view(cached, true);

    await this.checkLimits(dto.userId, source.length);
    const format: TextFormat = HTML_FIELDS.has(`${dto.entityType}.${dto.field}`) ? 'html' : 'text';
    const result = await this.translator.translate(source, dto.targetLocale, format);

    try {
      const saved = await this.repo.save(
        this.repo.create({ ...key, text: result.text, sourceLocale: result.sourceLocale, characters: source.length, requestedBy: dto.userId }),
      );
      return this.view(saved, false);
    } catch (error: unknown) {
      if (!isUniqueViolation(error)) throw error;
      const existing = await this.repo.findOneOrFail({ where: key });
      return this.view(existing, true);
    }
  }

  private async checkLimits(userId: string, characters: number) {
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recent = await this.repo.count({ where: { requestedBy: userId, createdAt: MoreThan(hourAgo) } });
    if (recent >= USER_HOURLY_LIMIT) throw rpcError(HttpStatus.TOO_MANY_REQUESTS, 'Translation limit reached, try again later');

    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const row = await this.repo
      .createQueryBuilder('t')
      .select('COALESCE(SUM(t.characters), 0)', 'total')
      .where('t.createdAt >= :monthStart', { monthStart })
      .getRawOne<{ total: string }>();
    if (Number(row?.total ?? 0) + characters > MONTHLY_CHAR_LIMIT) {
      throw rpcError(HttpStatus.SERVICE_UNAVAILABLE, 'Translation quota is exhausted for this month');
    }
  }

  private view(translation: Translation, cached: boolean): TranslationView {
    return {
      text: translation.text,
      sourceLocale: translation.sourceLocale,
      targetLocale: translation.targetLocale,
      sameLanguage: translation.sourceLocale === translation.targetLocale,
      cached,
    };
  }
}

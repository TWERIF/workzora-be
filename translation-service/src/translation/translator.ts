import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { rpcError } from '../common/rpc-validation.pipe';
import type { TargetLocale } from './translation.entity';

export type TextFormat = 'text' | 'html';

export interface TranslatorResult {
  text: string;
  sourceLocale: string | null;
}

export abstract class Translator {
  abstract translate(text: string, targetLocale: TargetLocale, format: TextFormat): Promise<TranslatorResult>;
}

interface DeepLResponse {
  translations?: { detected_source_language?: string; text?: string }[];
}

const DEEPL_TARGETS: Record<TargetLocale, string> = { en: 'EN-US', uk: 'UK' };

@Injectable()
export class DeepLTranslator extends Translator {
  private readonly logger = new Logger(DeepLTranslator.name);
  private readonly key = process.env.DEEPL_API_KEY ?? '';
  private readonly url =
    process.env.DEEPL_API_URL ??
    (this.key.endsWith(':fx') ? 'https://api-free.deepl.com/v2/translate' : 'https://api.deepl.com/v2/translate');

  async translate(text: string, targetLocale: TargetLocale, format: TextFormat): Promise<TranslatorResult> {
    if (!this.key) throw rpcError(HttpStatus.SERVICE_UNAVAILABLE, 'Translation is not configured');

    let response: Response;
    try {
      response = await fetch(this.url, {
        method: 'POST',
        headers: { Authorization: `DeepL-Auth-Key ${this.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: [text],
          target_lang: DEEPL_TARGETS[targetLocale],
          ...(format === 'html' ? { tag_handling: 'html' } : {}),
        }),
        signal: AbortSignal.timeout(15000),
      });
    } catch (error: unknown) {
      this.logger.warn(`DeepL request failed: ${String(error)}`);
      throw rpcError(HttpStatus.BAD_GATEWAY, 'Translation provider is unavailable');
    }

    if (response.status === 456) throw rpcError(HttpStatus.SERVICE_UNAVAILABLE, 'Translation quota is exhausted');
    if (response.status === 429) throw rpcError(HttpStatus.TOO_MANY_REQUESTS, 'Translation provider is busy, try again later');
    if (!response.ok) {
      this.logger.warn(`DeepL responded ${response.status}: ${(await response.text()).slice(0, 200)}`);
      throw rpcError(HttpStatus.BAD_GATEWAY, 'Translation provider error');
    }

    const body = (await response.json()) as DeepLResponse;
    const result = body.translations?.[0];
    if (typeof result?.text !== 'string') throw rpcError(HttpStatus.BAD_GATEWAY, 'Translation provider error');
    return { text: result.text, sourceLocale: result.detected_source_language?.toLowerCase() ?? null };
  }
}

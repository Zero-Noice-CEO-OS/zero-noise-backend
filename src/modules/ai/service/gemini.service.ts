import {
  Injectable,
  Logger,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AIFailoverRouter,
  AIGeneration,
  AllAIProvidersFailedError,
  buildProviderChain,
} from './ai-failover';

/**
 * Entry point for every AI text generation in the app. Despite the name (kept so existing
 * modules keep injecting it), it routes across Primary Gemini -> Secondary Gemini -> Groq
 * with in-memory cooldowns; see ai-failover.ts.
 */
@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);
  private readonly router: AIFailoverRouter;

  constructor(private readonly configService: ConfigService) {
    const env = (key: string) =>
      this.configService.get<string>(key) || process.env[key];
    const providers = buildProviderChain({
      geminiPrimaryKey: env('GEMINI_API_KEY'),
      geminiSecondaryKey: env('GEMINI_API_KEY_SECONDARY'),
      groqKey: env('GROQ_API_KEY'),
      geminiModel: env('GEMINI_MODEL'),
      groqModel: env('GROQ_MODEL'),
      timeoutMs: Number(env('AI_PROVIDER_TIMEOUT_MS')) || undefined,
    });
    this.router = new AIFailoverRouter(providers, { logger: this.logger });

    if (providers.length === 0) {
      this.logger.warn(
        'No AI keys configured. Answers will be built from user data only.',
      );
    } else {
      this.logger.log(
        `AI failover chain: ${providers.map((p) => `${p.id} (${p.model})`).join(' -> ')}`,
      );
    }
  }

  get available(): boolean {
    return this.router.available;
  }

  /** Text plus which key/model answered. Throws AllAIProvidersFailedError when every key fails. */
  async generate(prompt: string, timeoutMs?: number, deadline?: number): Promise<AIGeneration> {
    return this.router.generate(prompt, timeoutMs, deadline);
  }

  /** Kept for existing callers; retries are replaced by failover to the next key. */
  async generateText(
    prompt: string,
    options?: { maxRetries?: number; timeoutMs?: number },
  ): Promise<string> {
    try {
      return (await this.router.generate(prompt, options?.timeoutMs)).text;
    } catch (err) {
      if (err instanceof AllAIProvidersFailedError) {
        throw new InternalServerErrorException('AI_UNAVAILABLE');
      }
      throw err;
    }
  }

  async callGemini(prompt: string): Promise<string> {
    return this.generateText(prompt);
  }
}

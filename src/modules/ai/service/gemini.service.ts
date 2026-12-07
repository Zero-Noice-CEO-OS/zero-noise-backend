import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenAI } from '@google/genai';

@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);
  private readonly aiClient?: GoogleGenAI;
  private readonly modelName: string;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('GEMINI_API_KEY');
    this.modelName = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

    if (!apiKey) {
      this.logger.warn('Gemini is unavailable. Local fallbacks are enabled.');
      return;
    }

    // Initialize Gemini client only once
    this.aiClient = new GoogleGenAI({ apiKey });
    this.logger.log(`Gemini Client initialized successfully using model: ${this.modelName}`);
  }

  get available(): boolean {
    return !!this.aiClient;
  }

  private async callWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    let timeoutId: NodeJS.Timeout;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error('AI Request Timed Out')), timeoutMs);
    });
    return Promise.race([promise, timeoutPromise]).finally(() => {
      clearTimeout(timeoutId);
    });
  }

  /**
   * Reusable method to generate text using the initialized Gemini client.
   * Sends a prompt to Gemini and returns only the generated text.
   */
  async generateText(prompt: string, options?: { maxRetries: number; timeoutMs: number }): Promise<string> {
    const client = this.aiClient;
    if (!client) throw new InternalServerErrorException('Gemini is unavailable');
    const maxRetries = options?.maxRetries ?? 2;
    let attempt = 0;
    const timeoutMs = options?.timeoutMs ?? 18000;

    while (attempt <= maxRetries) {
      const startTime = Date.now();
      try {
        this.logger.log(`Generating text with Gemini (Attempt ${attempt + 1}/${maxRetries + 1})...`);
        const responsePromise = client.models.generateContent({
          model: this.modelName,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
          },
        });

        const response = await this.callWithTimeout(responsePromise, timeoutMs);
        const duration = Date.now() - startTime;
        this.logger.log(`Gemini response received in ${duration}ms`);
        const text = response.text;
        if (!text) {
          throw new Error('Empty response from Gemini API');
        }
        return text;
      } catch (err: any) {
        attempt++;
        const duration = Date.now() - startTime;
        const errMsg = err instanceof Error ? err.message : String(err);
        const status = err.status || err.statusCode || err.response?.status;
        
        const isQuota = status === 429 || errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('Quota exceeded');
        const isTimeout = errMsg.includes('Timed Out') || errMsg.includes('timeout') || status === 408;

        if (isQuota) {
          this.logger.error(`Gemini Quota Exceeded (429): ${errMsg}`);
          throw new InternalServerErrorException('QUOTA_EXHAUSTED');
        }

        if (isTimeout) {
          this.logger.warn(`Gemini Timeout occurred: ${errMsg}`);
          if (attempt > maxRetries) {
            throw new InternalServerErrorException('TIMEOUT');
          }
        }

        // Exclude invalid key, bad request, prompt errors from retries
        const isClientError = status && status >= 400 && status < 500 && status !== 408;
        const isInvalidKey = errMsg.includes('API_KEY') || errMsg.includes('api key') || errMsg.includes('invalid') || status === 403;
        
        if (isClientError || isInvalidKey) {
          this.logger.error(`Non-retryable Gemini error (Status ${status}): ${errMsg}`);
          throw new InternalServerErrorException(`AI Request failed: ${errMsg}`);
        }

        this.logger.warn(
          `Gemini attempt ${attempt} failed [Time: ${duration}ms]. Reason: ${errMsg}. Retrying...`
        );
        
        if (attempt > maxRetries) {
          this.logger.error(`All ${maxRetries + 1} Gemini attempts failed. Final error: ${errMsg}`);
          throw new InternalServerErrorException(`AI connection failed: ${errMsg}`);
        }

        // Exponential backoff delay (1s, 2s)
        const delay = Math.pow(2, attempt) * 1000;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
    throw new InternalServerErrorException('AI connection failed');
  }

  /**
   * Compatibility method to support existing calls if any modules were using callGemini.
   */
  async callGemini(prompt: string): Promise<string> {
    return this.generateText(prompt);
  }
}

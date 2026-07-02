import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
}

@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);
  private readonly apiKey: string;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;

  constructor(private configService: ConfigService) {
    this.apiKey = this.configService.get<string>('GEMINI_API_KEY') || '';
    this.model =
      this.configService.get<string>('GEMINI_MODEL') || 'gemini-1.5-flash';
    this.timeoutMs = this.configService.get<number>('AI_TIMEOUT_MS') || 10000;
    this.maxRetries = this.configService.get<number>('AI_MAX_RETRIES') || 2;
  }

  async callGemini(prompt: string): Promise<string> {
    if (!this.apiKey) {
      throw new Error('GEMINI_API_KEY is not defined');
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.apiKey}`;

    let attempts = 0;
    while (attempts <= this.maxRetries) {
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        this.logger.log(
          `Calling Gemini API (Attempt ${attempts + 1}/${this.maxRetries + 1})...`,
        );
        const startTime = Date.now();

        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
            },
          }),
          signal: controller.signal,
        });

        clearTimeout(id);
        const latency = Date.now() - startTime;

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = (await response.json()) as GeminiResponse;
        this.logger.log(`Gemini API success. Latency: ${latency}ms`);

        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) {
          throw new Error('Empty response from Gemini API');
        }
        return text;
      } catch (err) {
        clearTimeout(id);
        attempts++;
        const errMsg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Gemini API error (Attempt ${attempts}): ${errMsg}`);
        if (attempts > this.maxRetries) {
          throw err;
        }
        await new Promise((res) => setTimeout(res, 1000));
      }
    }
    throw new Error('Gemini API call failed after retries');
  }
}

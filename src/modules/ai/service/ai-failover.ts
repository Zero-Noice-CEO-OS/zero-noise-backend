import { GoogleGenAI, ThinkingLevel } from '@google/genai';

/**
 * Multi-key AI failover: Primary Gemini key -> Secondary Gemini key -> Groq.
 *
 * Each key gets one fast attempt. A key that fails with a quota, auth or timeout error
 * is put in cooldown (in memory) so later requests skip it instantly instead of
 * spending seconds on a dead key. When every key fails or is cooling down, the router
 * throws AllAIProvidersFailedError and the caller answers from the user's own data.
 */

export type AIFailureKind =
  'quota' | 'auth' | 'timeout' | 'transient' | 'bad_request';

/** How long a key is skipped after each kind of failure. */
export const AI_COOLDOWN_MS: Record<AIFailureKind, number> = {
  quota: 15 * 60_000, // quota / credits / rate limit
  auth: 6 * 60 * 60_000, // invalid/revoked key, or a model this key cannot use (404)
  timeout: 60_000, // slow or hung provider
  transient: 30_000, // 5xx, network, empty reply
  bad_request: 0, // the request itself was rejected; the key is fine
};

export interface AIKeyProvider {
  /** Stable id used for cooldown tracking, e.g. "gemini-primary". */
  id: string;
  model: string;
  timeoutMs: number;
  generate(prompt: string, signal: AbortSignal): Promise<string>;
}

export interface AIGeneration {
  text: string;
  providerId: string;
  model: string;
  durationMs: number;
}

export class AllAIProvidersFailedError extends Error {
  constructor(readonly failures: string[]) {
    super(
      `All AI providers failed: ${failures.join('; ') || 'none configured'}`,
    );
    this.name = 'AllAIProvidersFailedError';
  }
}

interface ErrorLike {
  status?: unknown;
  statusCode?: unknown;
  code?: unknown;
  response?: { status?: unknown };
  message?: unknown;
}

export function classifyAIError(err: unknown): AIFailureKind {
  const e = (err ?? {}) as ErrorLike;
  const rawStatus = e.status ?? e.statusCode ?? e.response?.status ?? e.code;
  const status =
    typeof rawStatus === 'number' ? rawStatus : Number(rawStatus) || undefined;
  const rawMessage =
    typeof e.message === 'string'
      ? e.message
      : typeof err === 'string'
        ? err
        : '';
  const msg = rawMessage.toLowerCase();

  if (
    status === 408 ||
    status === 504 ||
    /timed? ?out|timeout|aborted|deadline/.test(msg)
  ) {
    return 'timeout';
  }
  if (
    status === 429 ||
    /resource_exhausted|quota|rate.?limit|credit|billing|insufficient/.test(msg)
  ) {
    return 'quota';
  }
  if (
    status === 401 ||
    status === 403 ||
    status === 404 ||
    /api.?key|unauthori[sz]ed|permission|forbidden|invalid.*key/.test(msg)
  ) {
    return 'auth';
  }
  if (status !== undefined && status >= 400 && status < 500)
    return 'bad_request';
  return 'transient';
}

/** Cooldowns shared by every router instance in the process (several modules create one). */
const sharedCooldowns = new Map<string, number>();

export interface AIFailoverOptions {
  now?: () => number;
  cooldowns?: Map<string, number>;
  logger?: { log(msg: string): void; warn(msg: string): void };
}

export class AIFailoverRouter {
  private readonly now: () => number;
  private readonly cooldowns: Map<string, number>;

  constructor(
    readonly providers: AIKeyProvider[],
    private readonly options: AIFailoverOptions = {},
  ) {
    this.now = options.now ?? Date.now;
    this.cooldowns = options.cooldowns ?? sharedCooldowns;
  }

  get available(): boolean {
    return this.providers.length > 0;
  }

  /** Epoch ms until which a provider is skipped (0 when healthy). */
  cooldownUntil(providerId: string): number {
    return this.cooldowns.get(providerId) ?? 0;
  }

  async generate(
    prompt: string,
    timeoutOverrideMs?: number,
    deadline?: number,
  ): Promise<AIGeneration> {
    const failures: string[] = [];

    for (const provider of this.providers) {
      if (this.cooldownUntil(provider.id) > this.now()) {
        failures.push(`${provider.id}: cooling down`);
        continue;
      }

      const started = this.now();
      const remaining = deadline === undefined ? Infinity : deadline - started;
      if (remaining <= 0) break;
      const timeoutMs = Math.min(timeoutOverrideMs ?? provider.timeoutMs, remaining);
      try {
        const text = await withTimeout(
          (signal) => provider.generate(prompt, signal),
          timeoutMs,
        );
        if (!text || !text.trim()) throw new Error('Empty response');
        this.cooldowns.delete(provider.id);
        const durationMs = this.now() - started;
        this.options.logger?.log(
          `AI answered by ${provider.id} (${provider.model}) in ${durationMs}ms`,
        );
        return {
          text,
          providerId: provider.id,
          model: provider.model,
          durationMs,
        };
      } catch (err) {
        const kind = classifyAIError(err);
        const cooldown = AI_COOLDOWN_MS[kind];
        if (cooldown > 0 && !(err instanceof AITimeoutError && remaining <= (timeoutOverrideMs ?? provider.timeoutMs)))
          this.cooldowns.set(provider.id, this.now() + cooldown);
        const reason = err instanceof Error ? err.message : String(err);
        failures.push(`${provider.id}: ${kind}`);
        this.options.logger?.warn(
          `AI provider ${provider.id} failed (${kind}) after ${this.now() - started}ms: ${reason.slice(0, 200)}` +
            (cooldown > 0
              ? ` - skipped for ${Math.round(cooldown / 1000)}s`
              : ''),
        );
      }
    }

    throw new AllAIProvidersFailedError(failures);
  }
}

class AITimeoutError extends Error {
  constructor(ms: number) {
    super(`AI request timed out after ${ms}ms`);
  }
}

/** Runs the call with an AbortSignal and gives up at the deadline even if the SDK ignores the signal. */
async function withTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new AITimeoutError(timeoutMs));
    }, timeoutMs);
  });
  try {
    return await Promise.race([run(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

const MAX_OUTPUT_TOKENS = 1200;

export function createGeminiProvider(
  id: string,
  apiKey: string,
  model: string,
  timeoutMs: number,
): AIKeyProvider {
  const client = new GoogleGenAI({ apiKey });
  // Flash models think by default, which adds seconds; coaching JSON does not need it.
  const thinkingConfig = /^gemini-2\.5-flash/.test(model)
    ? { thinkingBudget: 0 }
    : /^gemini-3(\.\d+)?-flash/.test(model)
      ? { thinkingLevel: ThinkingLevel.MINIMAL }
      : undefined;
  return {
    id,
    model,
    timeoutMs,
    async generate(prompt, signal) {
      const response = await client.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          temperature: 0.6,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          abortSignal: signal,
          ...(thinkingConfig && { thinkingConfig }),
        },
      });
      return response.text ?? '';
    },
  };
}

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

export function createGroqProvider(
  apiKey: string,
  model: string,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
): AIKeyProvider {
  return {
    id: 'groq',
    model,
    timeoutMs,
    async generate(prompt, signal) {
      const res = await fetchImpl(GROQ_URL, {
        method: 'POST',
        signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content:
                'You are a concise executive coach. Reply with a single valid JSON object only.',
            },
            { role: 'user', content: prompt },
          ],
          response_format: { type: 'json_object' },
          temperature: 0.6,
          max_tokens: MAX_OUTPUT_TOKENS,
          // gpt-oss models reason before answering; low effort keeps replies under a second
          ...(/gpt-oss/.test(model) && { reasoning_effort: 'low' }),
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw Object.assign(
          new Error(`Groq ${res.status}: ${body.slice(0, 300)}`),
          { status: res.status },
        );
      }
      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      return data.choices?.[0]?.message?.content ?? '';
    },
  };
}

export interface AIKeyConfig {
  geminiPrimaryKey?: string;
  geminiSecondaryKey?: string;
  groqKey?: string;
  geminiModel?: string;
  groqModel?: string;
  timeoutMs?: number;
}

/** Builds the provider chain in failover order from whichever keys are configured. */
export function buildProviderChain(config: AIKeyConfig): AIKeyProvider[] {
  const timeoutMs =
    config.timeoutMs && config.timeoutMs > 0 ? config.timeoutMs : 6000;
  const geminiModel = config.geminiModel || 'gemini-3.5-flash-lite';
  const chain: AIKeyProvider[] = [];
  if (config.geminiPrimaryKey) {
    chain.push(
      createGeminiProvider(
        'gemini-primary',
        config.geminiPrimaryKey,
        geminiModel,
        timeoutMs,
      ),
    );
  }
  if (config.geminiSecondaryKey) {
    chain.push(
      createGeminiProvider(
        'gemini-secondary',
        config.geminiSecondaryKey,
        geminiModel,
        timeoutMs,
      ),
    );
  }
  if (config.groqKey) {
    chain.push(
      createGroqProvider(
        config.groqKey,
        config.groqModel || 'openai/gpt-oss-120b',
        timeoutMs,
      ),
    );
  }
  return chain;
}

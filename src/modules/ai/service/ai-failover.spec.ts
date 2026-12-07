import {
  AI_COOLDOWN_MS,
  AIFailoverRouter,
  AIKeyProvider,
  AllAIProvidersFailedError,
  buildProviderChain,
  classifyAIError,
  createGroqProvider,
} from './ai-failover';

const quotaError = () =>
  Object.assign(new Error('RESOURCE_EXHAUSTED: Quota exceeded'), {
    status: 429,
  });
const authError = () =>
  Object.assign(new Error('API key not valid'), { status: 400 });

function provider(
  id: string,
  behaviour: () => Promise<string>,
  timeoutMs = 1000,
): AIKeyProvider & { generate: jest.Mock } {
  return { id, model: `${id}-model`, timeoutMs, generate: jest.fn(behaviour) };
}

describe('AI 3-key failover', () => {
  let clock: number;
  let cooldowns: Map<string, number>;
  const now = () => clock;

  beforeEach(() => {
    clock = 1_000_000;
    cooldowns = new Map();
  });

  it('shares one chat deadline across providers and skips the rest after expiry', async () => {
    const slow = provider('slow', async () => {
      clock += 3800;
      throw quotaError();
    });
    const fallback = provider('fallback', async () => 'late answer');
    const router = new AIFailoverRouter([slow, fallback], { now, cooldowns });

    await expect(router.generate('prompt', undefined, clock + 3800)).rejects.toBeInstanceOf(AllAIProvidersFailedError);
    expect(slow.generate).toHaveBeenCalledTimes(1);
    expect(fallback.generate).not.toHaveBeenCalled();
  });

  it('uses the primary Gemini key when it works', async () => {
    const primary = provider('gemini-primary', async () => '{"summary":"a"}');
    const secondary = provider(
      'gemini-secondary',
      async () => '{"summary":"b"}',
    );
    const router = new AIFailoverRouter([primary, secondary], {
      now,
      cooldowns,
    });

    await expect(router.generate('p')).resolves.toMatchObject({
      text: '{"summary":"a"}',
      providerId: 'gemini-primary',
    });
    expect(secondary.generate).not.toHaveBeenCalled();
  });

  it('moves straight to key 2 on a quota error, then to Groq, without retrying the dead key', async () => {
    const primary = provider('gemini-primary', async () => {
      throw quotaError();
    });
    const secondary = provider('gemini-secondary', async () => {
      throw quotaError();
    });
    const groq = provider('groq', async () => '{"summary":"groq"}');
    const router = new AIFailoverRouter([primary, secondary, groq], {
      now,
      cooldowns,
    });

    await expect(router.generate('p')).resolves.toMatchObject({
      providerId: 'groq',
      text: '{"summary":"groq"}',
    });
    expect(primary.generate).toHaveBeenCalledTimes(1);
    expect(secondary.generate).toHaveBeenCalledTimes(1);
    expect(groq.generate).toHaveBeenCalledTimes(1);
  });

  it('skips keys in cooldown on later requests, then retries them once the cooldown ends', async () => {
    const primary = provider('gemini-primary', async () => {
      throw quotaError();
    });
    const secondary = provider(
      'gemini-secondary',
      async () => '{"summary":"two"}',
    );
    const router = new AIFailoverRouter([primary, secondary], {
      now,
      cooldowns,
    });

    await router.generate('first');
    expect(router.cooldownUntil('gemini-primary')).toBe(
      clock + AI_COOLDOWN_MS.quota,
    );

    clock += 60_000;
    await expect(router.generate('second')).resolves.toMatchObject({
      providerId: 'gemini-secondary',
    });
    expect(primary.generate).toHaveBeenCalledTimes(1); // not called again while cooling down

    clock += AI_COOLDOWN_MS.quota;
    primary.generate.mockResolvedValueOnce('{"summary":"back"}');
    await expect(router.generate('third')).resolves.toMatchObject({
      providerId: 'gemini-primary',
    });
    expect(router.cooldownUntil('gemini-primary')).toBe(0);
  });

  it('times out a hung key quickly and fails over', async () => {
    const hung = provider(
      'gemini-primary',
      () => new Promise<string>(() => undefined),
      20,
    );
    const groq = provider('groq', async () => '{"summary":"fast"}');
    const router = new AIFailoverRouter([hung, groq], { now, cooldowns });

    const started = Date.now();
    await expect(router.generate('p')).resolves.toMatchObject({
      providerId: 'groq',
    });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(router.cooldownUntil('gemini-primary')).toBe(
      clock + AI_COOLDOWN_MS.timeout,
    );
    expect(hung.generate.mock.calls[0][1].aborted).toBe(true);
  });

  it('throws AllAIProvidersFailedError when all 3 keys fail, so callers use the data fallback', async () => {
    const router = new AIFailoverRouter(
      [
        provider('gemini-primary', async () => {
          throw quotaError();
        }),
        provider('gemini-secondary', async () => {
          throw authError();
        }),
        provider('groq', async () => ''),
      ],
      { now, cooldowns },
    );

    const failure = await router.generate('p').catch((e) => e);
    expect(failure).toBeInstanceOf(AllAIProvidersFailedError);
    expect(failure.failures).toEqual([
      'gemini-primary: quota',
      'gemini-secondary: auth',
      'groq: transient',
    ]);
  });

  it('fails instantly without calling anything when every key is cooling down', async () => {
    const primary = provider('gemini-primary', async () => 'x');
    cooldowns.set('gemini-primary', clock + 10_000);
    const router = new AIFailoverRouter([primary], { now, cooldowns });

    await expect(router.generate('p')).rejects.toBeInstanceOf(
      AllAIProvidersFailedError,
    );
    expect(primary.generate).not.toHaveBeenCalled();
  });

  it('does not cool down a key for a bad request', async () => {
    const primary = provider('gemini-primary', async () => {
      throw Object.assign(new Error('bad'), { status: 400 });
    });
    const groq = provider('groq', async () => '{}');
    const router = new AIFailoverRouter([primary, groq], { now, cooldowns });

    await router.generate('p');
    expect(router.cooldownUntil('gemini-primary')).toBe(0);
  });

  it.each([
    [{ status: 429, message: 'Too many requests' }, 'quota'],
    [{ message: 'RESOURCE_EXHAUSTED' }, 'quota'],
    [{ status: 402, message: 'Insufficient credits' }, 'quota'],
    [{ status: 401, message: 'Unauthorized' }, 'auth'],
    [{ status: 403, message: 'PERMISSION_DENIED' }, 'auth'],
    [
      {
        status: 400,
        message: 'API key not valid. Please pass a valid API key.',
      },
      'auth',
    ],
    [{ message: 'DEADLINE_EXCEEDED' }, 'timeout'],
    [{ message: 'AI request timed out after 8000ms' }, 'timeout'],
    [{ status: 503, message: 'Service unavailable' }, 'transient'],
    [{ status: 400, message: 'Invalid JSON payload' }, 'bad_request'],
    [{ status: 404, message: 'model_not_found' }, 'auth'],
  ])('classifies %p as %s', (err, kind) => {
    expect(classifyAIError(err)).toBe(kind);
  });

  it('builds the chain in order Gemini primary -> Gemini secondary -> Groq from configured keys', () => {
    expect(
      buildProviderChain({
        geminiPrimaryKey: 'a',
        geminiSecondaryKey: 'b',
        groqKey: 'c',
      }).map((p) => p.id),
    ).toEqual(['gemini-primary', 'gemini-secondary', 'groq']);
    expect(buildProviderChain({ groqKey: 'c' }).map((p) => p.id)).toEqual([
      'groq',
    ]);
    expect(buildProviderChain({})).toEqual([]);
  });

  it('reports Groq HTTP errors with their status so quota is detected', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      text: async () => 'rate_limit_exceeded',
    });
    const groq = createGroqProvider(
      'key',
      'llama',
      1000,
      fetchImpl as unknown as typeof fetch,
    );

    const err = await groq
      .generate('p', new AbortController().signal)
      .catch((e) => e);
    expect(classifyAIError(err)).toBe('quota');
  });
});

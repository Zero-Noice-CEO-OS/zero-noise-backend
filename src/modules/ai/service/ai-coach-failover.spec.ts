import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../prisma/prisma.service';
import { AIResponseParser } from '../../../shared/parsers/ai-response.parser';
import { AIContextService } from '../../../shared/services/ai-context.service';
import { AIFallbackService } from '../../../shared/services/ai-fallback.service';
import { CoachDigest } from '../../../shared/services/ai-digest';
import { GoalsService } from '../../goals/service/goals.service';
import { AllAIProvidersFailedError } from './ai-failover';
import { AIService } from './ai.service';
import { GeminiService } from './gemini.service';

const stats = (minutes: number, noisePct: number) => ({
  minutes,
  count: 3,
  byCategory: { Build: minutes - 30, Waste: 30 },
  highValuePct: 60,
  noisePct,
  avgValueScore: 4,
});

const digest: CoachDigest = {
  date: '2026-12-07',
  today: {
    checkIn: {
      date: '2026-12-07',
      ceoScore: 72,
      energy: 8,
      topPriorities: ['Close the seed round'],
      mainSkill: null,
      risks: null,
      wins: null,
      misses: null,
      lessons: null,
      tomorrowPriorities: null,
    },
    ceoScore: 72,
    activities: {
      ...stats(150, 20),
      topActivities: ['Investor calls (Sell, 90m)'],
    },
    deepWork: { minutes: 0, sessions: 0, interruptions: 0 },
  },
  yesterday: {
    date: '2026-12-06',
    ceoScore: 65,
    energy: 6,
    topPriorities: [],
    mainSkill: null,
    risks: null,
    wins: 'Shipped pricing page',
    misses: 'Skipped deep work',
    lessons: 'Block mornings',
    tomorrowPriorities: 'Finish deck',
  },
  goals: [
    {
      title: 'Raise $1M',
      metric: 'USD',
      current: 200000,
      target: 1000000,
      progressPct: 20,
      expectedPct: 50,
      daysLeft: 40,
      pace: 'At Risk',
      nextAction: null,
    },
  ],
  last30Days: {
    loggedDays: 20,
    avgCeoScore: 68.5,
    avgEnergy: 7,
    ceoScoreChange: 4,
    activities: stats(3000, 25),
    deepWork: { minutes: 600, sessions: 8, interruptions: 3 },
  },
  skills: [],
};

describe('AI coach answers with 3-key failover', () => {
  const generate = jest.fn();
  const usageCount = jest.fn();
  const logUsage = jest.fn();
  const context = {
    getMorningContext: jest.fn().mockResolvedValue(digest),
    getCoachDigest: jest.fn().mockResolvedValue(digest),
  };
  let service: AIService;

  beforeEach(() => {
    jest.clearAllMocks();
    usageCount.mockResolvedValue(0);
    service = new AIService(
      {
        aIUsageLog: { count: usageCount, create: logUsage },
      } as unknown as PrismaService,
      context as unknown as AIContextService,
      { generate } as unknown as GeminiService,
      new AIFallbackService(),
      new AIResponseParser(),
      new ConfigService(),
      {} as GoalsService,
    );
  });

  it('returns the real AI answer with the provider that served it', async () => {
    generate.mockResolvedValue({
      text: '{"summary":"Real coaching"}',
      providerId: 'groq',
      model: 'llama',
      durationMs: 700,
    });

    const answer = await service.getMorningCoach('user-1');

    expect(answer).toMatchObject({
      summary: 'Real coaching',
      metadata: { fallbackUsed: false, provider: 'groq' },
    });
    expect(logUsage).toHaveBeenCalledWith({
      data: { userId: 'user-1', requestType: 'MORNING_COACH', success: true },
    });
  });

  it("answers from the user's own data when all 3 keys fail, without using up the daily allowance", async () => {
    generate.mockRejectedValue(
      new AllAIProvidersFailedError([
        'gemini-primary: quota',
        'gemini-secondary: quota',
        'groq: auth',
      ]),
    );

    const answer = await service.getMorningCoach('user-1');

    expect(answer.metadata.fallbackUsed).toBe(true);
    expect(answer.summary).toContain('Energy is 8/10');
    expect(answer.summary).toContain('30-day average CEO score is 68.5');
    expect(answer.summary).not.toMatch(/unavailable/i);
    expect(answer.weaknesses.join(' ')).toContain(
      '"Raise $1M" is at risk: 20% done vs 50% expected',
    );
    expect(answer.recommendations.join(' ')).toContain('Block mornings');
    expect(answer.priorityActions).toContain('Close the seed round');
    expect(logUsage).not.toHaveBeenCalled();
  });

  it('shares one AI call between two identical requests fired together', async () => {
    let resolve!: (v: unknown) => void;
    generate.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );

    const first = service.getDashboardInsight('user-1');
    const second = service.getDashboardInsight('user-1');
    await new Promise((r) => setImmediate(r));
    resolve({
      text: '{"summary":"Today is on track"}',
      providerId: 'gemini-primary',
      model: 'm',
      durationMs: 900,
    });

    await expect(Promise.all([first, second])).resolves.toEqual([
      expect.objectContaining({ summary: 'Today is on track' }),
      expect.objectContaining({ summary: 'Today is on track' }),
    ]);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('reuses the answer while the data is unchanged instead of spending another prompt', async () => {
    generate.mockResolvedValue({
      text: '{"summary":"Cached"}',
      providerId: 'gemini-primary',
      model: 'm',
      durationMs: 900,
    });

    await service.getDashboardInsight('user-1');
    await service.getDashboardInsight('user-1');

    expect(generate).toHaveBeenCalledTimes(1);
    expect(logUsage).toHaveBeenCalledTimes(1);
  });

  it('gives the insight card a data answer instead of an error once the daily limit is reached', async () => {
    usageCount.mockResolvedValue(20);

    const answer = await service.getDashboardInsight('user-1');

    expect(answer.metadata.fallbackUsed).toBe(true);
    expect(answer.summary).toContain('Energy is 8/10');
    expect(generate).not.toHaveBeenCalled();
  });
});

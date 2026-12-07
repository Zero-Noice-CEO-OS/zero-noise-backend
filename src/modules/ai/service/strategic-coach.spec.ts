import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../prisma/prisma.service';
import { AIResponseParser } from '../../../shared/parsers/ai-response.parser';
import { AIContextService } from '../../../shared/services/ai-context.service';
import { AIFallbackService } from '../../../shared/services/ai-fallback.service';
import { AIService } from './ai.service';
import { GeminiService } from './gemini.service';
import { GoalsService } from '../../goals/service/goals.service';

describe('Strategic Mode eligibility', () => {
  const countDays = jest.fn();
  const countUsage = jest.fn().mockResolvedValue(0);
  const logUsage = jest.fn();
  const getStrategicContext = jest.fn().mockResolvedValue({});
  const generate = jest.fn().mockResolvedValue({
    text: '{"summary":"A strategic pattern."}', providerId: 'gemini-primary', model: 'gemini-2.5-flash', durationMs: 900,
  });
  const service = new AIService(
    {
      dailyLog: { count: countDays },
      aIUsageLog: { count: countUsage, create: logUsage },
    } as unknown as PrismaService,
    { getStrategicContext } as unknown as AIContextService,
    { generate } as unknown as GeminiService,
    {} as AIFallbackService,
    new AIResponseParser(),
    new ConfigService(),
    {} as GoalsService,
  );

  beforeEach(() => jest.clearAllMocks());

  it.each([
    [0, false, 30],
    [29, false, 1],
    [30, true, 0],
    [38, true, 0],
  ])('reports progress at %i logged days', async (loggedDays, eligible, remainingDays) => {
    countDays.mockResolvedValue(loggedDays);

    await expect(service.getStrategicStatus('user-1')).resolves.toEqual({
      loggedDays, requiredDays: 30, eligible, remainingDays,
    });
    expect(countDays).toHaveBeenCalledWith({
      where: { userId: 'user-1', date: { lte: expect.any(Date) } },
    });
    expect(countUsage).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  });

  it('returns current progress without charging AI usage when locked', async () => {
    countDays.mockResolvedValue(29);

    await expect(service.getStrategicCoach('user-1')).resolves.toMatchObject({
      locked: true,
      status: { loggedDays: 29, requiredDays: 30, remainingDays: 1 },
    });
    expect(countUsage).not.toHaveBeenCalled();
    expect(getStrategicContext).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  });

  it('runs strategic analysis at the threshold', async () => {
    countDays.mockResolvedValue(30);

    await expect(service.getStrategicCoach('user-1')).resolves.toMatchObject({
      summary: 'A strategic pattern.',
    });
    expect(getStrategicContext).toHaveBeenCalledWith('user-1', 30);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(logUsage).toHaveBeenCalledTimes(1);
  });
});

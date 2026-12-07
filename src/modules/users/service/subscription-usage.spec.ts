import { GoalStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { AIService } from '../../ai/service/ai.service';
import { DAILY_AI_PROMPT_LIMIT } from '../../ai/service/ai-usage';
import { SubscriptionService } from './subscription.service';

describe('Subscription usage counts', () => {
  const prisma = {
    subscription: { findUnique: jest.fn().mockResolvedValue(null) },
    invoice: { findMany: jest.fn().mockResolvedValue([]) },
    aIUsageLog: { count: jest.fn().mockResolvedValue(7) },
    goal: { count: jest.fn().mockResolvedValue(3) },
    deepWorkSession: { count: jest.fn().mockResolvedValue(4) },
  };
  const subscriptions = new SubscriptionService(prisma as unknown as PrismaService, {} as never);
  const ai = new AIService(
    prisma as unknown as PrismaService,
    {} as never, {} as never, {} as never, {} as never, {} as never, {} as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('shows the same AI prompts used and daily limit as the AI Coach', async () => {
    const coach = await ai.getUsage('user-1');
    const { usage } = await subscriptions.getSubscriptionDetails('user-1');

    expect(coach).toEqual({ count: 7, limit: DAILY_AI_PROMPT_LIMIT });
    expect({ count: usage.aiRequests, limit: usage.aiRequestLimit }).toEqual(coach);

    const [coachQuery, subscriptionQuery] = prisma.aIUsageLog.count.mock.calls.map(([q]) => q);
    expect(subscriptionQuery.where.userId).toBe('user-1');
    expect(subscriptionQuery.where.createdAt.gte.getTime())
      .toBe(coachQuery.where.createdAt.gte.getTime());
  });

  it("counts only the user's active goals", async () => {
    const { usage } = await subscriptions.getSubscriptionDetails('user-1');

    expect(usage.activeGoals).toBe(3);
    expect(prisma.goal.count).toHaveBeenCalledWith({
      where: { userId: 'user-1', status: GoalStatus.Active },
    });
  });
});

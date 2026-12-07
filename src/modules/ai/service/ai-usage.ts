import { PrismaService } from '../../../prisma/prisma.service';

/** Daily AI Coach prompt allowance enforced for every request. */
export const DAILY_AI_PROMPT_LIMIT = 20;

/**
 * Prompts used today (successful AI answers only, so failed or fallback calls never use up
 * the allowance) and the daily limit. The AI Coach (/ai/usage, rate limiting)
 * and the Subscription page both read this, so they always show the same numbers.
 */
export async function getDailyAiUsage(
  prisma: Pick<PrismaService, 'aIUsageLog'>,
  userId: string,
  now: Date = new Date(),
): Promise<{ count: number; limit: number }> {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const count = await prisma.aIUsageLog.count({
    where: { userId, success: true, createdAt: { gte: startOfToday } },
  });
  return { count, limit: DAILY_AI_PROMPT_LIMIT };
}

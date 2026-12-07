import { BadRequestException } from '@nestjs/common';
import { ReviewType } from '@prisma/client';
import { DateUtil } from '../../../common/utils/date.util';
import { PrismaService } from '../../../prisma/prisma.service';
import { ReviewsService } from './reviews.service';
import { AIFallbackService } from '../../../shared/services/ai-fallback.service';
import { AIResponseParser } from '../../../shared/parsers/ai-response.parser';

describe('Daily review date and energy', () => {
  const morningCheckIn = { id: 'log-1', energy: 8, ceoScore: 64 };
  const prisma = {
    review: {
      count: jest.fn().mockResolvedValue(0),
      deleteMany: jest.fn(),
      create: jest.fn(({ data }) => Promise.resolve({ id: 'review-1', ...data })),
    },
    dailyLog: {
      findUnique: jest.fn().mockResolvedValue(morningCheckIn),
      upsert: jest.fn().mockResolvedValue(morningCheckIn),
      findMany: jest.fn().mockResolvedValue([]),
    },
    activity: { findMany: jest.fn().mockResolvedValue([]) },
    deepWorkSession: { findMany: jest.fn().mockResolvedValue([]) },
    goal: { findMany: jest.fn().mockResolvedValue([]) },
    skill: { findMany: jest.fn().mockResolvedValue([]) },
    skillEntry: { count: jest.fn().mockResolvedValue(0) },
  };
  const contextService = {
    getDailyContext: jest.fn().mockResolvedValue({
      dailyLog: morningCheckIn, activities: [], deepWorkSessions: [], skillEntries: [],
    }),
  };
  const gemini = {
    generate: jest.fn().mockResolvedValue({ text: '{"summary":"ok"}', providerId: 'gemini-primary', model: 'm', durationMs: 1 }),
  };
  const service = new ReviewsService(
    prisma as unknown as PrismaService,
    contextService as never,
    gemini as never,
    new AIFallbackService(),
    new AIResponseParser(),
  );

  beforeEach(() => jest.clearAllMocks());

  it('keeps the picked calendar day whatever the server timezone', () => {
    expect(DateUtil.toUtcCalendarDate('2026-12-07')?.toISOString()).toBe('2026-12-07T00:00:00.000Z');
    const local = DateUtil.toLocalCalendarDate('2026-12-07');
    expect([local?.getFullYear(), local?.getMonth(), local?.getDate()]).toEqual([2026, 11, 7]);
    expect(DateUtil.toUtcCalendarDate('2026-02-30')).toBeNull();
    expect(DateUtil.toUtcCalendarDate('not-a-date')).toBeNull();
  });

  it('saves a daily review under the exact date submitted', async () => {
    const review = await service.generate('user-1', { type: ReviewType.Daily, date: '2026-12-07' });

    const saved = prisma.review.create.mock.calls[0][0].data.date as Date;
    expect(saved.toISOString().slice(0, 10)).toBe('2026-12-07');
    expect(review.date.toISOString().slice(0, 10)).toBe('2026-12-07');
    expect(prisma.review.count).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ date: { gte: saved, lte: saved } }),
    }));
  });

  it("uses the morning check-in energy when the reflection doesn't change it", async () => {
    const review = await service.generate('user-1', { type: ReviewType.Daily, date: '2026-12-07' });

    expect(prisma.dailyLog.upsert.mock.calls[0][0].update.energy).toBeUndefined();
    expect(review.recommendations.stats.energy).toBe(8);
  });

  it('rejects an invalid date', async () => {
    await expect(service.generate('user-1', { type: ReviewType.Daily, date: '2026-13-01' }))
      .rejects.toBeInstanceOf(BadRequestException);
  });
});

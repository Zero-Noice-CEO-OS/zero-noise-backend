import { BadRequestException } from '@nestjs/common';
import { DeepWorkStatus, Prisma } from '@prisma/client';
import type { PrismaService } from '../../../prisma/prisma.service';
import type { CeoScoreCalculator } from '../../../shared/calculators/ceo-score/ceo-score.calculator';
import type { DeepWorkScoreService } from './deep-work-score.service';
import { DeepWorkService } from './deep-work.service';

describe('Deep Work session counters', () => {
  const session = {
    id: 'session-1',
    userId: 'user-1',
    status: DeepWorkStatus.ACTIVE,
    interruptions: 2,
    pauseCount: 1,
    pausedDurationMinutes: 0,
    lastPausedAt: null,
  };

  function setup() {
    const findUnique = jest.fn().mockResolvedValue(session);
    const update = jest.fn();
    const prisma = { deepWorkSession: { findUnique, update } } as unknown as PrismaService;
    const service = new DeepWorkService(prisma, { calculateScore: jest.fn().mockReturnValue(10) } as unknown as DeepWorkScoreService, { recalculateDailyScore: jest.fn() } as unknown as CeoScoreCalculator);
    return { service, findUnique, update };
  }

  it('adds a pause while leaving previously logged interruptions unchanged', async () => {
    const { service, update } = setup();
    update.mockResolvedValue({ ...session, status: DeepWorkStatus.PAUSED, pauseCount: 2 });

    await expect(service.pause(session.userId, session.id, {})).resolves.toMatchObject({
      status: DeepWorkStatus.PAUSED,
      pauseCount: 2,
      interruptions: 2,
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: session.id, status: DeepWorkStatus.ACTIVE },
      data: { status: DeepWorkStatus.PAUSED, lastPausedAt: expect.any(Date), pauseCount: { increment: 1 } },
      include: { goal: true },
    });
  });

  it.each([DeepWorkStatus.ACTIVE, DeepWorkStatus.PAUSED])('increments only interruptions while %s', async (status) => {
    const { service, findUnique, update } = setup();
    findUnique.mockResolvedValue({ ...session, status });
    update.mockResolvedValue({ ...session, status, interruptions: 3 });

    await expect(service.logInterruption(session.userId, session.id)).resolves.toMatchObject({
      status, interruptions: 3, pauseCount: 1,
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: session.id, status: { in: [DeepWorkStatus.ACTIVE, DeepWorkStatus.PAUSED] } },
      data: { interruptions: { increment: 1 } },
      include: { goal: true },
    });
  });

  it('records one minute of focus after subtracting exact pause time before rounding', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-07T00:00:00Z'));
    try {
      const { service, findUnique, update } = setup();
      findUnique.mockResolvedValue({
        ...session, status: DeepWorkStatus.PAUSED,
        startTime: new Date(Date.now() - 122_000),
        lastPausedAt: new Date(Date.now() - 31_000),
        pausedDurationMs: 31_000,
        pausedDurationMinutes: 1,
      });
      update.mockImplementation(async ({ data }) => ({ ...session, ...data }));
      await expect(service.complete(session.userId, session.id, { output: 'Focused work' })).resolves.toMatchObject({
        actualDurationMinutes: 1,
        status: DeepWorkStatus.COMPLETED,
      });
      expect(update).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ pausedDurationMs: 62_000, pausedDurationMinutes: 1 }),
      }));
    } finally {
      jest.useRealTimers();
    }
  });

  it('returns a client error when the session finished before the interruption was saved', async () => {
    const { service, update } = setup();
    update.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('Session no longer open', {
      code: 'P2025',
      clientVersion: 'test',
    }));

    await expect(service.logInterruption(session.userId, session.id)).rejects.toBeInstanceOf(BadRequestException);
  });
});

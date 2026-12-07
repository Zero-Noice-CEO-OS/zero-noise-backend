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
    const service = new DeepWorkService(prisma, {} as DeepWorkScoreService, {} as CeoScoreCalculator);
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

  it('returns a client error when the session finished before the interruption was saved', async () => {
    const { service, update } = setup();
    update.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('Session no longer open', {
      code: 'P2025',
      clientVersion: 'test',
    }));

    await expect(service.logInterruption(session.userId, session.id)).rejects.toBeInstanceOf(BadRequestException);
  });
});

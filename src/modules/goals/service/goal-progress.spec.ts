import { BadRequestException } from '@nestjs/common';
import { GoalLevel, GoalStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { GoalProgressCalculator } from '../../../shared/calculators/goal-progress/goal-progress.calculator';
import { GoalsService } from './goals.service';

describe('Goal progress', () => {
  const sample = {
    id: 'goal-1',
    userId: 'owner',
    title: 'Reduce average response time',
    level: GoalLevel.Annual,
    baseline: 10,
    target: 0,
    currentValue: 8,
    progress: 20,
    status: GoalStatus.Active,
    createdAt: new Date(),
    deadline: new Date(Date.now() + 86400000),
  };
  const prisma = { goal: { findUnique: jest.fn(), update: jest.fn() } };
  const dependencies = [
    prisma as unknown as PrismaService,
    new GoalProgressCalculator(),
    {},
    { recalculateDailyScore: jest.fn().mockResolvedValue(0) },
  ] as ConstructorParameters<typeof GoalsService>;
  const service = new GoalsService(...dependencies);

  beforeEach(() => jest.clearAllMocks());

  it('records the value, completion, and history together for a decreasing target', async () => {
    prisma.goal.findUnique.mockResolvedValue(sample);
    prisma.goal.update.mockResolvedValue({
      ...sample, currentValue: 0, progress: 100, status: GoalStatus.Completed,
    });

    await expect(service.updateProgress('owner', sample.id, { currentValue: 0 }))
      .resolves.toMatchObject({ currentValue: 0, progress: 100, status: 'Completed' });
    expect(prisma.goal.update).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: sample.id, currentValue: 8 }),
      data: {
        currentValue: 0, progress: 100, status: GoalStatus.Completed,
        progressUpdates: { create: { previousValue: 8, currentValue: 0, change: -8, source: 'Manual' } },
      },
    }));
  });

  it('reopens a completed goal when a correction puts it below target', async () => {
    prisma.goal.findUnique.mockResolvedValue({
      ...sample, currentValue: 0, progress: 100, status: GoalStatus.Completed,
    });
    prisma.goal.update.mockResolvedValue({ ...sample, currentValue: 5, progress: 50 });

    const updated = await service.updateProgress('owner', sample.id, { currentValue: 5 });
    expect(updated.progress).toBe(50);
    expect(updated.status).not.toBe('Completed');
    expect(prisma.goal.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: GoalStatus.Active }),
    }));
  });

  it('does not modify archived goals', async () => {
    prisma.goal.findUnique.mockResolvedValue({ ...sample, status: GoalStatus.Archived });
    await expect(service.updateProgress('owner', sample.id, { currentValue: 4 }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.goal.update).not.toHaveBeenCalled();
  });

  it('returns an empty timeline when there are no logs and uses the goal formula for saved logs', async () => {
    const goal = { ...sample, activities: [], deepWorkSessions: [] };
    prisma.goal.findUnique.mockResolvedValueOnce({ ...goal, progressUpdates: [] });
    await expect(service.findOne('owner', sample.id)).resolves.toMatchObject({ timeline: [] });

    prisma.goal.findUnique.mockResolvedValueOnce({
      ...goal,
      progressUpdates: [{
        id: 'manual-1', date: new Date(), previousValue: 8, currentValue: 5, change: -3, source: 'Manual',
      }],
    });
    await expect(service.findOne('owner', sample.id)).resolves.toMatchObject({
      timeline: [{ id: 'manual-1', value: 5, progress: 50, source: 'Manual' }],
    });
  });
});

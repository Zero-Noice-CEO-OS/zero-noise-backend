import type { PrismaService } from '../../../prisma/prisma.service';
import type { AIService } from '../../ai/service/ai.service';
import type { NotificationDispatcherService } from '../../notifications/service/notification-dispatcher.service';
import type { ReviewsService } from '../../reviews/service/reviews.service';
import { JobsService } from './jobs.service';

describe('scheduled reminder delivery', () => {
  it.each([
    ['02:30', 'MorningReminder', 'morning'],
    ['04:00', 'DeepWorkReminder', 'deep-work'],
    ['15:30', 'EveningReminder', 'evening'],
  ])('dispatches the due reminder at %s UTC for a user in Asia/Kolkata', async (time, template, kind) => {
    const dispatch = jest.fn().mockResolvedValue(true);
    const prisma = {
      user: { findMany: jest.fn().mockResolvedValue([
        { id: 'enabled', timezone: 'Asia/Kolkata', userPreference: { dayStart: '09:25', reminderEnabled: true } },
        { id: 'disabled', timezone: 'Asia/Kolkata', userPreference: { dayStart: '09:25', reminderEnabled: false } },
      ]) },
    };
    const jobs = new JobsService(
      prisma as unknown as PrismaService,
      { dispatch } as unknown as NotificationDispatcherService,
      {} as ReviewsService,
      {} as AIService,
    );

    await jobs.runScheduledReminders(undefined, new Date(`2026-12-07T${time}:00Z`));

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith('enabled', template, expect.any(Object), `enabled:${kind}:2026-12-07`);
  });
});

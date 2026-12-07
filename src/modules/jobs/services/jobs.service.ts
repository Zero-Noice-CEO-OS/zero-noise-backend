import { Injectable, Logger, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { NotificationDispatcherService } from '../../notifications/service/notification-dispatcher.service';
import { ReviewsService } from '../../reviews/service/reviews.service';
import { AIService } from '../../ai/service/ai.service';
import { ReviewType } from '@prisma/client';

type ReminderKind = 'morning' | 'evening' | 'deep-work';

function localReminderTime(now: Date, timeZone: string) {
  const options: Intl.DateTimeFormatOptions = {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  };
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-CA', options);
  } catch {
    formatter = new Intl.DateTimeFormat('en-CA', { ...options, timeZone: 'UTC' });
  }
  const parts = Object.fromEntries(formatter.formatToParts(now).map(({ type, value }) => [type, value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    private prisma: PrismaService,
    private dispatcher: NotificationDispatcherService,
    private reviewsService: ReviewsService,
    private aiService: AIService,
  ) {}

  async runWithRetry(
    jobName: string,
    task: () => Promise<void>,
  ): Promise<void> {
    let attempt = 0;
    const maxRetries = 3;
    const startTime = Date.now();
    this.logger.log(`Job Started: ${jobName}`);

    while (attempt < maxRetries) {
      try {
        await task();
        const duration = Date.now() - startTime;
        this.logger.log(
          `Job Completed: ${jobName}. Duration: ${duration}ms. Attempts: ${attempt + 1}`,
        );
        return;
      } catch (err) {
        attempt++;
        const errMsg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `Job Failed: ${jobName} (Attempt ${attempt}/${maxRetries}). Retry log: ${errMsg}`,
        );
        if (attempt >= maxRetries) {
          this.logger.error(
            `Job Failed Permanently: ${jobName} after ${maxRetries} attempts.`,
          );
          throw err;
        }
        await new Promise((res) => setTimeout(res, 1000));
      }
    }
  }

  async runMorningReminder() {
    return this.runScheduledReminders(['morning']);
  }

  async runEveningReminder() {
    return this.runScheduledReminders(['evening']);
  }

  async runScheduledReminders(kinds: ReminderKind[] = ['morning', 'evening', 'deep-work'], now = new Date()) {
    await this.runWithRetry('ScheduledRemindersJob', async () => {
      const users = await this.prisma.user.findMany({
        select: { id: true, timezone: true, userPreference: { select: { dayStart: true, reminderEnabled: true } } },
      });

      for (const user of users) {
        if (user.userPreference?.reminderEnabled === false) continue;
        const local = localReminderTime(now, user.timezone || 'UTC');
        const dayStart = user.userPreference?.dayStart ?? '09:00';
        const [hour, minute] = dayStart.split(':').map(Number);
        const schedule = {
          morning: {
            at: 8 * 60, template: 'MorningReminder', data: {
              title: 'Morning Check-in Reminder 🧠',
              body: 'Complete your morning check-in and set your priorities for today.',
            },
          },
          evening: {
            at: 21 * 60, template: 'EveningReminder', data: {
              title: 'Evening Review Reminder',
              body: 'Take a moment to record your wins and reflect on your day.',
            },
          },
          'deep-work': {
            at: hour * 60 + minute, template: 'DeepWorkReminder', data: {
              body: 'Your workday has started. Set aside time for a focused work block.',
            },
          },
        };
        for (const kind of kinds) {
          const { at, template, data } = schedule[kind];
          const elapsed = (local.minutes - at + 1440) % 1440;
          if (elapsed < 15) {
            const scheduledDate = local.minutes < at
              ? localReminderTime(new Date(now.getTime() - elapsed * 60_000), user.timezone || 'UTC').date
              : local.date;
            await this.dispatcher.dispatch(user.id, template, data, `${user.id}:${kind}:${scheduledDate}`);
          }
        }
      }
    });
  }

  // 2. Daily Review Generation Job
  async runDailyReview() {
    await this.runWithRetry('DailyReviewJob', async () => {
      const now = new Date();
      const todayStr = now.toISOString().split('T')[0];
      const users = await this.prisma.user.findMany({
        select: { id: true, timezone: true },
      });

      for (const user of users) {
        const formatter = new Intl.DateTimeFormat('en-US', {
          timeZone: user.timezone || 'UTC',
          hour: 'numeric',
          hour12: false,
        });
        const localHour = parseInt(formatter.format(now), 10);

        if (localHour === 21) {
          try {
            await this.reviewsService.generate(user.id, {
              type: ReviewType.Daily,
              date: todayStr,
            });
          } catch (err) {
            if (err instanceof ConflictException) {
              this.logger.log(
                `Daily review already generated for user ${user.id}`,
              );
            } else {
              throw err;
            }
          }
        }
      }
    });
  }

  // 3. Weekly Review Generation Job
  async runWeeklyReview() {
    await this.runWithRetry('WeeklyReviewJob', async () => {
      const now = new Date();
      const todayStr = now.toISOString().split('T')[0];
      const users = await this.prisma.user.findMany({
        select: { id: true, timezone: true },
      });

      for (const user of users) {
        const formatter = new Intl.DateTimeFormat('en-US', {
          timeZone: user.timezone || 'UTC',
          hour: 'numeric',
          hour12: false,
          weekday: 'narrow',
        });
        const localHour = parseInt(formatter.format(now), 10);
        const localDay = now.getDay(); // 0 is Sunday

        if (localDay === 0 && localHour === 20) {
          try {
            await this.reviewsService.generate(user.id, {
              type: ReviewType.Weekly,
              date: todayStr,
            });
          } catch (err) {
            if (err instanceof ConflictException) {
              this.logger.log(
                `Weekly review already generated for user ${user.id}`,
              );
            } else {
              throw err;
            }
          }
        }
      }
    });
  }

  // 4. Monthly Review Generation Job
  async runMonthlyReview() {
    await this.runWithRetry('MonthlyReviewJob', async () => {
      const now = new Date();
      const todayStr = now.toISOString().split('T')[0];
      const users = await this.prisma.user.findMany({
        select: { id: true, timezone: true },
      });

      for (const user of users) {
        const formatter = new Intl.DateTimeFormat('en-US', {
          timeZone: user.timezone || 'UTC',
          hour: 'numeric',
          hour12: false,
        });
        const localHour = parseInt(formatter.format(now), 10);

        // Check if last day of the month
        const tomorrow = new Date(now);
        tomorrow.setDate(tomorrow.getDate() + 1);
        const isLastDay = tomorrow.getDate() === 1;

        if (isLastDay && localHour === 20) {
          try {
            await this.reviewsService.generate(user.id, {
              type: ReviewType.Monthly,
              date: todayStr,
            });
          } catch (err) {
            if (err instanceof ConflictException) {
              this.logger.log(
                `Monthly review already generated for user ${user.id}`,
              );
            } else {
              throw err;
            }
          }
        }
      }
    });
  }

  // 5. Goal Reminder Job / At Risk Check
  async runGoalRiskCheck() {
    await this.runWithRetry('GoalRiskCheckJob', async () => {
      const activeGoals = await this.prisma.goal.findMany({
        where: { status: 'Active' },
      });

      const now = new Date();
      const threeDaysFromNow = new Date(
        now.getTime() + 3 * 24 * 60 * 60 * 1000,
      );

      for (const goal of activeGoals) {
        if (goal.deadline <= threeDaysFromNow && goal.progress < 80) {
          const todayStart = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate(),
          );
          const alreadyNotified = await this.prisma.notification.count({
            where: {
              userId: goal.userId,
              title: 'Goal at Risk! ⚠️',
              message: { contains: goal.title },
              createdAt: { gte: todayStart },
            },
          });

          if (alreadyNotified === 0) {
            await this.dispatcher.dispatch(goal.userId, 'GoalAtRisk', {
              goalTitle: goal.title,
              reason: 'Deadline is approaching but goal progress is under 80%',
            });
          }
        }
      }
    });
  }

  async runDeepWorkReminder() {
    return this.runScheduledReminders(['deep-work']);
  }

  // 7. AI Insight Generation Job
  async runAIInsightGeneration() {
    await this.runWithRetry('AIInsightJob', async () => {
      const users = await this.prisma.user.findMany({ select: { id: true } });
      for (const user of users) {
        // Trigger background advisor strategy
        await this.aiService.getStrategicCoach(user.id);
      }
    });
  }

  // 8. Cleanup Job
  async runCleanup() {
    await this.runWithRetry('CleanupJob', async () => {
      // 1. Remove expired tokens
      const deletedTokens = await this.prisma.refreshToken.deleteMany({
        where: { expiresAt: { lt: new Date() } },
      });
      this.logger.log(
        `Cleanup deleted ${deletedTokens.count} expired refresh tokens.`,
      );

      // 2. Soft delete / archive notifications older than 30 days
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      const archivedNotifs = await this.prisma.notification.deleteMany({
        where: {
          createdAt: { lt: thirtyDaysAgo },
          status: 'READ',
        },
      });
      this.logger.log(
        `Cleanup removed ${archivedNotifs.count} read notifications older than 30 days.`,
      );
    });
  }
}

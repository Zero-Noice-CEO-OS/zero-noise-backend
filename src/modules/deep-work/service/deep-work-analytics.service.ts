import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { StreakService } from './streak.service';

@Injectable()
export class DeepWorkAnalyticsService {
  constructor(
    private prisma: PrismaService,
    private streakService: StreakService,
  ) {}

  async getAnalytics(userId: string) {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    );

    const startOf7DaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const startOf30DaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const todaySessions = await this.prisma.deepWorkSession.findMany({
      where: {
        userId,
        startTime: { gte: startOfToday },
        status: 'COMPLETED',
      },
    });

    const todayFocusMinutes = todaySessions.reduce(
      (sum, s) => sum + s.durationMinutes,
      0,
    );

    const allCompleted = await this.prisma.deepWorkSession.findMany({
      where: {
        userId,
        status: 'COMPLETED',
      },
    });

    const totalSessionsCount = allCompleted.length;
    const averageSessionDuration =
      totalSessionsCount > 0
        ? Math.round(
            (allCompleted.reduce((sum, s) => sum + s.durationMinutes, 0) /
              totalSessionsCount) *
              100,
          ) / 100
        : 0;

    const longestSession =
      totalSessionsCount > 0
        ? Math.max(...allCompleted.map((s) => s.durationMinutes))
        : 0;

    const interruptionAverage =
      totalSessionsCount > 0
        ? Math.round(
            (allCompleted.reduce((sum, s) => sum + s.interruptions, 0) /
              totalSessionsCount) *
              100,
          ) / 100
        : 0;

    const deepWorkScoreAverage =
      totalSessionsCount > 0
        ? Math.round(
            (allCompleted.reduce((sum, s) => sum + (s.deepWorkScore ?? 0), 0) /
              totalSessionsCount) *
              100,
          ) / 100
        : 0;

    const weeklySessions = await this.prisma.deepWorkSession.findMany({
      where: {
        userId,
        startTime: { gte: startOf7DaysAgo },
        status: 'COMPLETED',
      },
    });
    const weeklyFocusTime = weeklySessions.reduce(
      (sum, s) => sum + s.durationMinutes,
      0,
    );

    const monthlySessions = await this.prisma.deepWorkSession.findMany({
      where: {
        userId,
        startTime: { gte: startOf30DaysAgo },
        status: 'COMPLETED',
      },
    });
    const monthlyFocusTime = monthlySessions.reduce(
      (sum, s) => sum + s.durationMinutes,
      0,
    );

    const currentStreak =
      await this.streakService.calculateCurrentStreak(userId);

    return {
      todayFocusMinutes,
      todaySessions: todaySessions.length,
      averageSessionDuration,
      longestSession,
      currentStreak,
      weeklyFocusTime,
      monthlyFocusTime,
      interruptionAverage,
      deepWorkScoreAverage,
    };
  }
}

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

    const weeklyHistory: any[] = [];
    const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      const endOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
      const daySessions = allCompleted.filter((s) => {
        const sTime = new Date(s.startTime);
        return sTime >= startOfDay && sTime <= endOfDay;
      });
      const minutes = daySessions.reduce((sum, s) => sum + s.durationMinutes, 0);
      const dateString = `${startOfDay.getDate().toString().padStart(2, '0')} ${months[startOfDay.getMonth()]}`;
      weeklyHistory.push({
        day: daysOfWeek[startOfDay.getDay()],
        dateStr: dateString,
        minutes,
      });
    }

    return {
      todayTotalMinutes: todayFocusMinutes || 0,
      weeklyTotalMinutes: weeklyFocusTime || 0,
      averageSessionMinutes: averageSessionDuration || 0,
      streakDays: currentStreak || 0,
      weeklyHistory,
      // Keep original keys for safety:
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

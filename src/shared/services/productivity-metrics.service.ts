import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class ProductivityMetricsService {
  constructor(private prisma: PrismaService) {}

  async getDailyMetrics(userId: string, date: Date) {
    const startOfDay = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
    );
    const startOfNextDay = new Date(startOfDay);
    startOfNextDay.setDate(startOfNextDay.getDate() + 1);

    const [dailyLog, activities, deepWorkSessions] = await Promise.all([
      this.prisma.dailyLog.findFirst({
        // findFirst, not findUnique: Prisma batches concurrent findUnique calls and then
        // misses @db.Date rows keyed by local midnight when the server is not on UTC
        where: { userId, date: startOfDay },
      }),
      this.prisma.activity.findMany({
        where: {
          userId,
          startedAt: {
            gte: startOfDay,
            lt: startOfNextDay,
          },
        },
      }),
      this.prisma.deepWorkSession.findMany({
        where: {
          userId,
          startTime: {
            gte: startOfDay,
            lt: startOfNextDay,
          },
          status: 'COMPLETED',
        },
      }),
    ]);

    const activityMinutes = activities.reduce(
      (sum, a) => sum + a.durationMinutes,
      0,
    );
    const deepWorkMinutes = deepWorkSessions.reduce(
      (sum, s) => sum + s.durationMinutes,
      0,
    );

    return {
      date: startOfDay,
      dailyLog,
      activities: {
        count: activities.length,
        totalMinutes: activityMinutes,
      },
      deepWork: {
        count: deepWorkSessions.length,
        totalMinutes: deepWorkMinutes,
      },
    };
  }

  async getWeeklyMetrics(userId: string) {
    const now = new Date();
    const startOfWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [activities, deepWorkSessions, dailyLogs] = await Promise.all([
      this.prisma.activity.findMany({
        where: {
          userId,
          startedAt: { gte: startOfWeek },
        },
      }),
      this.prisma.deepWorkSession.findMany({
        where: {
          userId,
          startTime: { gte: startOfWeek },
          status: 'COMPLETED',
        },
      }),
      this.prisma.dailyLog.findMany({
        where: {
          userId,
          date: { gte: startOfWeek },
        },
      }),
    ]);

    const activityMinutes = activities.reduce(
      (sum, a) => sum + a.durationMinutes,
      0,
    );
    const deepWorkMinutes = deepWorkSessions.reduce(
      (sum, s) => sum + s.durationMinutes,
      0,
    );
    const averageCeoScore =
      dailyLogs.length > 0
        ? Math.round(
            (dailyLogs.reduce((sum, l) => sum + (l.ceoScore ?? 0), 0) /
              dailyLogs.length) *
              100,
          ) / 100
        : 0;

    return {
      activityMinutes,
      deepWorkMinutes,
      averageCeoScore,
      loggedDaysCount: dailyLogs.length,
    };
  }

  async getMonthlyMetrics(userId: string) {
    const now = new Date();
    const startOfMonth = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [activities, deepWorkSessions, dailyLogs] = await Promise.all([
      this.prisma.activity.findMany({
        where: {
          userId,
          startedAt: { gte: startOfMonth },
        },
      }),
      this.prisma.deepWorkSession.findMany({
        where: {
          userId,
          startTime: { gte: startOfMonth },
          status: 'COMPLETED',
        },
      }),
      this.prisma.dailyLog.findMany({
        where: {
          userId,
          date: { gte: startOfMonth },
        },
      }),
    ]);

    const activityMinutes = activities.reduce(
      (sum, a) => sum + a.durationMinutes,
      0,
    );
    const deepWorkMinutes = deepWorkSessions.reduce(
      (sum, s) => sum + s.durationMinutes,
      0,
    );
    const averageCeoScore =
      dailyLogs.length > 0
        ? Math.round(
            (dailyLogs.reduce((sum, l) => sum + (l.ceoScore ?? 0), 0) /
              dailyLogs.length) *
              100,
          ) / 100
        : 0;

    return {
      activityMinutes,
      deepWorkMinutes,
      averageCeoScore,
      loggedDaysCount: dailyLogs.length,
    };
  }

  async getDeepWorkMetrics(userId: string) {
    const completed = await this.prisma.deepWorkSession.findMany({
      where: {
        userId,
        status: 'COMPLETED',
      },
    });

    const totalMinutes = completed.reduce(
      (sum, s) => sum + s.durationMinutes,
      0,
    );
    const totalSessions = completed.length;
    const averageDuration =
      totalSessions > 0
        ? Math.round((totalMinutes / totalSessions) * 100) / 100
        : 0;

    return {
      totalSessions,
      totalMinutes,
      averageDuration,
    };
  }

  async getSkillMetrics(userId: string) {
    const activeSkills = await this.prisma.skill.findMany({
      where: { userId, archived: false },
      orderBy: { currentScore: 'desc' },
    });

    const activeSkillsCount = activeSkills.length;
    const currentCapability =
      activeSkillsCount > 0
        ? Math.round(
            (activeSkills.reduce((sum, s) => sum + s.currentScore, 0) /
              activeSkillsCount) *
              100,
          ) / 100
        : 0;

    const allEntries = await this.prisma.skillEntry.findMany({
      where: { userId },
      select: {
        speed: true,
        quality: true,
        consistency: true,
        depth: true,
        retention: true,
        application: true,
        confidence: true,
        date: true,
      },
      orderBy: { date: 'desc' },
    });

    const entriesCount = allEntries.length;
    let averageCapability = 0;
    if (entriesCount > 0) {
      const sum = allEntries.reduce((total, e) => {
        return (
          total +
          (e.speed +
            e.quality +
            e.consistency +
            e.depth +
            e.retention +
            e.application +
            e.confidence) /
            7
        );
      }, 0);
      averageCapability = Math.round((sum / entriesCount) * 100) / 100;
    }

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const recentEntriesCount = allEntries.filter(
      (e) => new Date(e.date) >= thirtyDaysAgo,
    ).length;

    const topSkills = activeSkills
      .slice(0, 3)
      .map((s) => ({ name: s.name, currentScore: s.currentScore }));
    const weakestSkills = [...activeSkills]
      .reverse()
      .slice(0, 3)
      .map((s) => ({ name: s.name, currentScore: s.currentScore }));

    let currentStreak = 0;
    const today = new Date();
    const checkDate = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
    );

    const hasEntryOnDate = (date: Date) => {
      const dStr = date.toISOString().split('T')[0];
      return allEntries.some(
        (e) => e.date.toISOString().split('T')[0] === dStr,
      );
    };

    const hasToday = hasEntryOnDate(checkDate);
    const pivotDate = new Date(checkDate);

    if (!hasToday) {
      pivotDate.setDate(pivotDate.getDate() - 1);
      const hasYesterday = hasEntryOnDate(pivotDate);
      if (!hasYesterday) {
        pivotDate.setDate(pivotDate.getDate() + 1);
      }
    }

    if (
      hasToday ||
      hasEntryOnDate(
        new Date(
          checkDate.getFullYear(),
          checkDate.getMonth(),
          checkDate.getDate() - 1,
        ),
      )
    ) {
      while (true) {
        if (hasEntryOnDate(pivotDate)) {
          currentStreak++;
          pivotDate.setDate(pivotDate.getDate() - 1);
        } else {
          break;
        }
      }
    }

    let trend: 'Improving' | 'Stable' | 'Declining' = 'Stable';
    if (entriesCount >= 2) {
      let lastGroup: typeof allEntries;
      let prevGroup: typeof allEntries;
      if (entriesCount >= 10) {
        lastGroup = allEntries.slice(0, 5);
        prevGroup = allEntries.slice(5, 10);
      } else {
        const half = Math.floor(entriesCount / 2);
        lastGroup = allEntries.slice(0, half);
        prevGroup = allEntries.slice(half);
      }
      const lastAvg =
        lastGroup.reduce(
          (sum, e) =>
            sum +
            (e.speed +
              e.quality +
              e.consistency +
              e.depth +
              e.retention +
              e.application +
              e.confidence) /
              7,
          0,
        ) / lastGroup.length;
      const prevAvg =
        prevGroup.reduce(
          (sum, e) =>
            sum +
            (e.speed +
              e.quality +
              e.consistency +
              e.depth +
              e.retention +
              e.application +
              e.confidence) /
              7,
          0,
        ) / prevGroup.length;

      const diff = lastAvg - prevAvg;
      if (diff > 0.05) {
        trend = 'Improving';
      } else if (diff < -0.05) {
        trend = 'Declining';
      }
    }

    return {
      currentCapability,
      averageCapability,
      practiceFrequency: recentEntriesCount,
      topSkills,
      weakestSkills,
      currentStreak,
      trend,
    };
  }
}

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ProductivityMetricsService } from './productivity-metrics.service';
import { ReviewContextService } from './review-context.service';
import { DeepWorkAnalyticsService } from '../../modules/deep-work/service/deep-work-analytics.service';
import { StreakService } from '../../modules/deep-work/service/streak.service';
import { SkillStreakService } from '../../modules/skills/service/skill-streak.service';
import { SkillsService } from '../../modules/skills/service/skills.service';

@Injectable()
export class DashboardContextService {
  constructor(
    private prisma: PrismaService,
    private metricsService: ProductivityMetricsService,
    private reviewContextService: ReviewContextService,
    private deepWorkAnalyticsService: DeepWorkAnalyticsService,
    private deepWorkStreakService: StreakService,
    private skillStreakService: SkillStreakService,
    private skillsService: SkillsService,
  ) {}

  async getDashboardSummary(userId: string) {
    const today = new Date();
    const startOfToday = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
    );
    const startOfNextDay = new Date(startOfToday);
    startOfNextDay.setDate(startOfNextDay.getDate() + 1);

    const [
      dailyLog,
      activities,
      deepWorkSessions,
      activeGoalsCount,
      skillMetrics,
      latestReview,
      dwStreak,
      compoundIndex,
    ] = await Promise.all([
      this.prisma.dailyLog.findFirst({
        // findFirst, not findUnique: Prisma batches concurrent findUnique calls and then
        // misses @db.Date rows keyed by local midnight when the server is not on UTC
        where: { userId, date: startOfToday },
      }),
      this.prisma.activity.findMany({
        where: {
          userId,
          startedAt: { gte: startOfToday, lt: startOfNextDay },
        },
      }),
      this.prisma.deepWorkSession.findMany({
        where: {
          userId,
          startTime: { gte: startOfToday, lt: startOfNextDay },
          status: 'COMPLETED',
        },
      }),
      this.prisma.goal.count({
        where: { userId, status: 'Active' },
      }),
      this.metricsService.getSkillMetrics(userId),
      this.prisma.review.findFirst({
        where: { userId },
        orderBy: { date: 'desc' },
      }),
      this.deepWorkStreakService.calculateCurrentStreak(userId),
      this.skillsService.getCompoundIndex(userId, undefined, today),
    ]);

    const hasCheckIn = !!dailyLog;
    const hasActivity = activities.length > 0 || deepWorkSessions.length > 0;
    const aiReady = hasCheckIn && hasActivity;

    return {
      currentCeoScore: dailyLog?.ceoScore ?? 0,
      // Logged Morning Check-in energy; null (not 0) when today has no check-in yet
      energy: dailyLog?.energy ?? null,
      topPriorities: dailyLog?.topPriorities ?? [],
      todayActivitiesCount: activities.length,
      todayDeepWorkSessionsCount: deepWorkSessions.length,
      currentGoalsCount: activeGoalsCount,
      currentCapability: skillMetrics.currentCapability,
      currentStreak: dwStreak,
      latestReview,
      aiReady,
      compoundIndex,
    };
  }

  async getTodayOverview(userId: string) {
    const today = new Date();
    const ctx = await this.reviewContextService.getDailyContext(userId, today);

    const totalActivityMinutes = ctx.activities.reduce(
      (sum, a) => sum + a.durationMinutes,
      0,
    );
    const totalDeepWorkMinutes = ctx.deepWorkSessions.reduce(
      (sum, s) => sum + s.durationMinutes,
      0,
    );

    return {
      morningCheckIn: ctx.dailyLog
        ? {
            energy: ctx.dailyLog.energy,
            topPriorities: ctx.dailyLog.topPriorities,
            mainSkill: ctx.dailyLog.mainSkill,
            risks: ctx.dailyLog.risks,
          }
        : null,
      activitiesSummary: {
        count: ctx.activities.length,
        totalMinutes: totalActivityMinutes,
      },
      deepWorkSummary: {
        count: ctx.deepWorkSessions.length,
        totalMinutes: totalDeepWorkMinutes,
      },
      skillPractice: ctx.skillEntries.map((e) => ({
        skillName: e.skill.name,
        notes: e.notes,
        score:
          (e.speed +
            e.quality +
            e.consistency +
            e.depth +
            e.retention +
            e.application +
            e.confidence) /
          7,
      })),
      ceoScore: ctx.dailyLog?.ceoScore ?? 0,
    };
  }

  async getWeeklyOverview(userId: string) {
    const today = new Date();
    const ctx = await this.reviewContextService.getWeeklyContext(userId, today);
    const loggedLogs = ctx.dailyLogs.filter((l) => l.ceoScore !== null);
    const avgCeoScore =
      loggedLogs.length > 0
        ? loggedLogs.reduce((sum, l) => sum + (l.ceoScore ?? 0), 0) /
          loggedLogs.length
        : 0;

    const totalActivityMinutes = ctx.activities.reduce(
      (sum, a) => sum + a.durationMinutes,
      0,
    );
    const totalDeepWorkMinutes = ctx.deepWorkSessions.reduce(
      (sum, s) => sum + s.durationMinutes,
      0,
    );

    const latestReview = await this.prisma.review.findFirst({
      where: { userId, type: 'Weekly' },
      orderBy: { date: 'desc' },
    });

    return {
      weeklyCeoScore: Math.round(avgCeoScore * 100) / 100,
      weeklyActivities: {
        count: ctx.activities.length,
        totalMinutes: totalActivityMinutes,
      },
      weeklyFocusTime: totalDeepWorkMinutes,
      weeklySkillPracticeCount: ctx.skillEntries.length,
      weeklyGoalProgress: ctx.goals.map((g) => ({
        title: g.title,
        progress: g.progress,
      })),
      weeklyReview: latestReview,
    };
  }

  async getDashboardAnalytics(userId: string) {
    const logs = await this.prisma.dailyLog.findMany({
      where: { userId },
      orderBy: { date: 'desc' },
      take: 7,
    });
    const ceoScoreTrend = logs.reverse().map((l) => ({
      date: l.date.toISOString().split('T')[0],
      score: l.ceoScore ?? 0,
    }));

    const skillMetrics = await this.metricsService.getSkillMetrics(userId);

    const activeGoals = await this.prisma.goal.findMany({
      where: { userId, status: 'Active' },
      select: { title: true, progress: true },
    });

    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const dwSessions = await this.prisma.deepWorkSession.findMany({
      where: {
        userId,
        startTime: { gte: sevenDaysAgo },
        status: 'COMPLETED',
      },
    });

    const dwDailyMinutes: Record<string, number> = {};
    for (let i = 0; i < 7; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      dwDailyMinutes[d.toISOString().split('T')[0]] = 0;
    }
    dwSessions.forEach((s) => {
      const dayStr = s.startTime.toISOString().split('T')[0];
      if (dwDailyMinutes[dayStr] !== undefined) {
        dwDailyMinutes[dayStr] += s.durationMinutes;
      }
    });
    const deepWorkTrend = Object.keys(dwDailyMinutes)
      .reverse()
      .map((date) => ({
        date,
        minutes: dwDailyMinutes[date],
      }));

    const activities = await this.prisma.activity.findMany({
      where: { userId },
    });
    const categoryTotals: Record<string, number> = {
      Build: 0,
      Sell: 0,
      Lead: 0,
      Learn: 0,
      Maintain: 0,
      Waste: 0,
    };
    activities.forEach((a) => {
      if (categoryTotals[a.category] !== undefined) {
        categoryTotals[a.category] += a.durationMinutes;
      }
    });

    const skills = await this.prisma.skill.findMany({
      where: { userId, archived: false },
      select: {
        name: true,
        currentScore: true,
        _count: { select: { skillEntries: true } },
      },
    });

    return {
      ceoScoreTrend,
      capabilityTrend: skillMetrics.trend,
      goalTrend: activeGoals,
      deepWorkTrend,
      activityDistribution: categoryTotals,
      skillDistribution: skills.map(({ name, currentScore, _count }) => ({
        name,
        currentScore,
        entryCount: _count.skillEntries,
      })),
    };
  }
}

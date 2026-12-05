import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ProductivityMetricsService } from './productivity-metrics.service';
import { ReviewContextService } from './review-context.service';
import { DeepWorkAnalyticsService } from '../../modules/deep-work/service/deep-work-analytics.service';
import { StreakService } from '../../modules/deep-work/service/streak.service';
import { SkillStreakService } from '../../modules/skills/service/skill-streak.service';
import { CompoundIndexCalculator } from '../calculators/capability/compound-index.calculator';

@Injectable()
export class DashboardContextService {
  constructor(
    private prisma: PrismaService,
    private metricsService: ProductivityMetricsService,
    private reviewContextService: ReviewContextService,
    private deepWorkAnalyticsService: DeepWorkAnalyticsService,
    private deepWorkStreakService: StreakService,
    private skillStreakService: SkillStreakService,
    private compoundIndexCalculator: CompoundIndexCalculator,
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
      activeSkills,
    ] = await Promise.all([
      this.prisma.dailyLog.findUnique({
        where: { userId_date: { userId, date: startOfToday } },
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
      this.prisma.skill.findMany({
        where: { userId, archived: false },
      }),
    ]);

    const hasCheckIn = !!dailyLog;
    const hasActivity = activities.length > 0 || deepWorkSessions.length > 0;
    const aiReady = hasCheckIn && hasActivity;

    // Compound Index for dashboard capability card.
    const mainSkillName = dailyLog?.mainSkill;
    const prioritySkills = activeSkills.filter(
      (s) => mainSkillName === undefined || mainSkillName === null || s.name === mainSkillName,
    );
    const prioritySkillIds = new Set(prioritySkills.map((s) => s.id));
    const priorityEntries = prioritySkillIds.size > 0
      ? await this.prisma.skillEntry.findMany({
          where: {
            userId,
            skillId: { in: Array.from(prioritySkillIds) },
          },
        })
      : [];
    const compoundIndex = this.compoundIndexCalculator.calculate({
      entries: priorityEntries,
      prioritySkills: prioritySkills.map((s) => ({
        id: s.id,
        name: s.name,
        baselineScore: s.baselineScore,
        currentScore: s.currentScore,
      })),
      today: startOfToday,
    });

    return {
      currentCeoScore: dailyLog?.ceoScore ?? 0,
      energy: dailyLog?.energy ?? 0,
      topPriorities: dailyLog?.topPriorities ?? [],
      todayActivitiesCount: activities.length,
      todayDeepWorkSessionsCount: deepWorkSessions.length,
      currentGoalsCount: activeGoalsCount,
      currentCapability: skillMetrics.currentCapability,
      currentStreak: dwStreak,
      latestReview,
      aiReady,
      compoundIndex: {
        value: compoundIndex.compoundIndex,
        percentageDelta: compoundIndex.percentageDelta,
        previous7DayAvg: compoundIndex.previous7DayAvg,
        current7DayAvg: compoundIndex.current7DayAvg,
        compoundingStatus: compoundIndex.compoundingStatus,
        dailyBreakdown: compoundIndex.dailyBreakdown,
      },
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
      select: { name: true, currentScore: true },
    });

    return {
      ceoScoreTrend,
      capabilityTrend: skillMetrics.trend,
      goalTrend: activeGoals,
      deepWorkTrend,
      activityDistribution: categoryTotals,
      skillDistribution: skills,
    };
  }
}

import { Injectable } from '@nestjs/common';
import { DashboardContextService } from './dashboard-context.service';
import { ReviewContextService } from './review-context.service';
import { ProductivityMetricsService } from './productivity-metrics.service';
import { PrismaService } from '../../prisma/prisma.service';
import { CompoundIndexCalculator } from '../calculators/capability/compound-index.calculator';

@Injectable()
export class AnalyticsContextService {
  constructor(
    private prisma: PrismaService,
    private dashboardContext: DashboardContextService,
    private reviewContext: ReviewContextService,
    private metricsService: ProductivityMetricsService,
    private compoundIndexCalculator: CompoundIndexCalculator,
  ) {}

  async getDailyAnalytics(userId: string) {
    const today = new Date();
    const [summary, todayCtx, unreadNotificationsCount] = await Promise.all([
      this.dashboardContext.getDashboardSummary(userId),
      this.reviewContext.getDailyContext(userId, today),
      this.prisma.notification.count({ where: { userId, status: 'UNREAD' } }),
    ]);

    return {
      ceoScore: summary.currentCeoScore,
      energy: summary.energy,
      activities: todayCtx.activities.map((a) => ({
        title: a.title,
        duration: a.durationMinutes,
      })),
      deepWork: todayCtx.deepWorkSessions.map((s) => ({
        title: s.output ?? 'Deep Work Focus Block',
        duration: s.durationMinutes,
      })),
      goals: summary.currentGoalsCount,
      skills: summary.currentCapability,
      review: summary.latestReview,
      notifications: unreadNotificationsCount,
    };
  }

  async getWeeklyAnalytics(userId: string) {
    const today = new Date();
    const [weeklyCtx, summary] = await Promise.all([
      this.reviewContext.getWeeklyContext(userId, today),
      this.dashboardContext.getDashboardSummary(userId),
    ]);

    const completedGoalsCount = weeklyCtx.goals.filter(
      (g) => g.status === 'Completed',
    ).length;

    const distribution: Record<string, number> = {};
    weeklyCtx.activities.forEach((a) => {
      distribution[a.category] =
        (distribution[a.category] || 0) + a.durationMinutes;
    });

    return {
      ceoScoreTrend: weeklyCtx.dailyLogs.map((l) => ({
        date: l.date.toISOString().split('T')[0],
        score: l.ceoScore ?? 0,
      })),
      goalCompletion: {
        total: weeklyCtx.goals.length,
        completed: completedGoalsCount,
      },
      deepWorkTrend: weeklyCtx.deepWorkSessions.map((s) => ({
        date: s.startTime.toISOString().split('T')[0],
        minutes: s.durationMinutes,
      })),
      skillGrowth: summary.currentCapability,
      activityDistribution: distribution,
      reviewSummary: summary.latestReview,
    };
  }

  async getMonthlyAnalytics(userId: string) {
    const today = new Date();
    const [monthlyCtx, summary] = await Promise.all([
      this.reviewContext.getMonthlyContext(userId, today),
      this.dashboardContext.getDashboardSummary(userId),
    ]);

    const completedGoalsCount = monthlyCtx.goals.filter(
      (g) => g.status === 'Completed',
    ).length;

    const distribution: Record<string, number> = {};
    monthlyCtx.activities.forEach((a) => {
      distribution[a.category] =
        (distribution[a.category] || 0) + a.durationMinutes;
    });

    return {
      monthlyTrends: monthlyCtx.dailyLogs.map((l) => ({
        date: l.date.toISOString().split('T')[0],
        score: l.ceoScore ?? 0,
      })),
      capabilityGrowth: summary.currentCapability,
      goalCompletion: {
        total: monthlyCtx.goals.length,
        completed: completedGoalsCount,
      },
      focusTime: monthlyCtx.deepWorkSessions.reduce(
        (sum, s) => sum + s.durationMinutes,
        0,
      ),
      activityBreakdown: distribution,
      reviewInsights: summary.latestReview,
    };
  }

  async getGoalAnalytics(userId: string) {
    const goals = await this.prisma.goal.findMany({
      where: { userId },
    });

    const active = goals.filter((g) => g.status === 'Active').length;
    const completed = goals.filter((g) => g.status === 'Completed').length;
    const archived = goals.filter((g) => g.status === 'Archived').length;

    const avgProgress =
      goals.length > 0
        ? goals.reduce((sum, g) => sum + g.progress, 0) / goals.length
        : 0;

    return {
      active,
      completed,
      archived,
      averageProgress: Math.round(avgProgress * 100) / 100,
    };
  }

  async getSkillAnalytics(userId: string) {
    const metrics = await this.metricsService.getSkillMetrics(userId);

    // Compound Index for skill analytics endpoint.
    const today = new Date();
    const todayOnly = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
    );
    const dailyLog = await this.prisma.dailyLog.findUnique({
      where: { userId_date: { userId, date: todayOnly } },
      select: { mainSkill: true },
    });
    const mainSkillName = dailyLog?.mainSkill;

    const activeSkills = await this.prisma.skill.findMany({
      where: { userId, archived: false },
    });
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
      today: todayOnly,
    });

    return {
      ...metrics,
      compoundIndex: {
        value: compoundIndex.compoundIndex,
        percentageDelta: compoundIndex.percentageDelta,
        previous7DayAvg: compoundIndex.previous7DayAvg,
        current7DayAvg: compoundIndex.current7DayAvg,
        compoundingStatus: compoundIndex.compoundingStatus,
        prioritySkillsBreakdown: compoundIndex.prioritySkillsBreakdown,
        dailyBreakdown: compoundIndex.dailyBreakdown,
      },
    };
  }

  async getDeepWorkAnalytics(userId: string) {
    return this.metricsService.getDeepWorkMetrics(userId);
  }

  async getExecutiveSummary(userId: string) {
    const [summary, goals, dw, skillMetrics] = await Promise.all([
      this.dashboardContext.getDashboardSummary(userId),
      this.getGoalAnalytics(userId),
      this.getDeepWorkAnalytics(userId),
      this.getSkillAnalytics(userId),
    ]);

    const strengths: string[] = [];
    const weaknesses: string[] = [];

    if (summary.currentCeoScore >= 75) {
      strengths.push('Consistent execution aligned with morning checks.');
    } else {
      weaknesses.push('Pace score is falling behind target milestones.');
    }

    if (dw.totalSessions >= 5) {
      strengths.push('High concentration focus blocks logged.');
    } else {
      weaknesses.push('Deep work frequency is lower than Q3 benchmarks.');
    }

    return {
      overallPerformance:
        summary.currentCeoScore >= 75 ? 'Excellent' : 'Needs Optimization',
      topStrengths: strengths,
      topWeaknesses: weaknesses,
      ceoScoreAverage: summary.currentCeoScore,
      goalHealth: goals.averageProgress >= 50 ? 'Good' : 'Needs Attention',
      deepWorkHealth: dw.totalSessions >= 3 ? 'Good' : 'Needs Attention',
      capabilityHealth:
        skillMetrics.currentCapability >= 6 ? 'Good' : 'Needs Attention',
      aiReadiness: summary.aiReady,
    };
  }
}

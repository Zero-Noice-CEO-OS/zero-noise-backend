import { Injectable } from '@nestjs/common';
import { DashboardContextService } from './dashboard-context.service';
import { ReviewContextService } from './review-context.service';
import { ProductivityMetricsService } from './productivity-metrics.service';
import { PrismaService } from '../../prisma/prisma.service';
import { SkillsService } from '../../modules/skills/service/skills.service';

@Injectable()
export class AnalyticsContextService {
  constructor(
    private prisma: PrismaService,
    private dashboardContext: DashboardContextService,
    private reviewContext: ReviewContextService,
    private metricsService: ProductivityMetricsService,
    private skillsService: SkillsService,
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
    const [metrics, compoundIndex] = await Promise.all([
      this.metricsService.getSkillMetrics(userId),
      this.skillsService.getCompoundIndex(userId),
    ]);
    return { ...metrics, compoundIndex };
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

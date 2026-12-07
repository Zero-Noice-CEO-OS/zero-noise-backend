import { Injectable } from '@nestjs/common';
import { ReviewType } from '@prisma/client';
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

  private async getReportReview(userId: string, type?: ReviewType, start?: Date, end?: Date) {
    const review = await this.prisma.review.findFirst({
      where: { userId, type, date: { gte: start, lte: end } },
      orderBy: { date: 'desc' },
      select: { type: true, date: true, summary: true, recommendations: true },
    });
    if (!review || typeof review.recommendations !== 'string') return review;

    try {
      return { ...review, recommendations: JSON.parse(review.recommendations) as unknown };
    } catch {
      return review;
    }
  }

  async getDailyAnalytics(userId: string) {
    const today = new Date();
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const [summary, todayCtx, unreadNotificationsCount, reportReview] = await Promise.all([
      this.dashboardContext.getDashboardSummary(userId),
      this.reviewContext.getDailyContext(userId, today),
      this.prisma.notification.count({ where: { userId, status: 'UNREAD' } }),
      this.getReportReview(userId, ReviewType.Daily, date, date),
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
      reportDate: todayCtx.date,
      reportReview,
      notifications: unreadNotificationsCount,
    };
  }

  async getWeeklyAnalytics(userId: string) {
    const today = new Date();
    const [weeklyCtx, summary, goals] = await Promise.all([
      this.reviewContext.getWeeklyContext(userId, today),
      this.dashboardContext.getDashboardSummary(userId),
      this.getGoalAnalytics(userId),
    ]);

    const reportReview = await this.getReportReview(userId, ReviewType.Weekly, weeklyCtx.startDate, weeklyCtx.endDate);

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
        total: goals.active + goals.completed,
        completed: goals.completed,
      },
      deepWorkTrend: weeklyCtx.deepWorkSessions.map((s) => ({
        date: s.startTime.toISOString().split('T')[0],
        minutes: s.durationMinutes,
      })),
      skillGrowth: summary.currentCapability,
      activityDistribution: distribution,
      reviewSummary: summary.latestReview,
      reportPeriod: { from: weeklyCtx.startDate, to: weeklyCtx.endDate },
      reportReview,
    };
  }

  async getMonthlyAnalytics(userId: string) {
    const today = new Date();
    const [monthlyCtx, summary, goals] = await Promise.all([
      this.reviewContext.getMonthlyContext(userId, today),
      this.dashboardContext.getDashboardSummary(userId),
      this.getGoalAnalytics(userId),
    ]);

    const reportReview = await this.getReportReview(userId, ReviewType.Monthly, monthlyCtx.startDate, monthlyCtx.endDate);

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
        total: goals.active + goals.completed,
        completed: goals.completed,
      },
      focusTime: monthlyCtx.deepWorkSessions.reduce(
        (sum, s) => sum + s.durationMinutes,
        0,
      ),
      activityBreakdown: distribution,
      reviewInsights: summary.latestReview,
      reportPeriod: { from: monthlyCtx.startDate, to: monthlyCtx.endDate },
      reportReview,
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
    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
    const [summary, goals, dw, skillMetrics, scores, reportReview] = await Promise.all([
      this.dashboardContext.getDashboardSummary(userId),
      this.getGoalAnalytics(userId),
      this.getDeepWorkAnalytics(userId),
      this.getSkillAnalytics(userId),
      this.prisma.dailyLog.aggregate({
        where: { userId, date: { gte: start, lte: today } },
        _avg: { ceoScore: true },
      }),
      this.getReportReview(userId),
    ]);

    const strengths: string[] = [];
    const weaknesses: string[] = [];
    const recommendations: string[] = [];
    const ceoScoreAverage = scores._avg.ceoScore;

    if (ceoScoreAverage === null) {
      recommendations.push('Log daily performance to establish a CEO Score baseline.');
    } else if (ceoScoreAverage >= 75) {
      strengths.push('Consistent execution aligned with morning checks.');
    } else {
      weaknesses.push('Pace score is falling behind target milestones.');
      recommendations.push('Use the Morning Check-in to align your top priorities with active goals.');
    }

    if (dw.totalSessions >= 5) {
      strengths.push('High concentration focus blocks logged.');
    } else {
      weaknesses.push('Fewer than five deep work sessions are recorded.');
      recommendations.push('Schedule and log recurring deep work blocks.');
    }

    return {
      overallPerformance:
        ceoScoreAverage === null ? 'Insufficient scored days' : ceoScoreAverage >= 75 ? 'Excellent' : 'Needs Optimization',
      topStrengths: strengths,
      topWeaknesses: weaknesses,
      ceoScoreAverage: ceoScoreAverage === null ? null : Math.round(ceoScoreAverage * 100) / 100,
      goalHealth: goals.averageProgress >= 50 ? 'Good' : 'Needs Attention',
      deepWorkHealth: dw.totalSessions >= 3 ? 'Good' : 'Needs Attention',
      capabilityHealth:
        skillMetrics.currentCapability >= 6 ? 'Good' : 'Needs Attention',
      aiReadiness: summary.aiReady,
      ceoScorePeriod: { from: start, to: today },
      goalMetrics: goals,
      deepWorkMetrics: dw,
      capabilityScore: skillMetrics.currentCapability,
      recommendations,
      reportReview,
    };
  }
}

import { Injectable } from '@nestjs/common';
import { DashboardContextService } from './dashboard-context.service';
import { ReviewContextService } from './review-context.service';
import { ProductivityMetricsService } from './productivity-metrics.service';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AIContextService {
  constructor(
    private dashboardContext: DashboardContextService,
    private reviewContext: ReviewContextService,
    private metricsService: ProductivityMetricsService,
    private prisma: PrismaService,
  ) {}

  async getMorningContext(userId: string) {
    const today = new Date();
    const overview = await this.dashboardContext.getTodayOverview(userId);
    const summary = await this.dashboardContext.getDashboardSummary(userId);
    return {
      overview,
      summary,
      date: today.toISOString().split('T')[0],
    };
  }

  async getDailyReviewContext(userId: string) {
    const today = new Date();
    const context = await this.reviewContext.getDailyContext(userId, today);
    return context;
  }

  async getWeeklyReviewContext(userId: string) {
    const today = new Date();
    const context = await this.reviewContext.getWeeklyContext(userId, today);
    return context;
  }

  async getMonthlyReviewContext(userId: string) {
    const today = new Date();
    const context = await this.reviewContext.getMonthlyContext(userId, today);
    return context;
  }

  async getStrategicContext(userId: string, historyDays: number) {
    const [analytics, skillMetrics, dailyPerformance] = await Promise.all([
      this.dashboardContext.getDashboardAnalytics(userId),
      this.metricsService.getSkillMetrics(userId),
      this.prisma.dailyLog.findMany({
        where: { userId, date: { lte: new Date() } },
        orderBy: { date: 'desc' },
        take: historyDays,
        select: { date: true, ceoScore: true, energy: true },
      }),
    ]);
    return {
      analytics,
      skillMetrics,
      dailyPerformance: dailyPerformance.reverse(),
    };
  }

  async getChatContext(userId: string) {
    const today = new Date();
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const startOfNextDay = new Date(startOfToday);
    startOfNextDay.setDate(startOfNextDay.getDate() + 1);

    const sevenDaysAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [
      activitiesToday,
      deepWorkToday,
      goals,
      skills,
      dailyLogToday,
      recentReviews,
      weeklyActivities,
      weeklyDeepWork,
      monthlyActivities,
      monthlyDeepWork,
    ] = await Promise.all([
      this.prisma.activity.findMany({
        where: { userId, startedAt: { gte: startOfToday, lt: startOfNextDay } },
        include: { goal: true }
      }),
      this.prisma.deepWorkSession.findMany({
        where: { userId, startTime: { gte: startOfToday, lt: startOfNextDay }, status: 'COMPLETED' },
        include: { goal: true }
      }),
      this.prisma.goal.findMany({
        where: { userId, status: { in: ['Active', 'Completed'] } }
      }),
      this.prisma.skill.findMany({
        where: { userId, archived: false }
      }),
      this.prisma.dailyLog.findUnique({
        where: { userId_date: { userId, date: startOfToday } }
      }),
      this.prisma.review.findMany({
        where: { userId },
        orderBy: { date: 'desc' },
        take: 3
      }),
      this.prisma.activity.findMany({
        where: { userId, startedAt: { gte: sevenDaysAgo } }
      }),
      this.prisma.deepWorkSession.findMany({
        where: { userId, startTime: { gte: sevenDaysAgo }, status: 'COMPLETED' }
      }),
      this.prisma.activity.findMany({
        where: { userId, startedAt: { gte: thirtyDaysAgo } }
      }),
      this.prisma.deepWorkSession.findMany({
        where: { userId, startTime: { gte: thirtyDaysAgo }, status: 'COMPLETED' }
      }),
    ]);

    const goalStatusSummary = goals.map(g => {
      let calculatedStatus: string = g.status;
      if (g.status !== 'Archived') {
        if (g.progress >= 100) {
          calculatedStatus = 'Completed';
        } else if (new Date() > new Date(g.deadline)) {
          calculatedStatus = 'Overdue';
        } else {
          const totalDuration = new Date(g.deadline).getTime() - new Date(g.createdAt).getTime();
          const elapsed = new Date().getTime() - new Date(g.createdAt).getTime();
          const expected = totalDuration > 0 ? (Math.min(totalDuration, Math.max(0, elapsed)) / totalDuration) * 100 : 0;
          calculatedStatus = (expected - g.progress >= 15) ? 'At Risk' : 'On Track';
        }
      }
      return {
        title: g.title,
        progress: `${g.progress}%`,
        metric: g.metric,
        currentValue: g.currentValue,
        target: g.target,
        status: calculatedStatus,
        deadline: g.deadline,
      };
    });

    const weeklyMins = weeklyActivities.reduce((sum, a) => sum + a.durationMinutes, 0);
    const weeklyDWMins = weeklyDeepWork.reduce((sum, s) => sum + s.durationMinutes, 0);
    const monthlyMins = monthlyActivities.reduce((sum, a) => sum + a.durationMinutes, 0);
    const monthlyDWMins = monthlyDeepWork.reduce((sum, s) => sum + s.durationMinutes, 0);

    return {
      today: today.toISOString().split('T')[0],
      ceoScore: dailyLogToday?.ceoScore ?? 0,
      morningCheckIn: dailyLogToday ? {
        energy: dailyLogToday.energy,
        topPriorities: dailyLogToday.topPriorities,
        mainSkill: dailyLogToday.mainSkill,
        risks: dailyLogToday.risks,
        wins: dailyLogToday.wins,
        misses: dailyLogToday.misses,
      } : null,
      activities: activitiesToday.map(a => ({
        title: a.title,
        category: a.category,
        durationMinutes: a.durationMinutes,
        valueScore: a.valueScore,
        startedAt: a.startedAt,
        goal: a.goal?.title || 'None',
      })),
      deepWorkSessions: deepWorkToday.map(s => ({
        startTime: s.startTime,
        endTime: s.endTime,
        durationMinutes: s.durationMinutes,
        interruptions: s.interruptions,
        output: s.output,
        goal: s.goal?.title || 'None',
      })),
      goals: goalStatusSummary,
      skills: skills.map(s => ({ name: s.name, currentScore: s.currentScore })),
      recentReviews: recentReviews.map(r => ({
        type: r.type,
        date: r.date,
        summary: r.summary,
      })),
      weeklySummary: {
        totalActivityMinutes: weeklyMins,
        totalDeepWorkMinutes: weeklyDWMins,
        totalDeepWorkSessions: weeklyDeepWork.length,
      },
      monthlySummary: {
        totalActivityMinutes: monthlyMins,
        totalDeepWorkMinutes: monthlyDWMins,
        totalDeepWorkSessions: monthlyDeepWork.length,
      },
    };
  }
}

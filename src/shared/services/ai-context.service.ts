import { Injectable } from '@nestjs/common';
import { DashboardContextService } from './dashboard-context.service';
import { ReviewContextService } from './review-context.service';
import { ProductivityMetricsService } from './productivity-metrics.service';

@Injectable()
export class AIContextService {
  constructor(
    private dashboardContext: DashboardContextService,
    private reviewContext: ReviewContextService,
    private metricsService: ProductivityMetricsService,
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

  async getStrategicContext(userId: string) {
    const [analytics, skillMetrics] = await Promise.all([
      this.dashboardContext.getDashboardAnalytics(userId),
      this.metricsService.getSkillMetrics(userId),
    ]);
    return {
      analytics,
      skillMetrics,
    };
  }

  async getChatContext(userId: string) {
    const summary = await this.dashboardContext.getDashboardSummary(userId);
    return {
      summary,
    };
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { DashboardContextService } from '../../../shared/services/dashboard-context.service';

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(private readonly contextService: DashboardContextService) {}

  async getSummary(userId: string) {
    this.logger.log(`Dashboard Loaded for user: ${userId}`);
    return this.contextService.getDashboardSummary(userId);
  }

  async getTodayOverview(userId: string) {
    return this.contextService.getTodayOverview(userId);
  }

  async getWeeklyOverview(userId: string) {
    return this.contextService.getWeeklyOverview(userId);
  }

  async getAnalytics(userId: string) {
    this.logger.log(`Dashboard Analytics Loaded for user: ${userId}`);
    return this.contextService.getDashboardAnalytics(userId);
  }
}

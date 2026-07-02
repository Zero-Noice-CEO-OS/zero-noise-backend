import { Injectable, Logger } from '@nestjs/common';
import { AnalyticsContextService } from '../../../shared/services/analytics-context.service';
import { buildDailyReport } from '../../../shared/reports/daily-report.builder';
import { buildWeeklyReport } from '../../../shared/reports/weekly-report.builder';
import { buildMonthlyReport } from '../../../shared/reports/monthly-report.builder';
import { buildExecutiveReport } from '../../../shared/reports/executive-report.builder';

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(private readonly contextService: AnalyticsContextService) {}

  async getDailyAnalytics(userId: string) {
    this.logger.log(`Analytics Generated: Daily for user ${userId}`);
    return this.contextService.getDailyAnalytics(userId);
  }

  async getWeeklyAnalytics(userId: string) {
    this.logger.log(`Analytics Generated: Weekly for user ${userId}`);
    return this.contextService.getWeeklyAnalytics(userId);
  }

  async getMonthlyAnalytics(userId: string) {
    this.logger.log(`Analytics Generated: Monthly for user ${userId}`);
    return this.contextService.getMonthlyAnalytics(userId);
  }

  async getGoalAnalytics(userId: string) {
    return this.contextService.getGoalAnalytics(userId);
  }

  async getSkillAnalytics(userId: string) {
    return this.contextService.getSkillAnalytics(userId);
  }

  async getDeepWorkAnalytics(userId: string) {
    return this.contextService.getDeepWorkAnalytics(userId);
  }

  async getExecutiveSummary(userId: string) {
    this.logger.log(`Executive Summary Generated for user ${userId}`);
    return this.contextService.getExecutiveSummary(userId);
  }

  async getDailyReport(userId: string) {
    this.logger.log(`Report Generated: Daily for user ${userId}`);
    const context = await this.contextService.getDailyAnalytics(userId);
    return buildDailyReport(context);
  }

  async getWeeklyReport(userId: string) {
    this.logger.log(`Report Generated: Weekly for user ${userId}`);
    const context = await this.contextService.getWeeklyAnalytics(userId);
    return buildWeeklyReport(context);
  }

  async getMonthlyReport(userId: string) {
    this.logger.log(`Report Generated: Monthly for user ${userId}`);
    const context = await this.contextService.getMonthlyAnalytics(userId);
    return buildMonthlyReport(context);
  }

  async getExecutiveReport(userId: string) {
    this.logger.log(`Report Generated: Executive for user ${userId}`);
    const context = await this.contextService.getExecutiveSummary(userId);
    return buildExecutiveReport(context);
  }
}

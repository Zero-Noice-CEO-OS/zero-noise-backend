import { Controller, Get, Param, ParseEnumPipe, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { AnalyticsService } from '../service/analytics.service';
import { AnalyticsQueryDto } from '../dto/analytics-query.dto';
import { ExecutiveSummaryDto } from '../dto/executive-summary.dto';
import { ReportQueryDto } from '../dto/report-query.dto';
import { ReportExportQueryDto } from '../../../shared/reports/report-export.dto';
import { sendReport } from '../../../shared/reports/report-export';

enum ReportType {
  Daily = 'daily',
  Weekly = 'weekly',
  Monthly = 'monthly',
  Executive = 'executive',
}

@ApiTags('Analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('daily')
  @ApiOperation({
    summary: 'Get daily analytics (CEO score, activities duration)',
  })
  @ApiResponse({ status: 200, description: 'Daily analytics retrieved.' })
  async getDailyAnalytics(
    @CurrentUser('id') userId: string,
    @Query() query: AnalyticsQueryDto,
  ) {
    void query;
    return this.analyticsService.getDailyAnalytics(userId);
  }

  @Get('weekly')
  @ApiOperation({
    summary: 'Get weekly analytics (weekly trend, categories share)',
  })
  @ApiResponse({ status: 200, description: 'Weekly analytics retrieved.' })
  async getWeeklyAnalytics(
    @CurrentUser('id') userId: string,
    @Query() query: AnalyticsQueryDto,
  ) {
    void query;
    return this.analyticsService.getWeeklyAnalytics(userId);
  }

  @Get('monthly')
  @ApiOperation({ summary: 'Get monthly analytics' })
  @ApiResponse({ status: 200, description: 'Monthly analytics retrieved.' })
  async getMonthlyAnalytics(
    @CurrentUser('id') userId: string,
    @Query() query: AnalyticsQueryDto,
  ) {
    void query;
    return this.analyticsService.getMonthlyAnalytics(userId);
  }

  @Get('goals')
  @ApiOperation({ summary: 'Get goal completion and progress statistics' })
  @ApiResponse({ status: 200, description: 'Goal analytics retrieved.' })
  async getGoalAnalytics(@CurrentUser('id') userId: string) {
    return this.analyticsService.getGoalAnalytics(userId);
  }

  @Get('skills')
  @ApiOperation({ summary: 'Get skill practice metrics and streaks' })
  @ApiResponse({ status: 200, description: 'Skill analytics retrieved.' })
  async getSkillAnalytics(@CurrentUser('id') userId: string) {
    return this.analyticsService.getSkillAnalytics(userId);
  }

  @Get('deep-work')
  @ApiOperation({ summary: 'Get deep work sessions, minutes, and trends' })
  @ApiResponse({ status: 200, description: 'Deep Work analytics retrieved.' })
  async getDeepWorkAnalytics(@CurrentUser('id') userId: string) {
    return this.analyticsService.getDeepWorkAnalytics(userId);
  }

  @Get('executive-summary')
  @ApiOperation({ summary: 'Get high-level executive performance summary' })
  @ApiResponse({ status: 200, type: ExecutiveSummaryDto })
  async getExecutiveSummary(@CurrentUser('id') userId: string) {
    return this.analyticsService.getExecutiveSummary(userId);
  }

  @Get('reports/daily')
  @ApiOperation({ summary: 'Generate daily performance report' })
  @ApiResponse({
    status: 200,
    description: 'Daily report structure retrieved.',
  })
  async getDailyReport(
    @CurrentUser('id') userId: string,
    @Query() query: ReportQueryDto,
  ) {
    void query;
    return this.analyticsService.getDailyReport(userId);
  }

  @Get('reports/weekly')
  @ApiOperation({ summary: 'Generate weekly performance report' })
  @ApiResponse({
    status: 200,
    description: 'Weekly report structure retrieved.',
  })
  async getWeeklyReport(
    @CurrentUser('id') userId: string,
    @Query() query: ReportQueryDto,
  ) {
    void query;
    return this.analyticsService.getWeeklyReport(userId);
  }

  @Get('reports/monthly')
  @ApiOperation({ summary: 'Generate monthly performance report' })
  @ApiResponse({
    status: 200,
    description: 'Monthly report structure retrieved.',
  })
  async getMonthlyReport(
    @CurrentUser('id') userId: string,
    @Query() query: ReportQueryDto,
  ) {
    void query;
    return this.analyticsService.getMonthlyReport(userId);
  }

  @Get('reports/executive')
  @ApiOperation({ summary: 'Generate executive summary report' })
  @ApiResponse({
    status: 200,
    description: 'Executive report structure retrieved.',
  })
  async getExecutiveReport(
    @CurrentUser('id') userId: string,
    @Query() query: ReportQueryDto,
  ) {
    void query;
    return this.analyticsService.getExecutiveReport(userId);
  }

  @Get('reports/:type/export')
  @ApiOperation({ summary: 'Download a performance report as PDF, CSV, or JSON' })
  async exportPerformanceReport(
    @CurrentUser('id') userId: string,
    @Param('type', new ParseEnumPipe(ReportType)) type: ReportType,
    @Query() query: ReportExportQueryDto,
    @Res() response: Response,
  ) {
    const reports = {
      [ReportType.Daily]: () => this.analyticsService.getDailyReport(userId),
      [ReportType.Weekly]: () => this.analyticsService.getWeeklyReport(userId),
      [ReportType.Monthly]: () => this.analyticsService.getMonthlyReport(userId),
      [ReportType.Executive]: () => this.analyticsService.getExecutiveReport(userId),
    };
    const report = await reports[type]();
    await sendReport(response, report, report.reportType, `zero-noise-${type}-report`, query.format);
  }
}

import { Controller, Get, Query, UseGuards } from '@nestjs/common';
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
}

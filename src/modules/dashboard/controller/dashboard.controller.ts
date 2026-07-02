import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { DashboardService } from '../service/dashboard.service';
import { DashboardSummaryDto } from '../dto/dashboard-summary.dto';

@ApiTags('Dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  @ApiOperation({ summary: 'Get main CEO Dashboard summary metrics' })
  @ApiResponse({ status: 200, type: DashboardSummaryDto })
  async getSummary(@CurrentUser('id') userId: string) {
    return this.dashboardService.getSummary(userId);
  }

  @Get('today')
  @ApiOperation({
    summary: "Get detailed overview of today's logs, focus blocks, and goals",
  })
  @ApiResponse({ status: 200 })
  async getTodayOverview(@CurrentUser('id') userId: string) {
    return this.dashboardService.getTodayOverview(userId);
  }

  @Get('week')
  @ApiOperation({
    summary:
      "Get detailed overview of this week's activities and average CEO scores",
  })
  @ApiResponse({ status: 200 })
  async getWeeklyOverview(@CurrentUser('id') userId: string) {
    return this.dashboardService.getWeeklyOverview(userId);
  }

  @Get('analytics')
  @ApiOperation({
    summary:
      'Get metrics and trends over time (CEO Score, Capability, Goals, Deep Work)',
  })
  @ApiResponse({ status: 200 })
  async getAnalytics(@CurrentUser('id') userId: string) {
    return this.dashboardService.getAnalytics(userId);
  }
}

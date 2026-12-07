import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { DeepWorkService } from '../service/deep-work.service';
import { DeepWorkAnalyticsService } from '../service/deep-work-analytics.service';
import { StartDeepWorkSessionDto } from '../dto/start-deep-work-session.dto';
import { PauseDeepWorkSessionDto } from '../dto/pause-deep-work-session.dto';
import { CompleteDeepWorkSessionDto } from '../dto/complete-deep-work-session.dto';
import { UpdateDeepWorkSessionDto } from '../dto/update-deep-work-session.dto';
import { GetDeepWorkQueryDto } from '../dto/get-deep-work-query.dto';
import { DeepWorkSummaryQueryDto } from '../dto/deep-work-summary-query.dto';
import { DeepWorkWeeklyHistoryQueryDto } from '../dto/weekly-history-query.dto';

@ApiTags('Deep Work')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('deep-work')
export class DeepWorkController {
  constructor(
    private readonly deepWorkService: DeepWorkService,
    private readonly analyticsService: DeepWorkAnalyticsService,
  ) {}

  @Post('start')
  @ApiOperation({ summary: 'Start a new Deep Work session' })
  @ApiResponse({ status: 201, description: 'Session started.' })
  async start(
    @CurrentUser('id') userId: string,
    @Body() dto: StartDeepWorkSessionDto,
  ) {
    return this.deepWorkService.start(userId, dto);
  }

  @Get('weekly-history')
  @ApiOperation({ summary: 'Get weekly history aggregation for deep work' })
  @ApiResponse({ status: 200, description: 'Weekly history retrieved.' })
  async getWeeklyHistory(
    @CurrentUser('id') userId: string,
    @Query() query: DeepWorkWeeklyHistoryQueryDto,
  ) {
    return this.deepWorkService.getWeeklyHistory(userId, query);
  }

  @Get('summary')
  @ApiOperation({ summary: 'Get completed sessions summary metrics' })
  @ApiResponse({ status: 200, description: 'Summary data retrieved.' })
  async getSummary(
    @CurrentUser('id') userId: string,
    @Query() query: DeepWorkSummaryQueryDto,
  ) {
    return this.deepWorkService.getSummary(userId, query);
  }

  @Get('analytics')
  @ApiOperation({
    summary: 'Get focus metrics, averages, streaks, and focus times',
  })
  @ApiResponse({ status: 200, description: 'Analytics data retrieved.' })
  async getAnalytics(@CurrentUser('id') userId: string) {
    return this.analyticsService.getAnalytics(userId);
  }

  @Get()
  @ApiOperation({ summary: 'Get paginated deep work sessions' })
  @ApiResponse({ status: 200, description: 'Sessions list retrieved.' })
  async findAll(
    @CurrentUser('id') userId: string,
    @Query() query: GetDeepWorkQueryDto,
  ) {
    return this.deepWorkService.findAll(userId, query);
  }

  @Get('active')
  @ApiOperation({ summary: 'Get current active or paused session' })
  @ApiResponse({ status: 200, description: 'Active session returned.' })
  async getActive(@CurrentUser('id') userId: string) {
    return this.deepWorkService.getActive(userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get session details by ID' })
  @ApiResponse({ status: 200, description: 'Session details retrieved.' })
  async findOne(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.deepWorkService.findOne(userId, id);
  }

  @Post(':id/pause')
  @ApiOperation({ summary: 'Pause an active session' })
  @ApiResponse({ status: 200, description: 'Session paused.' })
  async pause(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: PauseDeepWorkSessionDto,
  ) {
    return this.deepWorkService.pause(userId, id, dto);
  }

  @Post(':id/resume')
  @ApiOperation({ summary: 'Resume a paused session' })
  @ApiResponse({ status: 200, description: 'Session resumed.' })
  async resume(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.deepWorkService.resume(userId, id);
  }

  @Post(':id/interruptions')
  @ApiOperation({ summary: 'Log an interruption on an active or paused session' })
  async logInterruption(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.deepWorkService.logInterruption(userId, id);
  }

  @Post(':id/complete')
  @ApiOperation({ summary: 'Complete an active or paused session' })
  @ApiResponse({ status: 200, description: 'Session completed.' })
  async complete(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: CompleteDeepWorkSessionDto,
  ) {
    return this.deepWorkService.complete(userId, id, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update notes or metadata' })
  @ApiResponse({ status: 200, description: 'Session updated.' })
  async update(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: UpdateDeepWorkSessionDto,
  ) {
    return this.deepWorkService.update(userId, id, dto);
  }
}

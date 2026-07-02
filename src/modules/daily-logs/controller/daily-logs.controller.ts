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
import { DailyLogsService } from '../service/daily-logs.service';
import { CreateMorningCheckInDto } from '../dto/create-morning-check-in.dto';
import { UpdateEveningReviewDto } from '../dto/update-evening-review.dto';
import { GetDailyLogsQueryDto } from '../dto/get-daily-logs-query.dto';

@ApiTags('Daily Logs')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('daily-logs')
export class DailyLogsController {
  constructor(private readonly dailyLogsService: DailyLogsService) {}

  @Post()
  @ApiOperation({ summary: 'Submit Morning Check-in / Upsert Daily Log' })
  @ApiResponse({
    status: 201,
    description: 'Morning check-in saved successfully.',
  })
  async createMorningCheckIn(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateMorningCheckInDto,
  ) {
    return this.dailyLogsService.upsertMorningCheckIn(userId, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'Get paginated daily logs with optional range filters',
  })
  @ApiResponse({
    status: 200,
    description: 'Daily logs retrieved successfully.',
  })
  async getDailyLogs(
    @CurrentUser('id') userId: string,
    @Query() query: GetDailyLogsQueryDto,
  ) {
    return this.dailyLogsService.getLogs(userId, query);
  }

  @Get(':date')
  @ApiOperation({
    summary: 'Get a single daily log by date (format: YYYY-MM-DD)',
  })
  @ApiResponse({
    status: 200,
    description: 'Daily log retrieved successfully.',
  })
  async getDailyLog(
    @CurrentUser('id') userId: string,
    @Param('date') dateStr: string,
  ) {
    return this.dailyLogsService.getSingleLog(userId, dateStr);
  }

  @Patch(':date')
  @ApiOperation({ summary: 'Submit Evening Review (format: YYYY-MM-DD)' })
  @ApiResponse({
    status: 200,
    description: 'Evening review saved successfully.',
  })
  async updateEveningReview(
    @CurrentUser('id') userId: string,
    @Param('date') dateStr: string,
    @Body() dto: UpdateEveningReviewDto,
  ) {
    return this.dailyLogsService.updateEveningReview(userId, dateStr, dto);
  }
}

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
import { ActivitiesService } from '../service/activities.service';
import { ActivityAutoCategorizationService } from '../service/activity-auto-categorization.service';
import { CreateActivityDto } from '../dto/create-activity.dto';
import { AutoCategorizeActivityDto } from '../dto/auto-categorize-activity.dto';
import { UpdateActivityDto } from '../dto/update-activity.dto';
import { GetActivitiesQueryDto } from '../dto/get-activities-query.dto';
import { ActivitySummaryQueryDto } from '../dto/activity-summary-query.dto';
import { WeeklyHistoryQueryDto } from '../dto/weekly-history-query.dto';

@ApiTags('Activities')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('activities')
export class ActivitiesController {
  constructor(
    private readonly activitiesService: ActivitiesService,
    private readonly autoCategorizationService: ActivityAutoCategorizationService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a new activity' })
  @ApiResponse({ status: 201, description: 'Activity created successfully.' })
  async create(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateActivityDto,
  ) {
    return this.activitiesService.create(userId, dto);
  }

  @Post('auto-categorize')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Auto-categorize an activity based on title and description',
  })
  @ApiResponse({
    status: 200,
    description: 'Activity auto-categorized successfully.',
  })
  autoCategorize(@Body() body: AutoCategorizeActivityDto) {
    return this.autoCategorizationService.autoCategorize({
      title: body.title,
      description: body.description ?? body.notes,
    });
  }

  @Get()
  @ApiOperation({ summary: 'Get paginated list of activities with filters' })
  @ApiResponse({
    status: 200,
    description: 'Activities retrieved successfully.',
  })
  async findAll(
    @CurrentUser('id') userId: string,
    @Query() query: GetActivitiesQueryDto,
  ) {
    return this.activitiesService.findAll(userId, query);
  }

  @Get('weekly-history')
  @ApiOperation({ summary: 'Get weekly history aggregation for activities' })
  @ApiResponse({
    status: 200,
    description: 'Weekly history retrieved successfully.',
  })
  async getWeeklyHistory(
    @CurrentUser('id') userId: string,
    @Query() query: WeeklyHistoryQueryDto,
  ) {
    return this.activitiesService.getWeeklyHistory(userId, query);
  }

  @Get('summary')
  @ApiOperation({
    summary: 'Get summary metrics and noise alerts for a date range',
  })
  @ApiResponse({
    status: 200,
    description: 'Summary data retrieved successfully.',
  })
  async getSummary(
    @CurrentUser('id') userId: string,
    @Query() query: ActivitySummaryQueryDto,
  ) {
    return this.activitiesService.getSummary(userId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single activity by ID' })
  @ApiResponse({
    status: 200,
    description: 'Activity details retrieved successfully.',
  })
  async findOne(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.activitiesService.findOne(userId, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an existing activity' })
  @ApiResponse({ status: 200, description: 'Activity updated successfully.' })
  async update(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: UpdateActivityDto,
  ) {
    return this.activitiesService.update(userId, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an activity by ID' })
  @ApiResponse({ status: 200, description: 'Activity deleted successfully.' })
  async delete(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.activitiesService.delete(userId, id);
  }
}

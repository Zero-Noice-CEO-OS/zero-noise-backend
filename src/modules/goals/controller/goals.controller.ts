import {
  Body,
  Controller,
  Delete,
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
import { GoalsService } from '../service/goals.service';
import { CreateGoalDto } from '../dto/create-goal.dto';
import { UpdateGoalDto } from '../dto/update-goal.dto';
import { GetGoalsQueryDto } from '../dto/get-goals-query.dto';
import { GoalProgressDto } from '../dto/goal-progress.dto';

@ApiTags('Goals')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('goals')
export class GoalsController {
  constructor(private readonly goalsService: GoalsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new goal' })
  @ApiResponse({ status: 201, description: 'Goal created successfully.' })
  async create(@CurrentUser('id') userId: string, @Body() dto: CreateGoalDto) {
    return this.goalsService.create(userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Get paginated list of goals with filters' })
  @ApiResponse({ status: 200, description: 'Goals retrieved successfully.' })
  async findAll(
    @CurrentUser('id') userId: string,
    @Query() query: GetGoalsQueryDto,
  ) {
    return this.goalsService.findAll(userId, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get a single goal by ID (includes linked activities)',
  })
  @ApiResponse({
    status: 200,
    description: 'Goal details retrieved successfully.',
  })
  async findOne(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.goalsService.findOne(userId, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update goal configurations' })
  @ApiResponse({ status: 200, description: 'Goal updated successfully.' })
  async update(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: UpdateGoalDto,
  ) {
    return this.goalsService.update(userId, id, dto);
  }

  @Patch(':id/progress')
  @ApiOperation({
    summary: 'Update currentValue and automatically recalculate progress',
  })
  @ApiResponse({
    status: 200,
    description: 'Goal progress updated successfully.',
  })
  async updateProgress(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: GoalProgressDto,
  ) {
    return this.goalsService.updateProgress(userId, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Archive a goal (does not permanently delete)' })
  @ApiResponse({ status: 200, description: 'Goal archived successfully.' })
  async archive(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.goalsService.archive(userId, id);
  }
}

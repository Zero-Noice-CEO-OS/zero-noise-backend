import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateGoalDto } from '../dto/create-goal.dto';
import { UpdateGoalDto } from '../dto/update-goal.dto';
import { GetGoalsQueryDto } from '../dto/get-goals-query.dto';
import { GoalProgressDto } from '../dto/goal-progress.dto';
import { GoalProgressCalculator } from '../../../shared/calculators/goal-progress/goal-progress.calculator';
import { GoalRiskService } from './goal-risk.service';
import { CeoScoreCalculator } from '../../../shared/calculators/ceo-score/ceo-score.calculator';
import {
  getPaginationOptions,
  createPaginatedResponse,
} from '../../../shared/pagination/pagination.util';
import { GoalStatus, GoalLevel, Prisma } from '@prisma/client';

@Injectable()
export class GoalsService {
  private readonly logger = new Logger(GoalsService.name);

  constructor(
    private prisma: PrismaService,
    private progressCalc: GoalProgressCalculator,
    private riskService: GoalRiskService,
    private ceoScoreCalculator: CeoScoreCalculator,
  ) {}

  private parseDate(dateStr: string): Date {
    const parsed = new Date(dateStr);
    if (isNaN(parsed.getTime())) {
      throw new BadRequestException('Invalid date format');
    }
    return parsed;
  }

  async logProgressUpdate(
    goalId: string,
    previousValue: number,
    currentValue: number,
    source: 'Activity' | 'Deep Work' | 'Manual',
    sourceId?: string,
  ) {
    const change = Math.round((currentValue - previousValue) * 100) / 100;
    await this.prisma.goalProgressUpdate.create({
      data: {
        goalId,
        previousValue,
        currentValue,
        change,
        source,
        sourceId: sourceId || null,
        date: new Date(),
      },
    });
  }

  calculateGoalPaceAndStatus(goal: any) {
    const now = new Date();
    const isCompleted = goal.progress >= 100 || goal.status === 'Completed';
    const isArchived = goal.status === 'Archived';
    
    const totalDuration = new Date(goal.deadline).getTime() - new Date(goal.createdAt).getTime();
    const elapsed = now.getTime() - new Date(goal.createdAt).getTime();
    const expectedProgress = totalDuration > 0 
      ? Math.min(100, Math.max(0, (elapsed / totalDuration) * 100))
      : 0;

    let daysBehind = 0;
    let daysAhead = 0;
    let paceOutput = 'On Schedule';
    let calculatedStatus = 'On Track';

    if (isArchived) {
      paceOutput = 'Archived';
      calculatedStatus = 'Archived';
    } else if (isCompleted) {
      paceOutput = 'Completed';
      calculatedStatus = 'Completed';
    } else if (now > new Date(goal.deadline)) {
      const overdueMs = now.getTime() - new Date(goal.deadline).getTime();
      const overdueDays = Math.max(1, Math.round(overdueMs / (1000 * 60 * 60 * 24)));
      paceOutput = `Overdue by ${overdueDays} days`;
      calculatedStatus = 'Overdue';
    } else {
      const progressRatio = goal.progress / 100;
      const expectedElapsed = progressRatio * totalDuration;
      const msDifference = elapsed - expectedElapsed;
      const daysDiff = msDifference / (1000 * 60 * 60 * 24);

      if (daysDiff > 0.5) {
        daysBehind = Math.round(daysDiff);
        if (daysBehind > 0) {
          paceOutput = `Behind by ${daysBehind} days`;
          if (expectedProgress - goal.progress >= 15) {
            calculatedStatus = 'Behind Schedule';
          } else {
            calculatedStatus = 'At Risk';
          }
        }
      } else if (daysDiff < -0.5) {
        daysAhead = Math.round(Math.abs(daysDiff));
        if (daysAhead > 0) {
          paceOutput = `Ahead by ${daysAhead} days`;
          calculatedStatus = 'On Track';
        }
      } else {
        paceOutput = 'On Schedule';
        calculatedStatus = 'On Track';
      }
    }

    // Edge check: If progress is 0, status is Draft/Active
    if (goal.progress === 0 && !isArchived && !isCompleted && calculatedStatus === 'On Track') {
      calculatedStatus = 'Active';
    }

    return {
      expectedProgress: Math.round(expectedProgress),
      actualProgress: Math.round(goal.progress),
      daysBehind,
      daysAhead,
      paceOutput,
      calculatedStatus,
    };
  }

  // Backwards compatibility status evaluation
  calculateGoalStatus(goal: any): string {
    const pace = this.calculateGoalPaceAndStatus(goal);
    return pace.calculatedStatus;
  }

  async create(userId: string, dto: CreateGoalDto) {
    if (dto.target === dto.baseline) {
      throw new BadRequestException('Target cannot be equal to baseline');
    }

    const deadline = this.parseDate(dto.deadline);
    if (deadline < new Date()) {
      throw new BadRequestException('Deadline cannot be in the past');
    }

    const goal = await this.prisma.goal.create({
      data: {
        userId,
        title: dto.title,
        level: dto.level as GoalLevel,
        metric: dto.metric,
        baseline: dto.baseline,
        target: dto.target,
        currentValue: dto.baseline,
        progress: 0,
        deadline,
        nextAction: dto.nextAction || null,
        status: GoalStatus.Active,
      },
    });

    this.logger.log(`Goal created: ${goal.id} for user ${userId}`);

    // Log the initial baseline progress update
    await this.logProgressUpdate(goal.id, dto.baseline, dto.baseline, 'Manual', 'Initial Baseline');

    // Recalculate CEO Score
    await this.ceoScoreCalculator.recalculateDailyScore(userId, new Date());

    const paceInfo = this.calculateGoalPaceAndStatus(goal);

    return {
      ...goal,
      status: paceInfo.calculatedStatus,
      riskStatus: paceInfo.calculatedStatus,
      pace: paceInfo.paceOutput,
      daysBehind: paceInfo.daysBehind,
    };
  }

  async update(userId: string, id: string, dto: UpdateGoalDto) {
    const goal = await this.prisma.goal.findUnique({
      where: { id },
    });

    if (!goal) {
      throw new NotFoundException(`Goal with ID ${id} not found`);
    }

    if (goal.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const baseline = dto.baseline !== undefined ? dto.baseline : goal.baseline;
    const target = dto.target !== undefined ? dto.target : goal.target;

    if (baseline === target) {
      throw new BadRequestException('Target cannot be equal to baseline');
    }

    const deadline = dto.deadline
      ? this.parseDate(dto.deadline)
      : goal.deadline;

    // Recalculate progress if numbers changed
    let progress = goal.progress;
    if (dto.baseline !== undefined || dto.target !== undefined) {
      progress = this.progressCalc.calculate(
        goal.currentValue,
        baseline,
        target,
      );
    }

    const updated = await this.prisma.goal.update({
      where: { id },
      data: {
        ...(dto.title && { title: dto.title }),
        ...(dto.level && { level: dto.level as GoalLevel }),
        ...(dto.metric && { metric: dto.metric }),
        ...(dto.baseline !== undefined && { baseline }),
        ...(dto.target !== undefined && { target }),
        ...(dto.deadline && { deadline }),
        ...(dto.nextAction !== undefined && {
          nextAction: dto.nextAction || null,
        }),
        progress,
        status: goal.status === GoalStatus.Archived
          ? GoalStatus.Archived
          : progress >= 100 ? GoalStatus.Completed : GoalStatus.Active,
      },
    });

    this.logger.log(`Goal updated: ${id} for user ${userId}`);

    // Recalculate CEO Score
    await this.ceoScoreCalculator.recalculateDailyScore(userId, new Date());

    const paceInfo = this.calculateGoalPaceAndStatus(updated);

    return {
      ...updated,
      status: paceInfo.calculatedStatus,
      riskStatus: paceInfo.calculatedStatus,
      pace: paceInfo.paceOutput,
      daysBehind: paceInfo.daysBehind,
    };
  }

  async updateProgress(userId: string, id: string, dto: GoalProgressDto) {
    const goal = await this.prisma.goal.findUnique({
      where: { id },
    });

    if (!goal) {
      throw new NotFoundException(`Goal with ID ${id} not found`);
    }

    if (goal.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }
    if (goal.status === GoalStatus.Archived) {
      throw new BadRequestException('Archived goals cannot receive progress updates.');
    }

    const roundedVal = Math.round(dto.currentValue * 100) / 100;
    const previousValue = goal.currentValue;

    const progress = this.progressCalc.calculate(
      roundedVal,
      goal.baseline,
      goal.target,
    );

    const status = progress >= 100 ? GoalStatus.Completed : GoalStatus.Active;

    const updated = await this.prisma.goal.update({
      where: {
        id,
        userId,
        currentValue: goal.currentValue,
        baseline: goal.baseline,
        target: goal.target,
        status: goal.status,
      },
      data: {
        currentValue: roundedVal,
        progress,
        status,
        progressUpdates: {
          create: {
            previousValue,
            currentValue: roundedVal,
            change: Math.round((roundedVal - previousValue) * 100) / 100,
            source: 'Manual',
          },
        },
      },
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new ConflictException('This goal changed. Refresh the goal and try again.');
      }
      throw error;
    });

    this.logger.log(`Goal progress updated for: ${id}. Progress: ${progress}%`);

    // Recalculate CEO Score
    await this.ceoScoreCalculator.recalculateDailyScore(userId, new Date()).catch(() => {
      this.logger.warn(`Could not refresh the CEO score after updating goal ${id}`);
    });

    const paceInfo = this.calculateGoalPaceAndStatus(updated);

    return {
      ...updated,
      status: paceInfo.calculatedStatus,
      riskStatus: paceInfo.calculatedStatus,
      pace: paceInfo.paceOutput,
      daysBehind: paceInfo.daysBehind,
    };
  }

  async archive(userId: string, id: string) {
    const goal = await this.prisma.goal.findUnique({
      where: { id },
    });

    if (!goal) {
      throw new NotFoundException(`Goal with ID ${id} not found`);
    }

    if (goal.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const archived = await this.prisma.goal.update({
      where: { id },
      data: {
        status: GoalStatus.Archived,
      },
    });

    this.logger.log(`Goal archived: ${id} for user ${userId}`);

    // Recalculate CEO Score
    await this.ceoScoreCalculator.recalculateDailyScore(userId, new Date());

    const paceInfo = this.calculateGoalPaceAndStatus(archived);

    return {
      ...archived,
      status: paceInfo.calculatedStatus,
      riskStatus: paceInfo.calculatedStatus,
      pace: paceInfo.paceOutput,
      daysBehind: paceInfo.daysBehind,
    };
  }

  async findOne(userId: string, id: string) {
    const goal = await this.prisma.goal.findUnique({
      where: { id },
      include: {
        activities: {
          orderBy: { startedAt: 'desc' },
        },
        deepWorkSessions: {
          where: { status: 'COMPLETED' },
          orderBy: { startTime: 'desc' },
        },
        progressUpdates: {
          orderBy: { date: 'asc' },
        },
      },
    });

    if (!goal) {
      throw new NotFoundException(`Goal with ID ${id} not found`);
    }

    if (goal.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const paceInfo = this.calculateGoalPaceAndStatus(goal);
    
    const roundedCurrentValue = Math.round(goal.currentValue * 100) / 100;
    const roundedProgress = Math.round(goal.progress);

    // Build timeline points from DB progress updates logs
    const timelinePoints = goal.progressUpdates.map(u => ({
      id: u.id,
      date: u.date.toISOString().split('T')[0],
      value: Math.round(u.currentValue * 100) / 100,
      progress: this.progressCalc.calculate(u.currentValue, goal.baseline, goal.target),
      source: u.sourceId === 'Initial Baseline' ? 'Initial Baseline' : u.source,
    }));

    // Build metric history logs list
    const metricHistory = goal.progressUpdates.map(u => ({
      date: u.date.toISOString().split('T')[0],
      previousValue: Math.round(u.previousValue * 100) / 100,
      currentValue: Math.round(u.currentValue * 100) / 100,
      change: Math.round(u.change * 100) / 100,
      source: u.source,
    })).reverse();

    // Map recent updates chronologically
    const recentUpdates = goal.progressUpdates.slice().reverse().slice(0, 10).map(u => {
      let title = `Value updated to ${u.currentValue}`;
      if (u.source === 'Deep Work') {
        title = `Deep Work session completed (+${u.change} hrs)`;
      } else if (u.source === 'Activity') {
        title = `Activity linked to Goal`;
      }
      return {
        date: u.date.toISOString().split('T')[0],
        time: u.date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        title,
        type: u.source,
      };
    });

    const timeRemaining = new Date(goal.deadline).getTime() - new Date().getTime();
    const daysRemaining = Math.max(0, Math.ceil(timeRemaining / (1000 * 60 * 60 * 24)));
    
    // Dynamic data-driven AI coaching insights
    let aiInsight = `You're on track to achieve "${goal.title}" by ${new Date(goal.deadline).toLocaleDateString()}. Maintain your current execution velocity.`;
    if (paceInfo.calculatedStatus === 'Behind Schedule' || paceInfo.calculatedStatus === 'At Risk') {
      aiInsight = `WARNING: "${goal.title}" is currently ${paceInfo.paceOutput}. Log at least 2.5 hours of Deep Work every week to reach your target by the deadline (${daysRemaining} days left).`;
    } else if (paceInfo.calculatedStatus === 'Overdue') {
      aiInsight = `Deadline has passed for "${goal.title}" (${paceInfo.paceOutput}). Review execution bottlenecks and reschedule or archive this goal.`;
    } else if (paceInfo.calculatedStatus === 'Completed') {
      aiInsight = `Congratulations! You achieved "${goal.title}" ahead of the target deadline. Archiving it will lock its statistics.`;
    }

    return {
      ...goal,
      currentValue: roundedCurrentValue,
      progress: roundedProgress,
      status: paceInfo.calculatedStatus,
      riskStatus: paceInfo.calculatedStatus,
      pace: paceInfo.paceOutput,
      daysBehind: paceInfo.daysBehind,
      timeline: timelinePoints,
      metricHistory,
      recentUpdates,
      aiInsight,
    };
  }

  async findAll(userId: string, query: GetGoalsQueryDto) {
    const { skip, take, page, limit } = getPaginationOptions(query);

    const where: { userId: string; status?: GoalStatus; level?: GoalLevel } = {
      userId,
    };
    if (query.status) {
      where.status = query.status as GoalStatus;
    }
    if (query.level) {
      where.level = query.level as GoalLevel;
    }

    const sortBy = query.sortBy || 'createdAt';
    const order = query.order || 'desc';

    const [data, total] = await Promise.all([
      this.prisma.goal.findMany({
        where,
        orderBy: { [sortBy]: order },
        skip,
        take,
      }),
      this.prisma.goal.count({ where }),
    ]);

    const mappedData = data.map((goal) => {
      const paceInfo = this.calculateGoalPaceAndStatus(goal);
      return {
        ...goal,
        currentValue: Math.round(goal.currentValue * 100) / 100,
        progress: Math.round(goal.progress),
        status: paceInfo.calculatedStatus,
        riskStatus: paceInfo.calculatedStatus,
        pace: paceInfo.paceOutput,
        daysBehind: paceInfo.daysBehind,
      };
    });

    return createPaginatedResponse(mappedData, total, page, limit);
  }
}

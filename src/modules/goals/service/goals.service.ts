import {
  BadRequestException,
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
import { GoalStatus, GoalLevel } from '@prisma/client';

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
        level: dto.level,
        metric: dto.metric,
        baseline: dto.baseline,
        target: dto.target,
        currentValue: dto.baseline, // defaults to baseline
        progress: 0,
        deadline,
        nextAction: dto.nextAction || null,
        status: GoalStatus.Active,
      },
    });

    this.logger.log(`Goal created: ${goal.id} for user ${userId}`);

    // Recalculate CEO Score
    await this.ceoScoreCalculator.recalculateDailyScore(userId, new Date());

    return {
      ...goal,
      riskStatus: 'On Track',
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
        ...(dto.level && { level: dto.level }),
        ...(dto.metric && { metric: dto.metric }),
        ...(dto.baseline !== undefined && { baseline }),
        ...(dto.target !== undefined && { target }),
        ...(dto.deadline && { deadline }),
        ...(dto.nextAction !== undefined && {
          nextAction: dto.nextAction || null,
        }),
        progress,
      },
    });

    this.logger.log(`Goal updated: ${id} for user ${userId}`);

    // Recalculate CEO Score
    await this.ceoScoreCalculator.recalculateDailyScore(userId, new Date());

    const riskStatus = this.riskService.evaluateRisk(
      updated.createdAt,
      updated.deadline,
      updated.progress,
    );

    return {
      ...updated,
      riskStatus,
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

    const roundedVal = Math.round(dto.currentValue * 100) / 100;

    const progress = this.progressCalc.calculate(
      roundedVal,
      goal.baseline,
      goal.target,
    );

    // If progress is 100%, we automatically mark the status as Completed
    const status = progress >= 100 ? GoalStatus.Completed : goal.status;

    const updated = await this.prisma.goal.update({
      where: { id },
      data: {
        currentValue: roundedVal,
        progress,
        status,
      },
    });

    this.logger.log(`Goal progress updated for: ${id}. Progress: ${progress}%`);

    // Recalculate CEO Score
    await this.ceoScoreCalculator.recalculateDailyScore(userId, new Date());

    const riskStatus = this.riskService.evaluateRisk(
      updated.createdAt,
      updated.deadline,
      updated.progress,
    );

    return {
      ...updated,
      status: this.calculateGoalStatus(updated),
      riskStatus,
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

    const riskStatus = this.riskService.evaluateRisk(
      archived.createdAt,
      archived.deadline,
      archived.progress,
    );

    return {
      ...archived,
      riskStatus,
    };
  }

  calculateGoalStatus(goal: any): string {
    if (goal.status === GoalStatus.Archived) {
      return 'Archived';
    }
    if (goal.progress >= 100 || goal.status === GoalStatus.Completed) {
      return 'Completed';
    }
    const now = new Date();
    if (now > new Date(goal.deadline)) {
      return 'Overdue';
    }
    const riskStatus = this.riskService.evaluateRisk(
      goal.createdAt,
      goal.deadline,
      goal.progress,
    );
    return riskStatus; // 'At Risk' | 'On Track' | 'Completed'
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
      },
    });

    if (!goal) {
      throw new NotFoundException(`Goal with ID ${id} not found`);
    }

    if (goal.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const calculatedStatus = this.calculateGoalStatus(goal);
    
    // Round currentValue and progress in returned goal
    const roundedCurrentValue = Math.round(goal.currentValue * 100) / 100;
    const roundedProgress = Math.round(goal.progress);

    // Build timeline/progress history
    const timelinePoints: Array<{ date: string; value: number; progress: number }> = [
      {
        date: goal.createdAt.toISOString().split('T')[0],
        value: goal.baseline,
        progress: 0,
      }
    ];

    // Collect linked items to trace history
    const timelineEvents: Array<{ date: Date; type: string; title: string; increment: number }> = [];

    goal.deepWorkSessions.forEach(s => {
      const inc = Math.round((s.durationMinutes / 60) * 100) / 100;
      timelineEvents.push({
        date: s.startTime,
        type: 'Deep Work',
        title: s.output || `Focus Session: ${s.durationMinutes} mins`,
        increment: inc,
      });
    });

    goal.activities.forEach(a => {
      if (a.startedAt) {
        timelineEvents.push({
          date: a.startedAt,
          type: 'Activity',
          title: a.title,
          increment: 0,
        });
      }
    });

    // Sort events chronologically
    timelineEvents.sort((a, b) => a.date.getTime() - b.date.getTime());

    let runningVal = goal.baseline;
    const range = goal.target - goal.baseline;

    timelineEvents.forEach(e => {
      if (e.increment > 0) {
        runningVal += e.increment;
        runningVal = Math.round(runningVal * 100) / 100;
        
        const rawProgress = range !== 0 ? ((runningVal - goal.baseline) / range) * 100 : 0;
        const prog = Math.min(100, Math.max(0, Math.round(rawProgress)));

        timelinePoints.push({
          date: e.date.toISOString().split('T')[0],
          value: runningVal,
          progress: prog,
        });
      }
    });

    // Ensure last point is today's current state
    const todayStr = new Date().toISOString().split('T')[0];
    if (timelinePoints.length > 0 && timelinePoints[timelinePoints.length - 1].date !== todayStr) {
      timelinePoints.push({
        date: todayStr,
        value: roundedCurrentValue,
        progress: roundedProgress,
      });
    }

    const timeRemaining = new Date(goal.deadline).getTime() - new Date().getTime();
    const daysRemaining = Math.max(0, Math.ceil(timeRemaining / (1000 * 60 * 60 * 24)));
    
    let aiInsight = `You're on track to hit your goal. Maintain your current pace and close the next enterprise deal to accelerate momentum.`;
    if (calculatedStatus === 'At Risk') {
      aiInsight = `WARNING: You are currently behind pace. You need to log at least 2.5 hours of Deep Work every week to reach your target by the deadline (${daysRemaining} days left).`;
    } else if (calculatedStatus === 'Overdue') {
      aiInsight = `Goal deadline has passed. Review your execution blockers and archive or reschedule this goal.`;
    } else if (calculatedStatus === 'Completed') {
      aiInsight = `Congratulations! You have fully achieved this goal. Archiving it will lock its statistics.`;
    }

    return {
      ...goal,
      currentValue: roundedCurrentValue,
      progress: roundedProgress,
      status: calculatedStatus,
      timeline: timelinePoints,
      recentUpdates: timelineEvents.reverse().slice(0, 10).map(e => ({
        date: e.date.toISOString().split('T')[0],
        type: e.type,
        title: e.title,
      })),
      aiInsight,
    };
  }

  async findAll(userId: string, query: GetGoalsQueryDto) {
    const { skip, take, page, limit } = getPaginationOptions(query);

    const where: { userId: string; status?: GoalStatus; level?: GoalLevel } = {
      userId,
    };
    if (query.status) {
      where.status = query.status;
    }
    if (query.level) {
      where.level = query.level;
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
      const riskStatus = this.riskService.evaluateRisk(
        goal.createdAt,
        goal.deadline,
        goal.progress,
      );
      const calculatedStatus = this.calculateGoalStatus(goal);
      return {
        ...goal,
        currentValue: Math.round(goal.currentValue * 100) / 100,
        progress: Math.round(goal.progress),
        status: calculatedStatus,
        riskStatus,
      };
    });

    return createPaginatedResponse(mappedData, total, page, limit);
  }
}

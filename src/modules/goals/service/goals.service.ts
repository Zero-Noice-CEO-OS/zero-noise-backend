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

    const progress = this.progressCalc.calculate(
      dto.currentValue,
      goal.baseline,
      goal.target,
    );

    // If progress is 100%, we automatically mark the status as Completed
    const status = progress >= 100 ? GoalStatus.Completed : goal.status;

    const updated = await this.prisma.goal.update({
      where: { id },
      data: {
        currentValue: dto.currentValue,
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

  async findOne(userId: string, id: string) {
    const goal = await this.prisma.goal.findUnique({
      where: { id },
      include: {
        activities: {
          orderBy: { startedAt: 'desc' },
        },
      },
    });

    if (!goal) {
      throw new NotFoundException(`Goal with ID ${id} not found`);
    }

    if (goal.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const riskStatus = this.riskService.evaluateRisk(
      goal.createdAt,
      goal.deadline,
      goal.progress,
    );

    return {
      ...goal,
      riskStatus,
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
      return {
        ...goal,
        riskStatus,
      };
    });

    return createPaginatedResponse(mappedData, total, page, limit);
  }
}

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateActivityDto } from '../dto/create-activity.dto';
import { UpdateActivityDto } from '../dto/update-activity.dto';
import { GetActivitiesQueryDto } from '../dto/get-activities-query.dto';
import { ActivitySummaryQueryDto } from '../dto/activity-summary-query.dto';
import { CeoScoreCalculator } from '../../../shared/calculators/ceo-score/ceo-score.calculator';
import {
  getPaginationOptions,
  createPaginatedResponse,
} from '../../../shared/pagination/pagination.util';
import { ActivityCategory } from '@prisma/client';

@Injectable()
export class ActivitiesService {
  private readonly logger = new Logger(ActivitiesService.name);

  constructor(
    private prisma: PrismaService,
    private ceoScoreCalculator: CeoScoreCalculator,
  ) {}

  private parseDateString(dateStr: string): Date {
    const parsed = new Date(dateStr);
    if (isNaN(parsed.getTime())) {
      throw new BadRequestException('Invalid date format');
    }
    return parsed;
  }

  private async validateGoal(userId: string, goalId?: string) {
    if (!goalId) return;
    const goal = await this.prisma.goal.findUnique({
      where: { id: goalId },
    });
    if (!goal) {
      throw new NotFoundException(`Goal with ID ${goalId} not found`);
    }
    if (goal.userId !== userId) {
      throw new ForbiddenException('Goal does not belong to the user');
    }
  }

  async create(userId: string, dto: CreateActivityDto) {
    const startedAt = this.parseDateString(dto.startedAt);
    const endedAt = this.parseDateString(dto.endedAt);

    if (endedAt <= startedAt) {
      throw new BadRequestException('End time must be after start time');
    }

    await this.validateGoal(userId, dto.goalId);

    const activity = await this.prisma.activity.create({
      data: {
        userId,
        title: dto.title,
        category: dto.category,
        durationMinutes: dto.durationMinutes,
        valueScore: dto.valueScore,
        goalId: dto.goalId || null,
        startedAt,
        endedAt,
      },
    });

    this.logger.log(`Activity created: ${activity.id} for user ${userId}`);

    // Trigger CEO Score Recalculation
    await this.ceoScoreCalculator.recalculateDailyScore(userId, startedAt);

    return activity;
  }

  async update(userId: string, id: string, dto: UpdateActivityDto) {
    const activity = await this.prisma.activity.findUnique({
      where: { id },
    });

    if (!activity) {
      throw new NotFoundException(`Activity with ID ${id} not found`);
    }

    if (activity.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const startedAt = dto.startedAt
      ? this.parseDateString(dto.startedAt)
      : activity.startedAt;
    const endedAt = dto.endedAt
      ? this.parseDateString(dto.endedAt)
      : activity.endedAt;

    if (startedAt && endedAt && endedAt <= startedAt) {
      throw new BadRequestException('End time must be after start time');
    }

    if (dto.goalId !== undefined) {
      await this.validateGoal(userId, dto.goalId || undefined);
    }

    const oldStartedAt = activity.startedAt;

    const updated = await this.prisma.activity.update({
      where: { id },
      data: {
        ...(dto.title && { title: dto.title }),
        ...(dto.category && { category: dto.category }),
        ...(dto.durationMinutes !== undefined && {
          durationMinutes: dto.durationMinutes,
        }),
        ...(dto.valueScore !== undefined && { valueScore: dto.valueScore }),
        ...(dto.goalId !== undefined && { goalId: dto.goalId || null }),
        ...(dto.startedAt && { startedAt }),
        ...(dto.endedAt && { endedAt }),
      },
    });

    this.logger.log(`Activity updated: ${id} for user ${userId}`);

    // Recalculate for old date (if changed) and new date
    if (oldStartedAt) {
      await this.ceoScoreCalculator.recalculateDailyScore(userId, oldStartedAt);
    }
    if (
      startedAt &&
      oldStartedAt &&
      startedAt.toDateString() !== oldStartedAt.toDateString()
    ) {
      await this.ceoScoreCalculator.recalculateDailyScore(userId, startedAt);
    }

    return updated;
  }

  async delete(userId: string, id: string) {
    const activity = await this.prisma.activity.findUnique({
      where: { id },
    });

    if (!activity) {
      throw new NotFoundException(`Activity with ID ${id} not found`);
    }

    if (activity.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    await this.prisma.activity.delete({
      where: { id },
    });

    this.logger.log(`Activity deleted: ${id} for user ${userId}`);

    // Recalculate CEO Score
    if (activity.startedAt) {
      await this.ceoScoreCalculator.recalculateDailyScore(
        userId,
        activity.startedAt,
      );
    }

    return { success: true, message: 'Activity deleted successfully' };
  }

  async findOne(userId: string, id: string) {
    const activity = await this.prisma.activity.findUnique({
      where: { id },
    });

    if (!activity) {
      throw new NotFoundException(`Activity with ID ${id} not found`);
    }

    if (activity.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    return activity;
  }

  async findAll(userId: string, query: GetActivitiesQueryDto) {
    const { skip, take, page, limit } = getPaginationOptions(query);

    const where: any = { userId };

    if (query.category) {
      where.category = query.category;
    }

    if (query.from || query.to) {
      where.startedAt = {};
      if (query.from) {
        where.startedAt.gte = this.parseDateString(query.from);
      }
      if (query.to) {
        const toDate = this.parseDateString(query.to);
        const toEndOfDay = new Date(toDate);
        toEndOfDay.setHours(23, 59, 59, 999);
        where.startedAt.lte = toEndOfDay;
      }
    }

    if (query.searchQuery) {
      where.OR = [
        { title: { contains: query.searchQuery, mode: 'insensitive' } },
      ];
    }

    const sortBy = query.sortBy || 'startedAt';
    const order = query.order || 'desc';

    const [data, total] = await Promise.all([
      this.prisma.activity.findMany({
        where,
        orderBy: { [sortBy]: order },
        skip,
        take,
      }),
      this.prisma.activity.count({ where }),
    ]);

    return createPaginatedResponse(data, total, page, limit);
  }

  async getSummary(userId: string, query: ActivitySummaryQueryDto) {
    const from = this.parseDateString(query.from);
    const to = this.parseDateString(query.to);
    const toEndOfDay = new Date(to);
    toEndOfDay.setHours(23, 59, 59, 999);

    const activities = await this.prisma.activity.findMany({
      where: {
        userId,
        startedAt: {
          gte: from,
          lte: toEndOfDay,
        },
      },
    });

    const totalMinutes = activities.reduce(
      (sum, a) => sum + a.durationMinutes,
      0,
    );

    const categoryTotals: Record<ActivityCategory, number> = {
      Build: 0,
      Sell: 0,
      Lead: 0,
      Learn: 0,
      Maintain: 0,
      Waste: 0,
    };

    const activityCounts: Record<ActivityCategory, number> = {
      Build: 0,
      Sell: 0,
      Lead: 0,
      Learn: 0,
      Maintain: 0,
      Waste: 0,
    };

    activities.forEach((a) => {
      categoryTotals[a.category] += a.durationMinutes;
      activityCounts[a.category] += 1;
    });

    let sumPercentages = 0;
    const timeAllocation: Record<string, number> = {};
    const categoriesList = Object.keys(categoryTotals) as ActivityCategory[];
    
    categoriesList.forEach((cat) => {
      const percentage =
        totalMinutes > 0
          ? (categoryTotals[cat] / totalMinutes) * 100
          : 0;
      const rounded = Math.round(percentage * 10) / 10;
      timeAllocation[cat] = rounded;
      sumPercentages += rounded;
    });

    if (totalMinutes > 0 && sumPercentages !== 100) {
      let maxCat = categoriesList[0];
      let maxMins = categoryTotals[maxCat];
      categoriesList.forEach((cat) => {
        if (categoryTotals[cat] > maxMins) {
          maxMins = categoryTotals[cat];
          maxCat = cat;
        }
      });
      const diff = 100 - sumPercentages;
      timeAllocation[maxCat] = Math.round((timeAllocation[maxCat] + diff) * 10) / 10;
    }

    const totalValue = activities.reduce((sum, a) => sum + a.valueScore, 0);
    const valueScoreAverage =
      activities.length > 0
        ? Math.round((totalValue / activities.length) * 100) / 100
        : 0;

    const noiseAlerts = await this.calculateRollingNoise(userId, to);

    return {
      totalDurationMinutes: totalMinutes,
      timeAllocation,
      categoryTotals,
      valueScoreAverage,
      noiseAlerts,
      activityCounts,
    };
  }

  private async calculateRollingNoise(userId: string, endDate: Date) {
    const startOfWindow = new Date(
      endDate.getFullYear(),
      endDate.getMonth(),
      endDate.getDate() - 2,
    );
    const endOfWindow = new Date(
      endDate.getFullYear(),
      endDate.getMonth(),
      endDate.getDate(),
      23,
      59,
      59,
      999,
    );

    const activities = await this.prisma.activity.findMany({
      where: {
        userId,
        startedAt: {
          gte: startOfWindow,
          lte: endOfWindow,
        },
      },
    });

    const totalDuration = activities.reduce(
      (sum, a) => sum + a.durationMinutes,
      0,
    );
    const wasteDuration = activities
      .filter((a) => a.category === ActivityCategory.Waste)
      .reduce((sum, a) => sum + a.durationMinutes, 0);

    const noisePercentage =
      totalDuration > 0 ? (wasteDuration / totalDuration) * 100 : 0;
    const noiseDetected = noisePercentage > 20;

    const roundedPercent = Math.round(noisePercentage * 100) / 100;

    let recommendation =
      'Your time allocation is aligned. Keep focus on Build and Sell activities.';
    if (noiseDetected) {
      recommendation = `Alert: Your Waste activities exceed 20% of total logged time (${roundedPercent}%). Consider delegating Maintain and eliminating Waste tasks.`;
    }

    return {
      noiseDetected,
      noisePercentage: roundedPercent,
      recommendation,
    };
  }
}

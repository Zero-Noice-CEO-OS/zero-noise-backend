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
import { WeeklyHistoryQueryDto } from '../dto/weekly-history-query.dto';
import { CeoScoreCalculator } from '../../../shared/calculators/ceo-score/ceo-score.calculator';
import {
  getPaginationOptions,
  createPaginatedResponse,
} from '../../../shared/pagination/pagination.util';
import { ActivityCategory } from '@prisma/client';
import { ActivityAutoCategorizationService } from './activity-auto-categorization.service';
import { ACTIVITY_CATEGORY_AUTO } from '../dto/create-activity.dto';

@Injectable()
export class ActivitiesService {
  private readonly logger = new Logger(ActivitiesService.name);

  constructor(
    private prisma: PrismaService,
    private ceoScoreCalculator: CeoScoreCalculator,
    private autoCategorizationService: ActivityAutoCategorizationService,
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
    // Auto-categorize if category is AUTO or omitted
    let category: ActivityCategory = dto.category as ActivityCategory;
    let autoCategorizationMeta: {
      confidence: number;
      reason: string;
      source: 'rule' | 'ai';
    } | null = null;

    if (dto.category === ACTIVITY_CATEGORY_AUTO) {
      const result = await this.autoCategorizationService.autoCategorize({
        title: dto.title,
      });
      category = result.category;
      autoCategorizationMeta = {
        confidence: result.confidence,
        reason: result.reason,
        source: result.source,
      };
      this.logger.log(
        `Auto-categorized activity "${dto.title}" -> ${category} (confidence: ${result.confidence}, source: ${result.source})`,
      );
    }

    // Default valueScore if not provided (based on category)
    const valueScore =
      dto.valueScore ??
      (category === 'Waste'
        ? 1
        : category === 'Maintain'
          ? 3
          : category === 'Lead' || category === 'Learn'
            ? 4
            : 5);

    // Default timestamps if not provided
    const now = new Date();
    const startedAt = dto.startedAt ? this.parseDateString(dto.startedAt) : now;
    const duration = dto.durationMinutes;
    const endedAt = dto.endedAt
      ? this.parseDateString(dto.endedAt)
      : new Date(startedAt.getTime() + duration * 60000);

    if (endedAt <= startedAt) {
      throw new BadRequestException('End time must be after start time');
    }

    await this.validateGoal(userId, dto.goalId || undefined);

    const activity = await this.prisma.activity.create({
      data: {
        userId,
        title: dto.title,
        category,
        durationMinutes: duration,
        valueScore,
        goalId: dto.goalId || null,
        startedAt,
        endedAt,
      },
    });

    this.logger.log(`Activity created: ${activity.id} for user ${userId}`);

    // Trigger CEO Score Recalculation
    await this.ceoScoreCalculator.recalculateDailyScore(userId, startedAt);

    // Attach auto-categorization metadata if used (for frontend display)
    return {
      ...activity,
      ...(autoCategorizationMeta && {
        autoCategorization: autoCategorizationMeta,
      }),
    };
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

    const weeklyHistory: any[] = [];
    const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    
    // Find current Sunday
    const getSunday = (d: Date) => {
      const date = new Date(d);
      const day = date.getDay();
      const diff = date.getDate() - day;
      const sun = new Date(date.setDate(diff));
      sun.setHours(0, 0, 0, 0);
      return sun;
    };
    
    const currentSunday = getSunday(new Date());
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    for (let j = 0; j < 7; j++) {
      const dayDate = new Date(currentSunday);
      dayDate.setDate(currentSunday.getDate() + j);
      dayDate.setHours(0, 0, 0, 0);
      
      const isFuture = dayDate.getTime() > today.getTime();
      
      const startOfDay = new Date(dayDate);
      const endOfDay = new Date(dayDate);
      endOfDay.setHours(23, 59, 59, 999);
      
      const dayActivities = activities.filter((a) => {
        const actTime = a.startedAt ? new Date(a.startedAt) : null;
        return actTime && actTime >= startOfDay && actTime <= endOfDay;
      });
      
      const minutes = isFuture ? 0 : dayActivities.reduce((sum, a) => sum + a.durationMinutes, 0);
      const dateString = `${dayDate.getDate().toString().padStart(2, '0')} ${months[dayDate.getMonth()]}`;
      
      weeklyHistory.push({
        day: daysOfWeek[dayDate.getDay()],
        dateStr: dateString,
        minutes,
        isFuture,
      });
    }

    return {
      totalDurationMinutes: totalMinutes,
      timeAllocation,
      categoryTotals,
      valueScoreAverage,
      noiseAlerts,
      activityCounts,
      weeklyHistory,
    };
  }

  async getWeeklyHistory(userId: string, query: WeeklyHistoryQueryDto) {
    // 1. Find user's earliest activity or deep work session or user creation date to establish Week 1
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { createdAt: true },
    });

    const earliestActivity = await this.prisma.activity.findFirst({
      where: { userId },
      orderBy: { startedAt: 'asc' },
      select: { startedAt: true },
    });

    const earliestDeepWork = await this.prisma.deepWorkSession.findFirst({
      where: { userId },
      orderBy: { startTime: 'asc' },
      select: { startTime: true },
    });

    let firstDate = user?.createdAt || new Date();
    if (earliestActivity?.startedAt && earliestActivity.startedAt < firstDate) {
      firstDate = earliestActivity.startedAt;
    }
    if (earliestDeepWork?.startTime && earliestDeepWork.startTime < firstDate) {
      firstDate = earliestDeepWork.startTime;
    }

    const getSunday = (d: Date) => {
      const date = new Date(d);
      const day = date.getDay();
      const diff = date.getDate() - day;
      const sun = new Date(date.setDate(diff));
      sun.setHours(0, 0, 0, 0);
      return sun;
    };

    const firstSunday = getSunday(firstDate);
    const today = new Date();
    const todaySunday = getSunday(today);

    // Generate weeks
    const weeks: Array<{
      weekNumber: number;
      startDate: Date;
      endDate: Date;
      label: string;
    }> = [];

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const formatDayMonth = (d: Date) => {
      return `${d.getDate().toString().padStart(2, '0')} ${monthNames[d.getMonth()]}`;
    };

    const tempSun = new Date(firstSunday);
    let weekIndex = 1;
    while (tempSun <= todaySunday) {
      const sun = new Date(tempSun);
      const sat = new Date(sun);
      sat.setDate(sun.getDate() + 6);
      sat.setHours(23, 59, 59, 999);

      weeks.push({
        weekNumber: weekIndex,
        startDate: sun,
        endDate: sat,
        label: `Week ${weekIndex} (${formatDayMonth(sun)} - ${formatDayMonth(sat)})`,
      });

      tempSun.setDate(tempSun.getDate() + 7);
      weekIndex++;
    }

    // Default to the current week (latest week in the list) if none requested
    let selectedWeek = weeks[weeks.length - 1];
    if (query.week) {
      const cleanWeekStr = query.week.replace('Week ', '').trim();
      const num = parseInt(cleanWeekStr, 10);
      const found = weeks.find((w) => w.weekNumber === num);
      if (found) {
        selectedWeek = found;
      }
    }

    // Determine target range for database query
    let queryFrom = selectedWeek ? selectedWeek.startDate : firstSunday;
    let queryTo = selectedWeek ? selectedWeek.endDate : today;

    // Override if Date range filter is provided
    if (query.from) {
      const parsedFrom = new Date(query.from);
      if (!isNaN(parsedFrom.getTime())) {
        queryFrom = parsedFrom;
      }
    }
    if (query.to) {
      const parsedTo = new Date(query.to);
      if (!isNaN(parsedTo.getTime())) {
        queryTo = parsedTo;
        queryTo.setHours(23, 59, 59, 999);
      }
    }

    // Query matching activities
    const where: any = {
      userId,
      startedAt: {
        gte: queryFrom,
        lte: queryTo,
      },
    };

    if (query.category) {
      where.category = query.category;
    }

    if (query.goalId && query.goalId !== 'All') {
      where.goalId = query.goalId;
    }

    const activities = await this.prisma.activity.findMany({
      where,
      orderBy: { startedAt: 'asc' },
      include: { goal: true },
    });

    // If we have a selected week, populate day-by-day stats (7 columns)
    let days: any[] = [];
    if (selectedWeek) {
      const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      for (let j = 0; j < 7; j++) {
        const dayDate = new Date(selectedWeek.startDate);
        dayDate.setDate(selectedWeek.startDate.getDate() + j);
        dayDate.setHours(0, 0, 0, 0);

        const normalizedToday = new Date(today);
        normalizedToday.setHours(0, 0, 0, 0);
        const isFuture = dayDate.getTime() > normalizedToday.getTime();

        // Calculate total minutes for this day
        const dayStart = new Date(dayDate);
        const dayEnd = new Date(dayDate);
        dayEnd.setHours(23, 59, 59, 999);

        const dayActivities = activities.filter((a) => {
          const actTime = a.startedAt ? new Date(a.startedAt) : null;
          return actTime && actTime >= dayStart && actTime <= dayEnd;
        });

        const totalMins = isFuture
          ? 0
          : dayActivities.reduce((sum, a) => sum + a.durationMinutes, 0);

        days.push({
          date: dayDate.toISOString().split('T')[0],
          dayName: daysOfWeek[j],
          dateStr: formatDayMonth(dayDate),
          totalMinutes: totalMins,
          isFuture,
        });
      }
    }

    return {
      weeks: weeks.map((w) => ({
        weekNumber: w.weekNumber,
        label: w.label,
        startDate: w.startDate.toISOString().split('T')[0],
        endDate: w.endDate.toISOString().split('T')[0],
      })),
      selectedWeek: selectedWeek
        ? {
            weekNumber: selectedWeek.weekNumber,
            label: selectedWeek.label,
            startDate: selectedWeek.startDate.toISOString().split('T')[0],
            endDate: selectedWeek.endDate.toISOString().split('T')[0],
            days,
            activities,
          }
        : null,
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

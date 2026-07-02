import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { GenerateReviewDto } from '../dto/generate-review.dto';
import { UpdateReviewDto } from '../dto/update-review.dto';
import { GetReviewsQueryDto } from '../dto/get-reviews-query.dto';
import { ReviewContextService } from '../../../shared/services/review-context.service';
import {
  getPaginationOptions,
  createPaginatedResponse,
} from '../../../shared/pagination/pagination.util';
import { ReviewType, ActivityCategory } from '@prisma/client';

@Injectable()
export class ReviewsService {
  private readonly logger = new Logger(ReviewsService.name);

  constructor(
    private prisma: PrismaService,
    private contextService: ReviewContextService,
  ) {}

  private parseDate(dateStr: string): Date {
    const parsed = new Date(dateStr);
    if (isNaN(parsed.getTime())) {
      throw new BadRequestException('Invalid date format');
    }
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }

  private async checkDuplicateReview(
    userId: string,
    type: ReviewType,
    date: Date,
  ) {
    let gte: Date;
    let lte: Date;

    if (type === ReviewType.Daily) {
      gte = new Date(date.getFullYear(), date.getMonth(), date.getDate());
      lte = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
        23,
        59,
        59,
        999,
      );
    } else if (type === ReviewType.Weekly) {
      const day = date.getDay();
      gte = new Date(date.getFullYear(), date.getMonth(), date.getDate() - day);
      lte = new Date(
        gte.getFullYear(),
        gte.getMonth(),
        gte.getDate() + 6,
        23,
        59,
        59,
        999,
      );
    } else {
      gte = new Date(date.getFullYear(), date.getMonth(), 1);
      lte = new Date(
        date.getFullYear(),
        date.getMonth() + 1,
        0,
        23,
        59,
        59,
        999,
      );
    }

    const count = await this.prisma.review.count({
      where: {
        userId,
        type,
        date: {
          gte,
          lte,
        },
      },
    });

    if (count > 0) {
      throw new ConflictException(
        `A ${type} review already exists for this period.`,
      );
    }
  }

  async generate(userId: string, dto: GenerateReviewDto) {
    const logDate = this.parseDate(dto.date);
    await this.checkDuplicateReview(userId, dto.type, logDate);

    let summaryText = '';
    const recommendations: string[] = [];

    let totalCeoScore = 0;
    let avgEnergy = 0;
    let totalDuration = 0;
    let avgValueScore = 0;
    let deepWorkSessionCount = 0;
    let deepWorkTotalMinutes = 0;
    let skillPracticeCount = 0;

    if (dto.type === ReviewType.Daily) {
      const ctx = await this.contextService.getDailyContext(userId, logDate);
      totalCeoScore = ctx.dailyLog?.ceoScore ?? 0;
      avgEnergy = ctx.dailyLog?.energy ?? 0;

      totalDuration = ctx.activities.reduce(
        (sum, a) => sum + a.durationMinutes,
        0,
      );
      const totalVal = ctx.activities.reduce((sum, a) => sum + a.valueScore, 0);
      avgValueScore =
        ctx.activities.length > 0 ? totalVal / ctx.activities.length : 0;

      deepWorkSessionCount = ctx.deepWorkSessions.length;
      deepWorkTotalMinutes = ctx.deepWorkSessions.reduce(
        (sum, s) => sum + s.durationMinutes,
        0,
      );

      skillPracticeCount = ctx.skillEntries.length;

      summaryText =
        `Daily Performance Summary for ${logDate.toDateString()}.\n` +
        `CEO Score: ${totalCeoScore}/100. Energy: ${avgEnergy}/10.\n` +
        `Logged ${ctx.activities.length} activities totaling ${totalDuration} focus minutes with an average value score of ${avgValueScore.toFixed(2)}/5.\n` +
        `Completed ${deepWorkSessionCount} Deep Work session(s) (${deepWorkTotalMinutes} mins focus).\n` +
        `Practiced ${skillPracticeCount} capability skill(s) today.`;

      // Rule-based insights
      if (totalCeoScore < 50) {
        recommendations.push(
          'Review morning check-in alignment and evening WIN completion rates.',
        );
      } else {
        recommendations.push(
          'Excellent momentum! Keep scaling high-value Build and Sell activities.',
        );
      }

      const wasteDuration = ctx.activities
        .filter((a) => a.category === ActivityCategory.Waste)
        .reduce((sum, a) => sum + a.durationMinutes, 0);

      if (totalDuration > 0 && wasteDuration / totalDuration > 0.2) {
        recommendations.push(
          'Alert: Waste activities exceeded the 20% daily threshold. Consider delegating maintenance tasks.',
        );
      }
    } else if (dto.type === ReviewType.Weekly) {
      const ctx = await this.contextService.getWeeklyContext(userId, logDate);
      const loggedLogs = ctx.dailyLogs.filter((l) => l.ceoScore !== null);
      totalCeoScore =
        loggedLogs.length > 0
          ? loggedLogs.reduce((sum, l) => sum + (l.ceoScore ?? 0), 0) /
            loggedLogs.length
          : 0;
      avgEnergy =
        ctx.dailyLogs.length > 0
          ? ctx.dailyLogs.reduce((sum, l) => sum + l.energy, 0) /
            ctx.dailyLogs.length
          : 0;

      totalDuration = ctx.activities.reduce(
        (sum, a) => sum + a.durationMinutes,
        0,
      );
      const totalVal = ctx.activities.reduce((sum, a) => sum + a.valueScore, 0);
      avgValueScore =
        ctx.activities.length > 0 ? totalVal / ctx.activities.length : 0;

      deepWorkSessionCount = ctx.deepWorkSessions.length;
      deepWorkTotalMinutes = ctx.deepWorkSessions.reduce(
        (sum, s) => sum + s.durationMinutes,
        0,
      );

      skillPracticeCount = ctx.skillEntries.length;

      summaryText =
        `Weekly Performance Summary up to ${logDate.toDateString()}.\n` +
        `Average Weekly CEO Score: ${totalCeoScore.toFixed(2)}/100. Average Energy: ${avgEnergy.toFixed(2)}/10.\n` +
        `Completed ${ctx.activities.length} activities totaling ${totalDuration} minutes with an average value score of ${avgValueScore.toFixed(2)}/5.\n` +
        `Completed ${deepWorkSessionCount} Deep Work session(s) (${deepWorkTotalMinutes} minutes focus time).\n` +
        `Completed ${skillPracticeCount} practice capability logs.`;

      if (deepWorkSessionCount < 3) {
        recommendations.push(
          'Schedule at least 3 deep work blocks next week to safeguard focus.',
        );
      }
      if (skillPracticeCount < 3) {
        recommendations.push(
          'Dedicate 15 minutes daily to capability building. Consistency is key.',
        );
      }
      recommendations.push(
        'Review weekly wins and plan priorities for the upcoming week.',
      );
    } else {
      const ctx = await this.contextService.getMonthlyContext(userId, logDate);
      const loggedLogs = ctx.dailyLogs.filter((l) => l.ceoScore !== null);
      totalCeoScore =
        loggedLogs.length > 0
          ? loggedLogs.reduce((sum, l) => sum + (l.ceoScore ?? 0), 0) /
            loggedLogs.length
          : 0;
      avgEnergy =
        ctx.dailyLogs.length > 0
          ? ctx.dailyLogs.reduce((sum, l) => sum + l.energy, 0) /
            ctx.dailyLogs.length
          : 0;

      totalDuration = ctx.activities.reduce(
        (sum, a) => sum + a.durationMinutes,
        0,
      );
      const totalVal = ctx.activities.reduce((sum, a) => sum + a.valueScore, 0);
      avgValueScore =
        ctx.activities.length > 0 ? totalVal / ctx.activities.length : 0;

      deepWorkSessionCount = ctx.deepWorkSessions.length;
      deepWorkTotalMinutes = ctx.deepWorkSessions.reduce(
        (sum, s) => sum + s.durationMinutes,
        0,
      );

      skillPracticeCount = ctx.skillEntries.length;

      summaryText =
        `Monthly Performance Summary up to ${logDate.toDateString()}.\n` +
        `Average Monthly CEO Score: ${totalCeoScore.toFixed(2)}/100. Average Energy: ${avgEnergy.toFixed(2)}/10.\n` +
        `Completed ${ctx.activities.length} activities totaling ${totalDuration} minutes with an average value score of ${avgValueScore.toFixed(2)}/5.\n` +
        `Completed ${deepWorkSessionCount} Deep Work session(s) (${deepWorkTotalMinutes} minutes focus time).\n` +
        `Completed ${skillPracticeCount} practice capability logs.`;

      recommendations.push(
        'Analyze monthly goal progression and adjust timelines where necessary.',
      );
      recommendations.push(
        'Review time allocation metrics to eliminate persistent waste items.',
      );
    }

    const review = await this.prisma.review.create({
      data: {
        userId,
        type: dto.type,
        date: logDate,
        summary: summaryText,
        recommendations: JSON.stringify(recommendations),
      },
    });

    this.logger.log(
      `Performance Review generated: ${review.id} for user ${userId}`,
    );
    return {
      ...review,
      recommendations,
    };
  }

  async update(userId: string, id: string, dto: UpdateReviewDto) {
    const review = await this.prisma.review.findUnique({
      where: { id },
    });

    if (!review) {
      throw new NotFoundException(`Review with ID ${id} not found`);
    }

    if (review.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const updated = await this.prisma.review.update({
      where: { id },
      data: { summary: dto.summary },
    });

    this.logger.log(`Performance Review summary updated: ${id}`);

    // Parse recommendations array for clean output
    let recs: string[] = [];
    try {
      recs = JSON.parse(updated.recommendations as string) as string[];
    } catch {
      recs = [];
    }

    return {
      ...updated,
      recommendations: recs,
    };
  }

  async findOne(userId: string, id: string) {
    const review = await this.prisma.review.findUnique({
      where: { id },
    });

    if (!review) {
      throw new NotFoundException(`Review with ID ${id} not found`);
    }

    if (review.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    let recs: string[] = [];
    try {
      recs = JSON.parse(review.recommendations as string) as string[];
    } catch {
      recs = [];
    }

    return {
      ...review,
      recommendations: recs,
    };
  }

  async findAll(userId: string, query: GetReviewsQueryDto) {
    const { skip, take, page, limit } = getPaginationOptions(query);

    const where: { userId: string; type?: ReviewType } = { userId };
    if (query.type) {
      where.type = query.type;
    }

    const [data, total] = await Promise.all([
      this.prisma.review.findMany({
        where,
        orderBy: { date: 'desc' },
        skip,
        take,
      }),
      this.prisma.review.count({ where }),
    ]);

    const mappedData = data.map((review) => {
      let recs: string[] = [];
      try {
        recs = JSON.parse(review.recommendations as string) as string[];
      } catch {
        recs = [];
      }
      return {
        ...review,
        recommendations: recs,
      };
    });

    return createPaginatedResponse(mappedData, total, page, limit);
  }
}

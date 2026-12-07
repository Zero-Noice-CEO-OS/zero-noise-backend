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
import { GeminiService } from '../../ai/service/gemini.service';
import {
  getPaginationOptions,
  createPaginatedResponse,
} from '../../../shared/pagination/pagination.util';
import { DateUtil } from '../../../common/utils/date.util';
import { ReviewType, ActivityCategory } from '@prisma/client';

@Injectable()
export class ReviewsService {
  private readonly logger = new Logger(ReviewsService.name);

  constructor(
    private prisma: PrismaService,
    private contextService: ReviewContextService,
    private geminiService: GeminiService,
  ) {}

  /** Local-midnight key shared with DailyLog rows, CEO score and review context. */
  private parseDate(dateStr: string): Date {
    const parsed = DateUtil.toLocalCalendarDate(dateStr);
    if (!parsed) {
      throw new BadRequestException('Invalid date format');
    }
    return parsed;
  }

  /** The calendar day the user picked, stored as-is in Review.date (@db.Date). */
  private parseReviewDate(dateStr: string): Date {
    const parsed = DateUtil.toUtcCalendarDate(dateStr);
    if (!parsed) {
      throw new BadRequestException('Invalid date format');
    }
    return parsed;
  }

  private async checkDuplicateReview(
    userId: string,
    type: ReviewType,
    date: Date,
  ) {
    const [y, m, d] = [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()];
    let gte: Date;
    let lte: Date;

    if (type === ReviewType.Daily) {
      gte = new Date(Date.UTC(y, m, d));
      lte = new Date(Date.UTC(y, m, d));
    } else if (type === ReviewType.Weekly) {
      gte = new Date(Date.UTC(y, m, d - date.getUTCDay()));
      lte = new Date(Date.UTC(y, m, d - date.getUTCDay() + 6));
    } else {
      gte = new Date(Date.UTC(y, m, 1));
      lte = new Date(Date.UTC(y, m + 1, 0));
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
      // Allow deletion/re-generation of review by deleting the old one!
      await this.prisma.review.deleteMany({
        where: {
          userId,
          type,
          date: {
            gte,
            lte,
          },
        },
      });
    }
  }

  async generateWithAI(type: ReviewType, date: Date, context: any, reflectionAnswers?: any) {
    let prompt = '';
    if (type === ReviewType.Daily) {
      prompt = `You are the Zero Noise CEO AI Coach, an elite executive performance advisor.
Analyze today's performance context for the user:
Context Data: ${JSON.stringify(context, null, 2)}
User Reflection Answers: ${JSON.stringify(reflectionAnswers, null, 2)}

Provide a clear, high-level analysis of today's progress and productivity.
Return ONLY a valid JSON object matching this structure:
{
  "summary": "Detailed performance summary for the day (coaching summary)...",
  "strengths": ["Key accomplishments / Wins from today..."],
  "weaknesses": ["Misses, focus gaps, waste blocks..."],
  "recommendations": ["Actionable suggestions/refinements for tomorrow..."],
  "priorityActions": ["Top tasks to schedule for tomorrow..."],
  "motivationalMessage": "Short unique encouraging closing signature..."
}`;
    } else if (type === ReviewType.Weekly) {
      prompt = `You are the Zero Noise CEO AI Coach.
Analyze the user's weekly performance context:
Context Data: ${JSON.stringify(context, null, 2)}

Provide a clear analysis of weekly trends and milestones.
Return ONLY a valid JSON object matching this structure:
{
  "summary": "Detailed weekly performance summary...",
  "strengths": ["Weekly successes and strong categories (Wins)..."],
  "weaknesses": ["Persistent bottlenecks, goals missed (Misses)..."],
  "recommendations": ["Strategic planning adjustments and performance trends (Trends)..."],
  "priorityActions": ["Strategic Recommendations: Actionable next steps..."],
  "motivationalMessage": "End of week reflection and support..."
}`;
    } else {
      prompt = `You are the Zero Noise CEO AI Coach.
Analyze the user's monthly performance context:
Context Data: ${JSON.stringify(context, null, 2)}

Provide a clear analysis of monthly growth trajectories, CEO score trend, goal completions, and skill practice.
Return ONLY a valid JSON object matching this structure:
{
  "summary": "Detailed monthly performance summary...",
  "strengths": ["Monthly key wins and sustained habits (Wins)..."],
  "weaknesses": ["Long-term bottlenecks or capability deficiencies (Misses)..."],
  "recommendations": ["Monthly growth trends and skill practice analytics (Trends)..."],
  "priorityActions": ["Strategic Recommendations: Actionable adjustments for next month's goals..."],
  "motivationalMessage": "End of month validation and inspiration..."
}`;
    }

    try {
      const rawText = await this.geminiService.callGemini(prompt);
      const cleanJson = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
      return JSON.parse(cleanJson);
    } catch (err) {
      this.logger.error(`Failed to generate AI review summary: ${err.message}`);
      return {
        summary: `Performance review generated for ${date.toDateString()}.`,
        strengths: ["Completed scheduled tasks"],
        weaknesses: ["None identified"],
        recommendations: ["Maintain current momentum"],
        priorityActions: ["Continue logging logs"],
        motivationalMessage: "Keep up the excellent focus!"
      };
    }
  }

  async generate(userId: string, dto: GenerateReviewDto) {
    const logDate = this.parseDate(dto.date);
    const reviewDate = this.parseReviewDate(dto.date);
    await this.checkDuplicateReview(userId, dto.type, reviewDate);

    let totalCeoScore = 0;
    let avgEnergy = 0;
    let totalDuration = 0;
    let avgValueScore = 0;
    let deepWorkSessionCount = 0;
    let deepWorkTotalMinutes = 0;
    let skillPracticeCount = 0;
    let goalsAdvancedCount = 0;

    let contextData: any = {};

    if (dto.type === ReviewType.Daily) {
      // Upsert DailyLog evening fields if Daily review
      const startOfDay = new Date(logDate.getFullYear(), logDate.getMonth(), logDate.getDate());
      
      const currentLog = await this.prisma.dailyLog.findUnique({
        where: { userId_date: { userId, date: startOfDay } }
      });

      const upsertedLog = await this.prisma.dailyLog.upsert({
        where: { userId_date: { userId, date: startOfDay } },
        create: {
          userId,
          date: startOfDay,
          energy: dto.energy ?? 7,
          wins: dto.wins || '',
          misses: dto.misses || '',
          lessons: dto.lessons || '',
          tomorrowPriorities: dto.tomorrowPriorities || '',
          ceoScore: 70, // default
        },
        update: {
          wins: dto.wins !== undefined ? dto.wins : undefined,
          misses: dto.misses !== undefined ? dto.misses : undefined,
          lessons: dto.lessons !== undefined ? dto.lessons : undefined,
          tomorrowPriorities: dto.tomorrowPriorities !== undefined ? dto.tomorrowPriorities : undefined,
          energy: dto.energy !== undefined ? dto.energy : undefined,
        }
      });

      const ctx = await this.contextService.getDailyContext(userId, logDate);
      contextData = ctx;
      
      totalCeoScore = upsertedLog.ceoScore ?? ctx.dailyLog?.ceoScore ?? 70;
      avgEnergy = upsertedLog.energy ?? ctx.dailyLog?.energy ?? 7;

      totalDuration = ctx.activities.reduce((sum, a) => sum + a.durationMinutes, 0);
      const totalVal = ctx.activities.reduce((sum, a) => sum + a.valueScore, 0);
      avgValueScore = ctx.activities.length > 0 ? totalVal / ctx.activities.length : 0;

      deepWorkSessionCount = ctx.deepWorkSessions.length;
      deepWorkTotalMinutes = ctx.deepWorkSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
      skillPracticeCount = ctx.skillEntries.length;

      // Count goals that had progress made today
      const linkedGoalIds = new Set(
        [
          ...ctx.activities.map(a => a.goalId).filter(Boolean),
          ...ctx.deepWorkSessions.map(s => s.goalId).filter(Boolean)
        ]
      );
      goalsAdvancedCount = linkedGoalIds.size;

    } else if (dto.type === ReviewType.Weekly) {
      const ctx = await this.contextService.getWeeklyContext(userId, logDate);
      contextData = ctx;

      const loggedLogs = ctx.dailyLogs.filter((l) => l.ceoScore !== null);
      totalCeoScore = loggedLogs.length > 0
        ? loggedLogs.reduce((sum, l) => sum + (l.ceoScore ?? 0), 0) / loggedLogs.length
        : 70;
      avgEnergy = ctx.dailyLogs.length > 0
        ? ctx.dailyLogs.reduce((sum, l) => sum + l.energy, 0) / ctx.dailyLogs.length
        : 7;

      totalDuration = ctx.activities.reduce((sum, a) => sum + a.durationMinutes, 0);
      const totalVal = ctx.activities.reduce((sum, a) => sum + a.valueScore, 0);
      avgValueScore = ctx.activities.length > 0 ? totalVal / ctx.activities.length : 0;

      deepWorkSessionCount = ctx.deepWorkSessions.length;
      deepWorkTotalMinutes = ctx.deepWorkSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
      skillPracticeCount = ctx.skillEntries.length;
      goalsAdvancedCount = ctx.goals.length;

    } else {
      const ctx = await this.contextService.getMonthlyContext(userId, logDate);
      contextData = ctx;

      const loggedLogs = ctx.dailyLogs.filter((l) => l.ceoScore !== null);
      totalCeoScore = loggedLogs.length > 0
        ? loggedLogs.reduce((sum, l) => sum + (l.ceoScore ?? 0), 0) / loggedLogs.length
        : 70;
      avgEnergy = ctx.dailyLogs.length > 0
        ? ctx.dailyLogs.reduce((sum, l) => sum + l.energy, 0) / ctx.dailyLogs.length
        : 7;

      totalDuration = ctx.activities.reduce((sum, a) => sum + a.durationMinutes, 0);
      const totalVal = ctx.activities.reduce((sum, a) => sum + a.valueScore, 0);
      avgValueScore = ctx.activities.length > 0 ? totalVal / ctx.activities.length : 0;

      deepWorkSessionCount = ctx.deepWorkSessions.length;
      deepWorkTotalMinutes = ctx.deepWorkSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
      skillPracticeCount = ctx.skillEntries.length;
      goalsAdvancedCount = ctx.goals.length;
    }

    const reflectionAnswers = {
      wins: dto.wins || '',
      misses: dto.misses || '',
      achievement: dto.achievement || '',
      challenge: dto.challenge || '',
      lessons: dto.lessons || '',
      tomorrowPriorities: dto.tomorrowPriorities || '',
    };

    const aiResponse = await this.generateWithAI(dto.type, logDate, contextData, reflectionAnswers);
    
    // Inject stats
    aiResponse.stats = {
      ceoScore: Math.round(totalCeoScore),
      energy: Math.round(avgEnergy * 10) / 10,
      deepWorkTotalMinutes,
      deepWorkSessionCount,
      activitiesLogged: contextData.activities?.length || 0,
      goalsAdvanced: goalsAdvancedCount,
      skillPracticeCount,
    };
    aiResponse.reflection = reflectionAnswers;

    const review = await this.prisma.review.create({
      data: {
        userId,
        type: dto.type,
        date: reviewDate,
        summary: aiResponse.summary,
        recommendations: JSON.stringify(aiResponse),
      },
    });

    this.logger.log(
      `Performance Review generated: ${review.id} for user ${userId}`,
    );
    return {
      ...review,
      recommendations: aiResponse,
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

    let parsedRecommendations: any = null;
    try {
      parsedRecommendations = typeof updated.recommendations === 'string'
        ? JSON.parse(updated.recommendations)
        : updated.recommendations;
    } catch {
      parsedRecommendations = {};
    }

    return {
      ...updated,
      recommendations: parsedRecommendations,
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

    let parsedRecommendations: any = null;
    try {
      parsedRecommendations = typeof review.recommendations === 'string'
        ? JSON.parse(review.recommendations)
        : review.recommendations;
    } catch {
      parsedRecommendations = {};
    }

    return {
      ...review,
      recommendations: parsedRecommendations,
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
      let parsedRecommendations: any = null;
      try {
        parsedRecommendations = typeof review.recommendations === 'string'
          ? JSON.parse(review.recommendations)
          : review.recommendations;
      } catch {
        parsedRecommendations = {};
      }
      return {
        ...review,
        recommendations: parsedRecommendations,
      };
    });

    return createPaginatedResponse(mappedData, total, page, limit);
  }
}

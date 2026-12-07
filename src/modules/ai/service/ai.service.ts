import {
  Injectable,
  Logger,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { AIContextService } from '../../../shared/services/ai-context.service';
import { GeminiService } from './gemini.service';
import {
  AIFallbackService,
  GoalInsightFacts,
} from '../../../shared/services/ai-fallback.service';
import {
  AIResponseParser,
  AIResponseStructure,
} from '../../../shared/parsers/ai-response.parser';
import { describeGoal } from '../../../shared/services/ai-digest';
import { buildMorningPrompt } from '../../../shared/prompts/morning/morning-coach.prompt';
import { buildDailyReviewPrompt } from '../../../shared/prompts/review/daily-review.prompt';
import { buildWeeklyReviewPrompt } from '../../../shared/prompts/review/weekly-review.prompt';
import { buildMonthlyReviewPrompt } from '../../../shared/prompts/review/monthly-review.prompt';
import { buildStrategicPrompt } from '../../../shared/prompts/strategic/strategic-coach.prompt';
import { buildChatPrompt } from '../../../shared/prompts/chat/chat.prompt';
import { buildGoalInsightPrompt } from '../../../shared/prompts/goal/goal-insight.prompt';
import { buildDashboardInsightPrompt } from '../../../shared/prompts/dashboard/dashboard-insight.prompt';
import { GoalsService } from '../../goals/service/goals.service';
import { AIRequestType } from '@prisma/client';
import { getDailyAiUsage } from './ai-usage';

const STRATEGIC_REQUIRED_DAYS = 30;
const MINUTE = 60_000;
/** How long an answer is reused while the user's data (its fingerprint) is unchanged. */
const CACHE_TTL_MS = {
  advice: 30 * MINUTE,
  strategic: 10 * MINUTE,
  dashboard: 2 * 60 * MINUTE,
  goal: 6 * 60 * MINUTE,
};

interface ResponseMeta {
  fallbackUsed: boolean;
  provider?: string;
  model?: string;
  durationMs?: number;
}

interface RunOptions {
  userId: string;
  requestType: AIRequestType;
  prompt: string;
  fallback: () => AIResponseStructure;
  /** true: over the daily limit is an error (explicit Coach requests). false: answer from data instead (insight cards). */
  enforceLimit: boolean;
  deadline?: number;
}

@Injectable()
export class AIService {
  private readonly logger = new Logger(AIService.name);
  private readonly cache = new Map<
    string,
    { expires: number; value: unknown }
  >();
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(
    private prisma: PrismaService,
    private contextService: AIContextService,
    private geminiService: GeminiService,
    private fallbackService: AIFallbackService,
    private parser: AIResponseParser,
    private configService: ConfigService,
    private goalsService: GoalsService,
  ) {}

  async getUsage(userId: string) {
    return getDailyAiUsage(this.prisma, userId);
  }

  private async checkRateLimit(userId: string) {
    const usage = await this.getUsage(userId);
    if (usage.count >= usage.limit) {
      throw new BadRequestException("You've reached today's AI limit.");
    }
  }

  private async logUsage(
    userId: string,
    requestType: AIRequestType,
    success: boolean,
  ) {
    try {
      await this.prisma.aIUsageLog.create({
        data: { userId, requestType, success },
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`Failed to write AI usage log: ${errMsg}`);
    }
  }

  private formatResponse(parsed: AIResponseStructure, meta: ResponseMeta) {
    return {
      ...parsed,
      metadata: { ...meta, generatedAt: new Date().toISOString() },
    };
  }

  /** Fingerprint of the data a prompt was built from; any new log or edit changes it. */
  private fingerprint(...parts: unknown[]) {
    return createHash('sha1')
      .update(JSON.stringify(parts))
      .digest('hex')
      .slice(0, 16);
  }

  /**
   * Shares one AI call between identical concurrent requests (e.g. a page mounting twice)
   * and reuses a real AI answer until the TTL ends or the data fingerprint changes.
   * Data-only fallbacks are not cached, so the next request tries the AI again.
   */
  private async memo<T extends { metadata: ResponseMeta }>(
    key: string,
    ttlMs: number,
    run: () => Promise<T>,
  ): Promise<T> {
    const now = Date.now();
    const hit = this.cache.get(key);
    if (hit && hit.expires > now) return hit.value as T;
    const pending = this.inFlight.get(key);
    if (pending) return pending as Promise<T>;

    const promise = run()
      .then((value) => {
        if (!value.metadata.fallbackUsed) {
          if (this.cache.size > 500) {
            for (const [k, v] of this.cache)
              if (v.expires <= now) this.cache.delete(k);
          }
          this.cache.set(key, { expires: Date.now() + ttlMs, value });
        }
        return value;
      })
      .finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, promise);
    return promise;
  }

  /** One AI call through the 3-key failover; any failure returns the data-driven answer. */
  private async runAI({
    userId,
    requestType,
    prompt,
    fallback,
    enforceLimit,
    deadline,
  }: RunOptions) {
    if (enforceLimit) {
      await this.checkRateLimit(userId);
    } else {
      const usage = await this.getUsage(userId);
      if (usage.count >= usage.limit)
        return this.formatResponse(fallback(), { fallbackUsed: true });
    }

    try {
      const generation = deadline === undefined
        ? await this.geminiService.generate(prompt)
        : await this.geminiService.generate(prompt, undefined, deadline);
      const parsed = this.parser.tryParse(generation.text);
      if (!parsed)
        throw new Error(`Unreadable JSON from ${generation.providerId}`);
      await this.logUsage(userId, requestType, true);
      return this.formatResponse(parsed, {
        fallbackUsed: false,
        provider: generation.providerId,
        model: generation.model,
        durationMs: generation.durationMs,
      });
    } catch (err) {
      this.logger.warn(
        `${requestType} answered from user data: ${err instanceof Error ? err.message : String(err)}`,
      );
      return this.formatResponse(fallback(), { fallbackUsed: true });
    }
  }

  async getMorningCoach(userId: string) {
    const context = await this.contextService.getMorningContext(userId);
    return this.memo(
      `morning:${userId}:${this.fingerprint(context)}`,
      CACHE_TTL_MS.advice,
      () =>
        this.runAI({
          userId,
          requestType: AIRequestType.MORNING_COACH,
          prompt: buildMorningPrompt(context),
          fallback: () =>
            this.fallbackService.fromCoachDigest(context, 'morning'),
          enforceLimit: true,
        }),
    );
  }

  async getDailyReviewCoach(userId: string) {
    const context = await this.contextService.getDailyReviewContext(userId);
    return this.memo(
      `review:${userId}:${this.fingerprint(context)}`,
      CACHE_TTL_MS.advice,
      () =>
        this.runAI({
          userId,
          requestType: AIRequestType.REVIEW_COACH,
          prompt: buildDailyReviewPrompt(context),
          fallback: () =>
            this.fallbackService.fromCoachDigest(context, 'review'),
          enforceLimit: true,
        }),
    );
  }

  async getWeeklyReviewCoach(userId: string) {
    const context = await this.contextService.getWeeklyReviewContext(userId);
    return this.memo(
      `weekly:${userId}:${this.fingerprint(context)}`,
      CACHE_TTL_MS.advice,
      () =>
        this.runAI({
          userId,
          requestType: AIRequestType.REVIEW_COACH,
          prompt: buildWeeklyReviewPrompt(context),
          fallback: () =>
            this.fallbackService.fromPeriodDigest(context, 'week'),
          enforceLimit: true,
        }),
    );
  }

  async getMonthlyReviewCoach(userId: string) {
    const context = await this.contextService.getMonthlyReviewContext(userId);
    return this.memo(
      `monthly:${userId}:${this.fingerprint(context)}`,
      CACHE_TTL_MS.advice,
      () =>
        this.runAI({
          userId,
          requestType: AIRequestType.REVIEW_COACH,
          prompt: buildMonthlyReviewPrompt(context),
          fallback: () =>
            this.fallbackService.fromPeriodDigest(context, 'month'),
          enforceLimit: true,
        }),
    );
  }

  /** Real AI coaching for the Dashboard card, grounded in today's data. */
  async getDashboardInsight(userId: string) {
    const context = await this.contextService.getCoachDigest(userId);
    return this.memo(
      `dashboard:${userId}:${this.fingerprint(context)}`,
      CACHE_TTL_MS.dashboard,
      () =>
        this.runAI({
          userId,
          requestType: AIRequestType.MORNING_COACH,
          prompt: buildDashboardInsightPrompt(context),
          fallback: () =>
            this.fallbackService.fromCoachDigest(context, 'dashboard'),
          enforceLimit: false,
        }),
    );
  }

  /** Real AI analysis of one goal: metric, pace, deadline, linked activities and deep work. */
  async getGoalInsight(userId: string, goalId: string) {
    const goal = await this.goalsService.findOne(userId, goalId);
    const facts = this.goalFacts(goal);
    return this.memo(
      `goal:${userId}:${goalId}:${this.fingerprint(facts)}`,
      CACHE_TTL_MS.goal,
      () =>
        this.runAI({
          userId,
          requestType: AIRequestType.STRATEGIC_COACH,
          prompt: buildGoalInsightPrompt(facts),
          fallback: () => this.fallbackService.forGoal(facts),
          enforceLimit: false,
        }),
    );
  }

  private goalFacts(
    goal: Awaited<ReturnType<GoalsService['findOne']>>,
  ): GoalInsightFacts {
    const now = Date.now();
    const since = now - 30 * 24 * 60 * MINUTE;
    const activities = goal.activities.filter(
      (a) => a.startedAt && a.startedAt.getTime() >= since,
    );
    const sessions = goal.deepWorkSessions.filter(
      (s) => s.startTime.getTime() >= since,
    );
    const lastWork = Math.max(
      0,
      ...goal.activities.map((a) => a.startedAt?.getTime() ?? 0),
      ...goal.deepWorkSessions.map((s) => s.startTime.getTime()),
    );
    const digest = describeGoal(goal);
    const remaining = goal.target - goal.currentValue;
    return {
      goal: digest,
      last30Days: {
        activityMinutes: activities.reduce(
          (sum, a) => sum + a.durationMinutes,
          0,
        ),
        activities: activities.length,
        deepWorkMinutes: sessions.reduce(
          (sum, s) => sum + s.durationMinutes,
          0,
        ),
        deepWorkSessions: sessions.length,
        daysSinceLastWork: lastWork
          ? Math.floor((now - lastWork) / (24 * 60 * MINUTE))
          : null,
      },
      weeklyRateNeeded:
        digest.daysLeft > 0 && digest.pace !== 'Completed'
          ? Math.round((Math.abs(remaining) / (digest.daysLeft / 7)) * 10) / 10
          : null,
      recentUpdates: goal.progressUpdates.slice(-5).map((u) => ({
        date: u.date.toISOString().slice(0, 10),
        value: Math.round(u.currentValue * 100) / 100,
      })),
    };
  }

  async getStrategicStatus(userId: string) {
    const loggedDays = await this.prisma.dailyLog.count({
      where: { userId, date: { lte: new Date() } },
    });
    return {
      eligible: loggedDays >= STRATEGIC_REQUIRED_DAYS,
      loggedDays,
      requiredDays: STRATEGIC_REQUIRED_DAYS,
      remainingDays: Math.max(0, STRATEGIC_REQUIRED_DAYS - loggedDays),
    };
  }

  async getStrategicCoach(userId: string, customQuestion?: string) {
    const status = await this.getStrategicStatus(userId);
    if (!status.eligible) {
      return {
        locked: true,
        status,
        summary: `Strategic Mode progress: ${status.loggedDays} of ${status.requiredDays} logged days.`,
        strengths: [],
        weaknesses: [],
        recommendations: [],
        priorityActions: [],
        motivationalMessage:
          'Save a Morning Check-in on more days to unlock analysis.',
      };
    }

    const context = await this.contextService.getStrategicContext(
      userId,
      STRATEGIC_REQUIRED_DAYS,
    );
    return this.memo(
      `strategic:${userId}:${this.fingerprint(context, customQuestion ?? '')}`,
      CACHE_TTL_MS.strategic,
      () =>
        this.runAI({
          userId,
          requestType: AIRequestType.STRATEGIC_COACH,
          prompt: buildStrategicPrompt(context, customQuestion),
          fallback: () =>
            this.fallbackService.fromCoachDigest(context, 'strategic'),
          enforceLimit: true,
        }),
    );
  }

  async getChatCoach(
    userId: string,
    message: string,
    history?: string[],
    chatId?: string,
  ) {
    const deadline = Date.now() + 3800;
    const [context] = await Promise.all([
      this.contextService.getChatContext(userId),
      chatId ? this.assertChatOwnership(userId, chatId) : undefined,
    ]);
    const response = await this.runAI({
      userId,
      requestType: AIRequestType.CHAT,
      prompt: buildChatPrompt(
        context,
        message,
        history ? history.slice(-12) : [],
      ),
      fallback: () => this.fallbackService.fromCoachDigest(context, 'chat'),
      enforceLimit: true,
      deadline,
    });

    if (chatId) {
      await this.prisma.$transaction([
        this.prisma.message.create({
          data: { chatId, role: 'user', content: message },
        }),
        this.prisma.message.create({
          data: { chatId, role: 'ai', content: response.summary },
        }),
        this.prisma.chat.update({
          where: { id: chatId },
          data: { updatedAt: new Date() },
        }),
      ]);
    }
    return response;
  }

  async getUserChats(userId: string) {
    return this.prisma.chat.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        title: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async createUserChat(userId: string, title?: string) {
    return this.prisma.chat.create({
      data: {
        userId,
        title: title || 'New AI Coach Session',
      },
    });
  }

  private async assertChatOwnership(userId: string, chatId: string) {
    const chat = await this.prisma.chat.findUnique({
      where: { id: chatId },
      select: { id: true, userId: true },
    });
    if (!chat) {
      throw new NotFoundException(`Chat with ID ${chatId} not found`);
    }
    if (chat.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }
    return chat;
  }

  async renameUserChat(userId: string, chatId: string, title: string) {
    await this.assertChatOwnership(userId, chatId);
    return this.prisma.chat.update({
      where: { id: chatId },
      data: { title },
    });
  }

  async deleteUserChat(userId: string, chatId: string) {
    await this.assertChatOwnership(userId, chatId);
    await this.prisma.chat.delete({
      where: { id: chatId },
    });
    return { success: true };
  }

  async getChatMessages(userId: string, chatId: string) {
    await this.assertChatOwnership(userId, chatId);

    return this.prisma.message.findMany({
      where: { chatId },
      orderBy: { createdAt: 'asc' },
    });
  }
}

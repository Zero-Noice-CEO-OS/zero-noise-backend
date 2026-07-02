import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../prisma/prisma.service';
import { AIContextService } from '../../../shared/services/ai-context.service';
import { GeminiService } from './gemini.service';
import { AIFallbackService } from '../../../shared/services/ai-fallback.service';
import {
  AIResponseParser,
  AIResponseStructure,
} from '../../../shared/parsers/ai-response.parser';
import { buildMorningPrompt } from '../../../shared/prompts/morning/morning-coach.prompt';
import { buildDailyReviewPrompt } from '../../../shared/prompts/review/daily-review.prompt';
import { buildWeeklyReviewPrompt } from '../../../shared/prompts/review/weekly-review.prompt';
import { buildMonthlyReviewPrompt } from '../../../shared/prompts/review/monthly-review.prompt';
import { buildStrategicPrompt } from '../../../shared/prompts/strategic/strategic-coach.prompt';
import { buildChatPrompt } from '../../../shared/prompts/chat/chat.prompt';
import { AIRequestType } from '@prisma/client';

@Injectable()
export class AIService {
  private readonly logger = new Logger(AIService.name);

  constructor(
    private prisma: PrismaService,
    private contextService: AIContextService,
    private geminiService: GeminiService,
    private fallbackService: AIFallbackService,
    private parser: AIResponseParser,
    private configService: ConfigService,
  ) {}

  private async logUsage(
    userId: string,
    requestType: AIRequestType,
    success: boolean,
  ) {
    try {
      await this.prisma.aIUsageLog.create({
        data: {
          userId,
          requestType,
          success,
        },
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`Failed to write AI usage log: ${errMsg}`);
    }
  }

  private formatResponse(parsed: AIResponseStructure, fallbackUsed: boolean) {
    return {
      ...parsed,
      metadata: {
        model:
          this.configService.get<string>('GEMINI_MODEL') || 'gemini-1.5-flash',
        provider: 'google',
        generatedAt: new Date().toISOString(),
        fallbackUsed,
      },
    };
  }

  async getMorningCoach(userId: string) {
    this.logger.log(`AI Request Started: Morning Coach for user ${userId}`);
    const requestType = AIRequestType.MORNING_COACH;
    const context = await this.contextService.getMorningContext(userId);
    const prompt = buildMorningPrompt(context);

    let rawText = '';
    let fallbackUsed = false;

    try {
      rawText = await this.geminiService.callGemini(prompt);
      await this.logUsage(userId, requestType, true);
      this.logger.log(`AI Request Completed: Morning Coach for user ${userId}`);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`API Failure: ${errMsg}. Invoking FallbackService.`);
      fallbackUsed = true;
      await this.logUsage(userId, requestType, false);
      const parsed = this.fallbackService.generateFallback(
        context,
        'MORNING_COACH',
      );
      return this.formatResponse(parsed, true);
    }

    const parsed = this.parser.parse(rawText);
    return this.formatResponse(parsed, fallbackUsed);
  }

  async getDailyReviewCoach(userId: string) {
    this.logger.log(
      `AI Request Started: Daily Review Coach for user ${userId}`,
    );
    const requestType = AIRequestType.REVIEW_COACH;
    const context = await this.contextService.getDailyReviewContext(userId);
    const prompt = buildDailyReviewPrompt(context);

    let rawText = '';
    let fallbackUsed = false;

    try {
      rawText = await this.geminiService.callGemini(prompt);
      await this.logUsage(userId, requestType, true);
      this.logger.log(
        `AI Request Completed: Daily Review Coach for user ${userId}`,
      );
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`API Failure: ${errMsg}. Invoking FallbackService.`);
      fallbackUsed = true;
      await this.logUsage(userId, requestType, false);
      const parsed = this.fallbackService.generateFallback(
        context,
        'DAILY_REVIEW_COACH',
      );
      return this.formatResponse(parsed, true);
    }

    const parsed = this.parser.parse(rawText);
    return this.formatResponse(parsed, fallbackUsed);
  }

  async getWeeklyReviewCoach(userId: string) {
    this.logger.log(`AI Request Started: Weekly Coach for user ${userId}`);
    const requestType = AIRequestType.REVIEW_COACH;
    const context = await this.contextService.getWeeklyReviewContext(userId);
    const prompt = buildWeeklyReviewPrompt(context);

    let rawText = '';
    let fallbackUsed = false;

    try {
      rawText = await this.geminiService.callGemini(prompt);
      await this.logUsage(userId, requestType, true);
      this.logger.log(`AI Request Completed: Weekly Coach for user ${userId}`);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`API Failure: ${errMsg}. Invoking FallbackService.`);
      fallbackUsed = true;
      await this.logUsage(userId, requestType, false);
      const parsed = this.fallbackService.generateFallback(
        context,
        'WEEKLY_REVIEW_COACH',
      );
      return this.formatResponse(parsed, true);
    }

    const parsed = this.parser.parse(rawText);
    return this.formatResponse(parsed, fallbackUsed);
  }

  async getMonthlyReviewCoach(userId: string) {
    this.logger.log(`AI Request Started: Monthly Coach for user ${userId}`);
    const requestType = AIRequestType.REVIEW_COACH;
    const context = await this.contextService.getMonthlyReviewContext(userId);
    const prompt = buildMonthlyReviewPrompt(context);

    let rawText = '';
    let fallbackUsed = false;

    try {
      rawText = await this.geminiService.callGemini(prompt);
      await this.logUsage(userId, requestType, true);
      this.logger.log(`AI Request Completed: Monthly Coach for user ${userId}`);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`API Failure: ${errMsg}. Invoking FallbackService.`);
      fallbackUsed = true;
      await this.logUsage(userId, requestType, false);
      const parsed = this.fallbackService.generateFallback(
        context,
        'MONTHLY_REVIEW_COACH',
      );
      return this.formatResponse(parsed, true);
    }

    const parsed = this.parser.parse(rawText);
    return this.formatResponse(parsed, fallbackUsed);
  }

  async getStrategicCoach(userId: string, customQuestion?: string) {
    this.logger.log(`AI Request Started: Strategic Coach for user ${userId}`);
    const requestType = AIRequestType.STRATEGIC_COACH;
    const context = await this.contextService.getStrategicContext(userId);
    const prompt = buildStrategicPrompt(context, customQuestion);

    let rawText = '';
    let fallbackUsed = false;

    try {
      rawText = await this.geminiService.callGemini(prompt);
      await this.logUsage(userId, requestType, true);
      this.logger.log(
        `AI Request Completed: Strategic Coach for user ${userId}`,
      );
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`API Failure: ${errMsg}. Invoking FallbackService.`);
      fallbackUsed = true;
      await this.logUsage(userId, requestType, false);
      const parsed = this.fallbackService.generateFallback(
        context,
        'STRATEGIC_COACH',
      );
      return this.formatResponse(parsed, true);
    }

    const parsed = this.parser.parse(rawText);
    return this.formatResponse(parsed, fallbackUsed);
  }

  async getChatCoach(userId: string, message: string, history?: string[]) {
    this.logger.log(`AI Request Started: Chat Coach for user ${userId}`);
    const requestType = AIRequestType.CHAT;
    const context = await this.contextService.getChatContext(userId);
    const prompt = buildChatPrompt(context, message, history);

    let rawText = '';
    let fallbackUsed = false;

    try {
      rawText = await this.geminiService.callGemini(prompt);
      await this.logUsage(userId, requestType, true);
      this.logger.log(`AI Request Completed: Chat Coach for user ${userId}`);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`API Failure: ${errMsg}. Invoking FallbackService.`);
      fallbackUsed = true;
      await this.logUsage(userId, requestType, false);
      const parsed = this.fallbackService.generateFallback(context, 'CHAT');
      return this.formatResponse(parsed, true);
    }

    const parsed = this.parser.parse(rawText);
    return this.formatResponse(parsed, fallbackUsed);
  }
}

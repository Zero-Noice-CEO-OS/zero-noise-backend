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
          this.configService.get<string>('GEMINI_MODEL') || 'gemini-3.1-flash-lite',
        provider: 'google',
        generatedAt: new Date().toISOString(),
        fallbackUsed,
      },
    };
  }

  private async handleFallback(err: any, context: any, requestType: AIRequestType, fallbackType: string) {
    const errMsg = err instanceof Error ? err.message : String(err);
    this.logger.error(`API Failure: ${errMsg}. Mapping fallback messages.`);
    
    let friendlySummary = "I am currently analyzing your performance metrics. Let me know if you would like to align on your morning focus priorities.";
    if (errMsg.includes('QUOTA_EXHAUSTED')) {
      friendlySummary = "I've reached today's AI usage limit. Please try again tomorrow.";
    } else if (errMsg.includes('TIMEOUT')) {
      friendlySummary = "I'm taking a little longer than usual to analyze. Please wait a moment.";
    }

    const parsed = this.fallbackService.generateFallback(context, fallbackType);
    parsed.summary = friendlySummary;
    return this.formatResponse(parsed, true);
  }

  async getMorningCoach(userId: string) {
    this.logger.log(`AI Request Started: Morning Coach for user ${userId}`);
    const requestType = AIRequestType.MORNING_COACH;
    const context = await this.contextService.getMorningContext(userId);
    const prompt = buildMorningPrompt(context);

    try {
      let rawText: string;
      try {
        rawText = await this.geminiService.callGemini(prompt);
      } catch (firstErr) {
        this.logger.warn(`First attempt failed: ${firstErr instanceof Error ? firstErr.message : String(firstErr)}. Retrying once...`);
        rawText = await this.geminiService.callGemini(prompt);
      }
      await this.logUsage(userId, requestType, true);
      const parsed = this.parser.parse(rawText);
      return this.formatResponse(parsed, false);
    } catch (err) {
      await this.logUsage(userId, requestType, false);
      return this.handleFallback(err, context, requestType, 'MORNING_COACH');
    }
  }

  async getDailyReviewCoach(userId: string) {
    this.logger.log(
      `AI Request Started: Daily Review Coach for user ${userId}`,
    );
    const requestType = AIRequestType.REVIEW_COACH;
    const context = await this.contextService.getDailyReviewContext(userId);
    const prompt = buildDailyReviewPrompt(context);

    try {
      let rawText: string;
      try {
        rawText = await this.geminiService.callGemini(prompt);
      } catch (firstErr) {
        this.logger.warn(`First attempt failed: ${firstErr instanceof Error ? firstErr.message : String(firstErr)}. Retrying once...`);
        rawText = await this.geminiService.callGemini(prompt);
      }
      await this.logUsage(userId, requestType, true);
      const parsed = this.parser.parse(rawText);
      return this.formatResponse(parsed, false);
    } catch (err) {
      await this.logUsage(userId, requestType, false);
      return this.handleFallback(err, context, requestType, 'DAILY_REVIEW_COACH');
    }
  }

  async getWeeklyReviewCoach(userId: string) {
    this.logger.log(`AI Request Started: Weekly Coach for user ${userId}`);
    const requestType = AIRequestType.REVIEW_COACH;
    const context = await this.contextService.getWeeklyReviewContext(userId);
    const prompt = buildWeeklyReviewPrompt(context);

    try {
      let rawText: string;
      try {
        rawText = await this.geminiService.callGemini(prompt);
      } catch (firstErr) {
        this.logger.warn(`First attempt failed: ${firstErr instanceof Error ? firstErr.message : String(firstErr)}. Retrying once...`);
        rawText = await this.geminiService.callGemini(prompt);
      }
      await this.logUsage(userId, requestType, true);
      const parsed = this.parser.parse(rawText);
      return this.formatResponse(parsed, false);
    } catch (err) {
      await this.logUsage(userId, requestType, false);
      return this.handleFallback(err, context, requestType, 'WEEKLY_REVIEW_COACH');
    }
  }

  async getMonthlyReviewCoach(userId: string) {
    this.logger.log(`AI Request Started: Monthly Coach for user ${userId}`);
    const requestType = AIRequestType.REVIEW_COACH;
    const context = await this.contextService.getMonthlyReviewContext(userId);
    const prompt = buildMonthlyReviewPrompt(context);

    try {
      let rawText: string;
      try {
        rawText = await this.geminiService.callGemini(prompt);
      } catch (firstErr) {
        this.logger.warn(`First attempt failed: ${firstErr instanceof Error ? firstErr.message : String(firstErr)}. Retrying once...`);
        rawText = await this.geminiService.callGemini(prompt);
      }
      await this.logUsage(userId, requestType, true);
      const parsed = this.parser.parse(rawText);
      return this.formatResponse(parsed, false);
    } catch (err) {
      await this.logUsage(userId, requestType, false);
      return this.handleFallback(err, context, requestType, 'MONTHLY_REVIEW_COACH');
    }
  }

  async getStrategicCoach(userId: string, customQuestion?: string) {
    this.logger.log(`AI Request Started: Strategic Coach for user ${userId}`);
    const requestType = AIRequestType.STRATEGIC_COACH;
    const context = await this.contextService.getStrategicContext(userId);
    const prompt = buildStrategicPrompt(context, customQuestion);

    try {
      const rawText = await this.geminiService.callGemini(prompt);
      await this.logUsage(userId, requestType, true);
      const parsed = this.parser.parse(rawText);
      return this.formatResponse(parsed, false);
    } catch (err) {
      await this.logUsage(userId, requestType, false);
      return this.handleFallback(err, context, requestType, 'STRATEGIC_COACH');
    }
  }

  async getChatCoach(userId: string, message: string, history?: string[], chatId?: string) {
    this.logger.log(`AI Request Started: Chat Coach for user ${userId}`);
    const requestType = AIRequestType.CHAT;
    const context = await this.contextService.getChatContext(userId);
    
    // Maintain only the last 12 turns to prevent tokens bloat and keep latency low
    const prunedHistory = history ? history.slice(-12) : [];
    const prompt = buildChatPrompt(context, message, prunedHistory);

    try {
      const rawText = await this.geminiService.callGemini(prompt);
      await this.logUsage(userId, requestType, true);
      const parsed = this.parser.parse(rawText);

      // Save messages in DB if chatId exists
      if (chatId) {
        await this.prisma.$transaction([
          this.prisma.message.create({
            data: { chatId, role: 'user', content: message },
          }),
          this.prisma.message.create({
            data: { chatId, role: 'ai', content: parsed.summary },
          }),
          this.prisma.chat.update({
            where: { id: chatId },
            data: { updatedAt: new Date() },
          }),
        ]);
      }

      return this.formatResponse(parsed, false);
    } catch (err) {
      await this.logUsage(userId, requestType, false);
      return this.handleFallback(err, context, requestType, 'CHAT');
    }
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

  async renameUserChat(userId: string, chatId: string, title: string) {
    return this.prisma.chat.update({
      where: { id: chatId, userId },
      data: { title },
    });
  }

  async deleteUserChat(userId: string, chatId: string) {
    await this.prisma.chat.delete({
      where: { id: chatId, userId },
    });
    return { success: true };
  }

  async getChatMessages(userId: string, chatId: string) {
    const chat = await this.prisma.chat.findUnique({
      where: { id: chatId, userId },
    });
    if (!chat) return [];

    return this.prisma.message.findMany({
      where: { chatId },
      orderBy: { createdAt: 'asc' },
    });
  }
}

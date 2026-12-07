import { Body, Controller, Post, Get, Patch, Delete, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { AIService } from '../service/ai.service';
import { MorningCoachDto } from '../dto/morning-coach.dto';
import { ReviewCoachDto } from '../dto/review-coach.dto';
import { StrategicCoachDto } from '../dto/strategic-coach.dto';
import { ChatDto } from '../dto/chat.dto';

@ApiTags('AI Coach')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('ai')
export class AIController {
  constructor(private readonly aiService: AIService) {}

  @Post('morning')
  @ApiOperation({ summary: 'Request morning alignment coach feedback' })
  @ApiResponse({ status: 200, description: 'Morning coach advice returned.' })
  async getMorningCoach(
    @CurrentUser('id') userId: string,
    @Body() dto: MorningCoachDto,
  ) {
    void dto;
    return this.aiService.getMorningCoach(userId);
  }

  @Post('review')
  @ApiOperation({ summary: 'Request daily review performance analysis' })
  @ApiResponse({ status: 200, description: 'Daily coach review returned.' })
  async getDailyReviewCoach(
    @CurrentUser('id') userId: string,
    @Body() dto: ReviewCoachDto,
  ) {
    void dto;
    return this.aiService.getDailyReviewCoach(userId);
  }

  @Post('weekly')
  @ApiOperation({ summary: 'Request weekly performance alignment analysis' })
  @ApiResponse({ status: 200, description: 'Weekly coach review returned.' })
  async getWeeklyReviewCoach(
    @CurrentUser('id') userId: string,
    @Body() dto: ReviewCoachDto,
  ) {
    void dto;
    return this.aiService.getWeeklyReviewCoach(userId);
  }

  @Post('monthly')
  @ApiOperation({ summary: 'Request monthly strategic alignment analysis' })
  @ApiResponse({ status: 200, description: 'Monthly coach review returned.' })
  async getMonthlyReviewCoach(
    @CurrentUser('id') userId: string,
    @Body() dto: ReviewCoachDto,
  ) {
    void dto;
    return this.aiService.getMonthlyReviewCoach(userId);
  }

  @Get('strategic/status')
  @ApiOperation({ summary: 'Get Strategic Mode unlock progress' })
  async getStrategicStatus(@CurrentUser('id') userId: string) {
    return this.aiService.getStrategicStatus(userId);
  }

  @Post('strategic')
  @ApiOperation({ summary: 'Request strategic guidance advice' })
  @ApiResponse({
    status: 200,
    description: 'Strategic coach recommendation returned.',
  })
  async getStrategicCoach(
    @CurrentUser('id') userId: string,
    @Body() dto: StrategicCoachDto,
  ) {
    return this.aiService.getStrategicCoach(userId, dto.customQuestion);
  }

  @Post('chat')
  @ApiOperation({ summary: 'Initiate interactive chat with AI Coach' })
  @ApiResponse({ status: 200, description: 'AI response returned.' })
  async getChatCoach(
    @CurrentUser('id') userId: string,
    @Body() dto: ChatDto,
  ) {
    return this.aiService.getChatCoach(userId, dto.message, dto.history, dto.chatId);
  }

  @Get('dashboard-insight')
  @ApiOperation({ summary: "AI Coach insight for the Dashboard, grounded in today's data" })
  async getDashboardInsight(@CurrentUser('id') userId: string) {
    return this.aiService.getDashboardInsight(userId);
  }

  @Get('goals/:id/insight')
  @ApiOperation({ summary: 'AI analysis of one goal: pace, deadline, linked work and next steps' })
  async getGoalInsight(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) goalId: string,
  ) {
    return this.aiService.getGoalInsight(userId, goalId);
  }

  @Get('usage')
  @ApiOperation({ summary: 'Get daily AI usage prompt count' })
  async getUsage(@CurrentUser('id') userId: string) {
    return this.aiService.getUsage(userId);
  }

  @Get('chats')
  @ApiOperation({ summary: 'Retrieve user chat sessions history list' })
  async getChats(@CurrentUser('id') userId: string) {
    return this.aiService.getUserChats(userId);
  }

  @Post('chats')
  @ApiOperation({ summary: 'Create a new blank chat session' })
  async createChat(
    @CurrentUser('id') userId: string,
    @Body('title') title?: string,
  ) {
    return this.aiService.createUserChat(userId, title);
  }

  @Patch('chats/:id')
  @ApiOperation({ summary: 'Rename an existing chat session title' })
  async renameChat(
    @CurrentUser('id') userId: string,
    @Param('id') chatId: string,
    @Body('title') title: string,
  ) {
    return this.aiService.renameUserChat(userId, chatId, title);
  }

  @Delete('chats/:id')
  @ApiOperation({ summary: 'Delete a chat session history permanently' })
  async deleteChat(
    @CurrentUser('id') userId: string,
    @Param('id') chatId: string,
  ) {
    return this.aiService.deleteUserChat(userId, chatId);
  }

  @Get('chats/:id/messages')
  @ApiOperation({ summary: 'Retrieve messages for a specific chat' })
  async getChatMessages(
    @CurrentUser('id') userId: string,
    @Param('id') chatId: string,
  ) {
    return this.aiService.getChatMessages(userId, chatId);
  }
}

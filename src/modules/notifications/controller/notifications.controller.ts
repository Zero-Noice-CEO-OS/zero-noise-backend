import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { NotificationDispatcherService } from '../service/notification-dispatcher.service';
import { NotificationQueryDto } from '../dto/notification-query.dto';
import { SendTestNotificationDto } from '../dto/send-test-notification.dto';

@ApiTags('Notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly dispatcher: NotificationDispatcherService) {}

  @Get('unread-count')
  @ApiOperation({ summary: 'Get total count of unread notifications' })
  @ApiResponse({ status: 200, description: 'Count retrieved.' })
  async getUnreadCount(@CurrentUser('id') userId: string) {
    return { count: await this.dispatcher.getUnreadCount(userId) };
  }

  @Patch('read-all')
  @ApiOperation({
    summary: 'Mark all unread notifications of the user as read',
  })
  @ApiResponse({ status: 200, description: 'Notifications marked as read.' })
  async markAllRead(@CurrentUser('id') userId: string) {
    return this.dispatcher.markAllRead(userId);
  }

  @Post('test')
  @ApiOperation({
    summary: 'Generate a test notification (Development / Admin only)',
  })
  @ApiResponse({
    status: 201,
    description: 'Test notification generated successfully.',
  })
  async sendTestNotification(
    @CurrentUser('id') userId: string,
    @CurrentUser('email') email: string,
    @Body() dto: SendTestNotificationDto,
  ) {
    // Basic Admin/Dev guard - allow if email is admin or environment is development
    if (process.env.NODE_ENV !== 'development' && !email.includes('admin')) {
      throw new UnauthorizedException(
        'Test endpoint is restricted to development or admin accounts',
      );
    }

    const testPayloadMap: Record<string, Record<string, any>> = {
      GoalCompleted: { goalTitle: 'Double Q3 Build share metrics' },
      GoalAtRisk: {
        goalTitle: 'Complete Backend API design',
        reason: 'Deadline is tomorrow and progress is at 10%',
      },
      DeepWorkReminder: { scheduledTime: '11:00 AM' },
      ReviewReady: { reviewType: 'Weekly' },
      AIInsight: { insightTopic: 'Optimize Learn activity allocations' },
      Generic: {
        title: 'Test Dispatcher Generic Alert',
        body: 'The dispatch event has triggered successfully.',
      },
    };

    const payload = testPayloadMap[dto.templateKey] || testPayloadMap.Generic;
    const success = await this.dispatcher.dispatch(
      userId,
      dto.templateKey,
      payload,
    );

    return { success };
  }

  @Get()
  @ApiOperation({
    summary: 'Get list of notifications with pagination filters',
  })
  @ApiResponse({ status: 200, description: 'Notifications retrieved.' })
  async findAll(
    @CurrentUser('id') userId: string,
    @Query() query: NotificationQueryDto,
  ) {
    return this.dispatcher.findAll(userId, query);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a single notification as read' })
  @ApiResponse({ status: 200, description: 'Notification updated.' })
  async markRead(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.dispatcher.markRead(userId, id);
  }
}

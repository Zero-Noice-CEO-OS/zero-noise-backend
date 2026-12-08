import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Delete,
  Sse,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Matches, IsString, MaxLength, IsBoolean, IsOptional } from 'class-validator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { NotificationDispatcherService } from '../service/notification-dispatcher.service';
import { NotificationQueryDto } from '../dto/notification-query.dto';
import { SendTestNotificationDto } from '../dto/send-test-notification.dto';
import { NotificationTemplateKey } from '../dto/create-notification.dto';
import { BrowserPushSubscriptionDto, PushEndpointDto, PushStatusDto } from '../dto/browser-push.dto';
import { PushProvider } from '../providers/push.provider';
import { NativePushProvider } from '../providers/native-push.provider';

class NativePushDto {
  @IsString()
  @MaxLength(128)
  @Matches(/^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]+\]$/)
  token: string;
}

class NotificationPreferencePatchDto {
  @IsOptional() @IsBoolean() morningReminder?: boolean;
  @IsOptional() @IsBoolean() eveningReminder?: boolean;
  @IsOptional() @IsBoolean() weeklyReminder?: boolean;
  @IsOptional() @IsBoolean() monthlyReminder?: boolean;
  @IsOptional() @IsBoolean() goalReminder?: boolean;
  @IsOptional() @IsBoolean() deepWorkReminder?: boolean;
}

@ApiTags('Notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly dispatcher: NotificationDispatcherService,
    private readonly push: PushProvider,
    private readonly nativePush: NativePushProvider,
  ) {}

  @Sse('events')
  events(@CurrentUser('id') userId: string) {
    return this.dispatcher.eventsForUser(userId);
  }

  @Post('native-push')
  subscribeNative(@CurrentUser('id') userId: string, @Body() dto: NativePushDto) {
    return this.nativePush.subscribe(userId, dto.token);
  }

  @Delete('native-push')
  unsubscribeNative(@CurrentUser('id') userId: string, @Body() dto: NativePushDto) {
    return this.nativePush.unsubscribe(userId, dto.token);
  }

  @Post('push/status')
  pushStatus(@CurrentUser('id') userId: string, @Body() dto?: PushStatusDto) {
    return this.push.status(userId, dto?.endpoint);
  }

  @Post('push')
  subscribeToPush(@CurrentUser('id') userId: string, @Body() dto: BrowserPushSubscriptionDto) {
    return this.push.subscribe(userId, dto);
  }

  @Delete('push')
  unsubscribeFromPush(@CurrentUser('id') userId: string, @Body() dto: PushEndpointDto) {
    return this.push.unsubscribe(userId, dto.endpoint);
  }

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
    summary: 'Send a test notification to the authenticated user',
  })
  @ApiResponse({
    status: 201,
    description: 'Test notification generated successfully.',
  })
  async sendTestNotification(
    @CurrentUser('id') userId: string,
    @Body() dto?: SendTestNotificationDto,
  ) {
    const testPayloadMap: Record<NotificationTemplateKey, Record<string, string>> = {
      GoalCompleted: { goalTitle: 'Double Q3 Build share metrics' },
      GoalAtRisk: {
        goalTitle: 'Complete Backend API design',
        reason: 'Deadline is tomorrow and progress is at 10%',
      },
      DeepWorkReminder: { scheduledTime: '11:00 AM' },
      ReviewReady: { reviewType: 'Weekly' },
      AIInsight: { insightTopic: 'Optimize Learn activity allocations' },
      Generic: {
        title: 'Test notification',
        body: 'Your notification bell is working.',
      },
    };

    const templateKey = dto?.templateKey ?? NotificationTemplateKey.Generic;
    return this.dispatcher.sendTest(userId, templateKey, testPayloadMap[templateKey]);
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

  @Get('preferences')
  @ApiOperation({ summary: 'Get granular notification preferences' })
  getPreferences(@CurrentUser('id') userId: string) {
    return this.dispatcher.getPreferences(userId);
  }

  @Patch('preferences')
  @ApiOperation({ summary: 'Update granular notification preferences' })
  updatePreferences(
    @CurrentUser('id') userId: string,
    @Body() dto: NotificationPreferencePatchDto,
  ) {
    return this.dispatcher.updatePreferences(userId, dto);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a single notification as read' })
  @ApiResponse({ status: 200, description: 'Notification updated.' })
  async markRead(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.dispatcher.markRead(userId, id);
  }
}

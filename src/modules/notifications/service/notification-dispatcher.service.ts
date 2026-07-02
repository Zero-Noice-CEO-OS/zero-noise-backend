import {
  Injectable,
  Logger,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { InAppProvider } from '../providers/in-app.provider';
import { EmailProvider } from '../providers/email.provider';
import { PushProvider } from '../providers/push.provider';
import { renderGenericTemplate } from '../templates/generic.template';
import { renderGoalCompletedTemplate } from '../templates/goal-completed.template';
import { renderGoalRiskTemplate } from '../templates/goal-risk.template';
import { renderDeepWorkReminderTemplate } from '../templates/deep-work-reminder.template';
import { renderReviewReadyTemplate } from '../templates/review-ready.template';
import { renderAiInsightTemplate } from '../templates/ai-insight.template';
import {
  getPaginationOptions,
  createPaginatedResponse,
} from '../../../shared/pagination/pagination.util';
import { NotificationQueryDto } from '../dto/notification-query.dto';

@Injectable()
export class NotificationDispatcherService {
  private readonly logger = new Logger(NotificationDispatcherService.name);

  constructor(
    private prisma: PrismaService,
    private inAppProvider: InAppProvider,
    private emailProvider: EmailProvider,
    private pushProvider: PushProvider,
  ) {}

  private renderTemplate(templateKey: string, data: Record<string, any>) {
    switch (templateKey) {
      case 'GoalCompleted':
        return renderGoalCompletedTemplate({
          goalTitle: String(data.goalTitle || ''),
        });
      case 'GoalAtRisk':
        return renderGoalRiskTemplate({
          goalTitle: String(data.goalTitle || ''),
          reason: String(data.reason || ''),
        });
      case 'DeepWorkReminder':
        return renderDeepWorkReminderTemplate({
          scheduledTime: String(data.scheduledTime || ''),
        });
      case 'ReviewReady':
        return renderReviewReadyTemplate({
          reviewType: String(data.reviewType || ''),
        });
      case 'AIInsight':
        return renderAiInsightTemplate({
          insightTopic: String(data.insightTopic || ''),
        });
      default:
        return renderGenericTemplate({
          title: String(data.title || 'Notification'),
          body: String(data.body || ''),
        });
    }
  }

  async dispatch(
    userId: string,
    templateKey: string,
    data: Record<string, any>,
  ): Promise<boolean> {
    const rendered = this.renderTemplate(templateKey, data);
    const { title, body, category } = rendered;

    this.logger.log(
      `Notification Created: template=${templateKey} user=${userId}`,
    );

    // Respect preferences from database
    let pref = await this.prisma.notificationPreference.findFirst({
      where: { userId },
    });
    if (!pref) {
      pref = await this.prisma.notificationPreference.create({
        data: { userId },
      });
    }

    let isEnabled = true;
    if (category === 'Goal') isEnabled = pref.goalReminder;
    else if (category === 'DeepWork') isEnabled = pref.deepWorkReminder;
    else if (category === 'Review') isEnabled = pref.weeklyReminder;
    else if (category === 'AI') isEnabled = pref.weeklyReminder;
    else if (category === 'Reminder') isEnabled = pref.eveningReminder;

    if (!isEnabled) {
      this.logger.log(
        `Notification skipped for user ${userId} because of preference config.`,
      );
      return false;
    }

    // Parallel multi-channel delivery
    const deliveryResults = await Promise.all([
      this.inAppProvider.deliver(userId, category, title, body),
      this.emailProvider.deliver(userId, category, title, body),
      this.pushProvider.deliver(userId, category, title, body),
    ]);

    const success = deliveryResults[0]; // In-app determines success
    if (success) {
      this.logger.log(`Notification Delivered: ${title} to user ${userId}`);
    } else {
      this.logger.error(`Notification Failed: ${title} for user ${userId}`);
    }

    return success;
  }

  async dispatchBulk(
    userIds: string[],
    templateKey: string,
    data: Record<string, any>,
  ): Promise<boolean[]> {
    this.logger.log(
      `Bulk Dispatching notification pattern ${templateKey} to ${userIds.length} users.`,
    );
    return Promise.all(
      userIds.map((uid) => this.dispatch(uid, templateKey, data)),
    );
  }

  async schedule(
    userId: string,
    templateKey: string,
    data: Record<string, any>,
    runAt: Date,
  ): Promise<void> {
    this.logger.log(
      `[Scheduled Dispatch Stub] Notification template ${templateKey} registered to run at ${runAt.toISOString()} for user ${userId}`,
    );
    await this.dispatch(userId, templateKey, data);
  }

  async markRead(userId: string, id: string) {
    const notification = await this.prisma.notification.findUnique({
      where: { id },
    });

    if (!notification) {
      throw new NotFoundException(`Notification with ID ${id} not found`);
    }

    if (notification.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const updated = await this.prisma.notification.update({
      where: { id },
      data: {
        status: 'READ',
        readAt: new Date(),
      },
    });

    this.logger.log(`Notification Read: ${id}`);
    return updated;
  }

  async markAllRead(userId: string) {
    const updated = await this.prisma.notification.updateMany({
      where: {
        userId,
        status: 'UNREAD',
      },
      data: {
        status: 'READ',
        readAt: new Date(),
      },
    });

    this.logger.log(`All Notifications Read for user: ${userId}`);
    return updated;
  }

  async getUnreadCount(userId: string): Promise<number> {
    return this.prisma.notification.count({
      where: {
        userId,
        status: 'UNREAD',
      },
    });
  }

  async findAll(userId: string, query: NotificationQueryDto) {
    const { skip, take, page, limit } = getPaginationOptions(query);

    const where: { userId: string; status?: 'UNREAD' | 'READ' } = { userId };
    if (query.status) {
      where.status = query.status;
    }

    const [data, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.notification.count({ where }),
    ]);

    return createPaginatedResponse(data, total, page, limit);
  }
}

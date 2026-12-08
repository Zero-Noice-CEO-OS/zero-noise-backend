import {
  Injectable,
  Logger,
  Optional,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { filter, map, merge, Subject, takeUntil, timer } from 'rxjs';
import { PrismaService } from '../../../prisma/prisma.service';
import { InAppProvider } from '../providers/in-app.provider';
import { EmailProvider } from '../providers/email.provider';
import { PushProvider } from '../providers/push.provider';
import { NativePushProvider } from '../providers/native-push.provider';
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
  private readonly changes = new Subject<string>();

  constructor(
    private prisma: PrismaService,
    private inAppProvider: InAppProvider,
    private emailProvider: EmailProvider,
    private pushProvider: PushProvider,
    @Optional() private nativePush?: NativePushProvider,
  ) {}

  eventsForUser(userId: string) {
    return merge(
      this.changes.pipe(filter((id) => id === userId)),
      timer(0, 25_000),
    ).pipe(map(() => ({ data: 'refresh' })), takeUntil(timer(60_000)));
  }

  async sendTest(userId: string, templateKey: string, data: Record<string, string>) {
    const { title, body, category } = this.renderTemplate(templateKey, data);
    if (!await this.inAppProvider.deliver(userId, category, title, body)) {
      throw new ServiceUnavailableException('Could not create the test notification. Try again.');
    }
    this.changes.next(userId);
    void this.pushProvider.deliver(userId, 'Test notification', 'Browser push reminders are working.', 'test-notification')
      .catch(() => this.logger.warn('Optional test browser push could not be delivered.'));
    void this.nativePush?.deliver(userId, { title, body, screen: 'notifications' });
    return { success: true };
  }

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
        const deepWork = renderDeepWorkReminderTemplate({
          scheduledTime: String(data.scheduledTime || ''),
        });
        return { ...deepWork, body: String(data.body || deepWork.body) };
      case 'ReviewReady':
        return renderReviewReadyTemplate({
          reviewType: String(data.reviewType || ''),
        });
      case 'AIInsight':
        return renderAiInsightTemplate({
          insightTopic: String(data.insightTopic || ''),
        });
      case 'MorningReminder':
      case 'EveningReminder':
        return {
          ...renderGenericTemplate({ title: String(data.title), body: String(data.body) }),
          category: 'Reminder',
        };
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
    deliveryKey?: string,
  ): Promise<boolean> {
    const rendered = this.renderTemplate(templateKey, data);
    const { title, body, category } = rendered;

    this.logger.log(
      `Notification Created: template=${templateKey} user=${userId}`,
    );

    const [pref, workspace] = await Promise.all([
      this.prisma.notificationPreference.findFirst({ where: { userId } }),
      this.prisma.userPreference.findUnique({ where: { userId } }),
    ]);
    const isReminder = category === 'DeepWork' || category === 'Reminder';
    const categoryEnabled = {
      Goal: pref?.goalReminder,
      DeepWork: pref?.deepWorkReminder,
      Review: pref?.weeklyReminder,
      AI: pref?.weeklyReminder,
      Reminder: templateKey === 'MorningReminder' ? pref?.morningReminder : pref?.eveningReminder,
    }[category as 'Goal' | 'DeepWork' | 'Review' | 'AI' | 'Reminder'];
    const isEnabled = categoryEnabled !== false && (isReminder
      ? workspace?.reminderEnabled !== false
      : workspace?.notificationEnabled !== false && (category !== 'AI' || workspace?.aiEnabled !== false));

    if (!isEnabled) {
      this.logger.log(
        `Notification skipped for user ${userId} because of preference config.`,
      );
      return false;
    }

    const success = await this.inAppProvider.deliver(userId, category, title, body, deliveryKey);
    if (success) {
      this.changes.next(userId);
      await Promise.all([
        this.emailProvider.deliver(userId, category, title, body),
        isReminder && deliveryKey ? this.pushProvider.deliver(userId, title, body, deliveryKey) : undefined,
        (isReminder || category === 'ALERT' || category === 'NUDGE' || category === 'SUMMARY')
          ? this.nativePush?.deliver(userId, { title, body, screen: 'notifications' })
          : undefined,
      ]);
      this.logger.log(`Notification Delivered: ${title} to user ${userId}`);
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

  async getPreferences(userId: string) {
    const existing = await this.prisma.notificationPreference.findFirst({ where: { userId } });
    if (existing) return existing;
    return this.prisma.notificationPreference.create({ data: { userId } });
  }

  async updatePreferences(
    userId: string,
    patch: Partial<{
      morningReminder: boolean;
      eveningReminder: boolean;
      weeklyReminder: boolean;
      monthlyReminder: boolean;
      goalReminder: boolean;
      deepWorkReminder: boolean;
    }>,
  ) {
    const existing = await this.getPreferences(userId);
    return this.prisma.notificationPreference.update({
      where: { id: existing.id },
      data: patch,
    });
  }
}

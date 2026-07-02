import { Injectable } from '@nestjs/common';
import { NotificationDispatcherService } from './notification-dispatcher.service';

@Injectable()
export class NotificationEventHooksService {
  constructor(private dispatcher: NotificationDispatcherService) {}

  async onGoalCompleted(userId: string, goalTitle: string) {
    await this.dispatcher.dispatch(userId, 'GoalCompleted', { goalTitle });
  }

  async onGoalAtRisk(userId: string, goalTitle: string, reason: string) {
    await this.dispatcher.dispatch(userId, 'GoalAtRisk', { goalTitle, reason });
  }

  async onReviewGenerated(userId: string, reviewType: string) {
    await this.dispatcher.dispatch(userId, 'ReviewReady', { reviewType });
  }

  async onDeepWorkCompleted(userId: string, scheduledTime: string) {
    await this.dispatcher.dispatch(userId, 'DeepWorkReminder', {
      scheduledTime,
    });
  }

  async onAIInsightGenerated(userId: string, insightTopic: string) {
    await this.dispatcher.dispatch(userId, 'AIInsight', { insightTopic });
  }
}

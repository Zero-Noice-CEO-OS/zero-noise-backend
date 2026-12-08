import { Module } from '@nestjs/common';
import { NotificationsController } from './controller/notifications.controller';
import { NotificationDispatcherService } from './service/notification-dispatcher.service';
import { NotificationEventHooksService } from './service/notification-event-hooks.service';
import { InAppProvider } from './providers/in-app.provider';
import { EmailProvider } from './providers/email.provider';
import { PushProvider } from './providers/push.provider';
import { NativePushProvider } from './providers/native-push.provider';
import { EmailNotificationService } from './service/email-notification.service';

@Module({
  controllers: [NotificationsController],
  providers: [
    NotificationDispatcherService,
    NotificationEventHooksService,
    InAppProvider,
    EmailProvider,
    PushProvider,
    NativePushProvider,
    EmailNotificationService,
  ],
  exports: [NotificationDispatcherService, NotificationEventHooksService, EmailNotificationService],
})
export class NotificationsModule {}

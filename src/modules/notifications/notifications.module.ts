import { Module } from '@nestjs/common';
import { NotificationsController } from './controller/notifications.controller';
import { NotificationDispatcherService } from './service/notification-dispatcher.service';
import { NotificationEventHooksService } from './service/notification-event-hooks.service';
import { InAppProvider } from './providers/in-app.provider';
import { EmailProvider } from './providers/email.provider';
import { PushProvider } from './providers/push.provider';

@Module({
  controllers: [NotificationsController],
  providers: [
    NotificationDispatcherService,
    NotificationEventHooksService,
    InAppProvider,
    EmailProvider,
    PushProvider,
  ],
  exports: [NotificationDispatcherService, NotificationEventHooksService],
})
export class NotificationsModule {}

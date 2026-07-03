import { Module, forwardRef } from '@nestjs/common';
import { UsersController } from './controller/users.controller';
import { SubscriptionController } from './controller/subscription.controller';
import { UsersService } from './service/users.service';
import { SubscriptionService } from './service/subscription.service';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [forwardRef(() => AuthModule), NotificationsModule],
  controllers: [UsersController, SubscriptionController],
  providers: [UsersService, SubscriptionService],
  exports: [UsersService, SubscriptionService],
})
export class UsersModule {}

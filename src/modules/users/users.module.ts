import { Module, forwardRef } from '@nestjs/common';
import { UsersController } from './controller/users.controller';
import { SubscriptionController } from './controller/subscription.controller';
import { UsersService } from './service/users.service';
import { SubscriptionService } from './service/subscription.service';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TeamBillingController } from './billing/team-billing.controller';
import { TeamBillingService } from './billing/team-billing.service';
import { RazorpayOrders } from './billing/razorpay-orders';

@Module({
  imports: [forwardRef(() => AuthModule), NotificationsModule],
  controllers: [UsersController, SubscriptionController, TeamBillingController],
  providers: [UsersService, SubscriptionService, TeamBillingService, RazorpayOrders],
  exports: [UsersService, SubscriptionService],
})
export class UsersModule {}

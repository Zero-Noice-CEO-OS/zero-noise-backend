import { Module } from '@nestjs/common';
import { JobsController } from './controller/jobs.controller';
import { JobsService } from './services/jobs.service';
import { JobsProcessor } from './processors/jobs.processor';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { AIModule } from '../ai/ai.module';

@Module({
  imports: [NotificationsModule, ReviewsModule, AIModule],
  controllers: [JobsController],
  providers: [JobsService, JobsProcessor],
  exports: [JobsService],
})
export class JobsModule {}

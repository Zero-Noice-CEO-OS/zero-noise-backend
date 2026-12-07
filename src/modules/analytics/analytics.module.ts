import { Module } from '@nestjs/common';
import { AnalyticsController } from './controller/analytics.controller';
import { AnalyticsService } from './service/analytics.service';
import { AnalyticsContextService } from '../../shared/services/analytics-context.service';
import { DashboardModule } from '../dashboard/dashboard.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { DeepWorkModule } from '../deep-work/deep-work.module';
import { SkillsModule } from '../skills/skills.module';

@Module({
  imports: [DashboardModule, ReviewsModule, DeepWorkModule, SkillsModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, AnalyticsContextService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}

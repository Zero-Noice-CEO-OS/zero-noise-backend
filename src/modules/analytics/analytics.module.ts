import { Module } from '@nestjs/common';
import { AnalyticsController } from './controller/analytics.controller';
import { AnalyticsService } from './service/analytics.service';
import { AnalyticsContextService } from '../../shared/services/analytics-context.service';
import { DashboardModule } from '../dashboard/dashboard.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { DeepWorkModule } from '../deep-work/deep-work.module';
import { SkillsModule } from '../skills/skills.module';
import { EnterpriseAnalyticsController } from './enterprise/enterprise-analytics.controller';
import { EnterpriseAnalyticsService } from './enterprise/enterprise-analytics.service';
import { CapabilityScoreCalculator } from '../../shared/calculators/capability/capability-score.calculator';

@Module({
  imports: [DashboardModule, ReviewsModule, DeepWorkModule, SkillsModule],
  controllers: [AnalyticsController, EnterpriseAnalyticsController],
  providers: [AnalyticsService, AnalyticsContextService, EnterpriseAnalyticsService, CapabilityScoreCalculator],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}

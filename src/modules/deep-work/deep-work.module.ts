import { Module } from '@nestjs/common';
import { DeepWorkController } from './controller/deep-work.controller';
import { DeepWorkService } from './service/deep-work.service';
import { DeepWorkScoreService } from './service/deep-work-score.service';
import { StreakService } from './service/streak.service';
import { DeepWorkAnalyticsService } from './service/deep-work-analytics.service';
import { ProductivityMetricsService } from '../../shared/services/productivity-metrics.service';
import { DailyLogsModule } from '../daily-logs/daily-logs.module';

@Module({
  imports: [DailyLogsModule],
  controllers: [DeepWorkController],
  providers: [
    DeepWorkService,
    DeepWorkScoreService,
    StreakService,
    DeepWorkAnalyticsService,
    ProductivityMetricsService,
  ],
  exports: [
    DeepWorkService,
    DeepWorkScoreService,
    StreakService,
    DeepWorkAnalyticsService,
    ProductivityMetricsService,
  ],
})
export class DeepWorkModule {}

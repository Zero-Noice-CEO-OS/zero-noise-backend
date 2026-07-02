import { Module } from '@nestjs/common';
import { ActivitiesController } from './controller/activities.controller';
import { ActivitiesService } from './service/activities.service';
import { DailyLogsModule } from '../daily-logs/daily-logs.module';

@Module({
  imports: [DailyLogsModule],
  controllers: [ActivitiesController],
  providers: [ActivitiesService],
  exports: [ActivitiesService],
})
export class ActivitiesModule {}

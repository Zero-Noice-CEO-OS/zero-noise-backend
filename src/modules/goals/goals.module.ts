import { Module } from '@nestjs/common';
import { GoalsController } from './controller/goals.controller';
import { GoalsService } from './service/goals.service';
import { GoalProgressCalculator } from '../../shared/calculators/goal-progress/goal-progress.calculator';
import { GoalRiskService } from './service/goal-risk.service';
import { DailyLogsModule } from '../daily-logs/daily-logs.module';

@Module({
  imports: [DailyLogsModule],
  controllers: [GoalsController],
  providers: [GoalsService, GoalProgressCalculator, GoalRiskService],
  exports: [GoalsService],
})
export class GoalsModule {}

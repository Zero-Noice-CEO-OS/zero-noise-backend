import { Module } from '@nestjs/common';
import { DailyLogsController } from './controller/daily-logs.controller';
import { DailyLogsService } from './service/daily-logs.service';
import { CeoScoreCalculator } from '../../shared/calculators/ceo-score/ceo-score.calculator';
import { EnergyScoreCalculator } from '../../shared/calculators/ceo-score/energy-score.calculator';
import { FocusScoreCalculator } from '../../shared/calculators/ceo-score/focus-score.calculator';
import { ExecutionScoreCalculator } from '../../shared/calculators/ceo-score/execution-score.calculator';
import { DeepWorkScoreCalculator } from '../../shared/calculators/ceo-score/deep-work-score.calculator';
import { CapabilityScoreCalculator } from '../../shared/calculators/ceo-score/capability-score.calculator';
import { LeadershipScoreCalculator } from '../../shared/calculators/ceo-score/leadership-score.calculator';
import { ReflectionScoreCalculator } from '../../shared/calculators/ceo-score/reflection-score.calculator';
import { DisciplineScoreCalculator } from '../../shared/calculators/ceo-score/discipline-score.calculator';

@Module({
  controllers: [DailyLogsController],
  providers: [
    DailyLogsService,
    CeoScoreCalculator,
    EnergyScoreCalculator,
    FocusScoreCalculator,
    ExecutionScoreCalculator,
    DeepWorkScoreCalculator,
    CapabilityScoreCalculator,
    LeadershipScoreCalculator,
    ReflectionScoreCalculator,
    DisciplineScoreCalculator,
  ],
  exports: [DailyLogsService, CeoScoreCalculator],
})
export class DailyLogsModule {}

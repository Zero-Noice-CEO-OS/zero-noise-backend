import { Module } from '@nestjs/common';
import { SkillsController } from './controller/skills.controller';
import { SkillsService } from './service/skills.service';
import { SkillTrendService } from './service/skill-trend.service';
import { SkillStreakService } from './service/skill-streak.service';
import { CapabilityScoreCalculator } from '../../shared/calculators/capability/capability-score.calculator';
import { CompoundIndexCalculator } from '../../shared/calculators/capability/compound-index.calculator';
import { DailyLogsModule } from '../daily-logs/daily-logs.module';
import { DeepWorkModule } from '../deep-work/deep-work.module';

@Module({
  imports: [DailyLogsModule, DeepWorkModule],
  controllers: [SkillsController],
  providers: [
    SkillsService,
    SkillTrendService,
    SkillStreakService,
    CapabilityScoreCalculator,
    CompoundIndexCalculator,
  ],
  exports: [SkillsService, SkillTrendService, SkillStreakService],
})
export class SkillsModule {}

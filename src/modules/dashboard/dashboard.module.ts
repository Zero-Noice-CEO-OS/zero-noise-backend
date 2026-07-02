import { Module } from '@nestjs/common';
import { DashboardController } from './controller/dashboard.controller';
import { DashboardService } from './service/dashboard.service';
import { DashboardContextService } from '../../shared/services/dashboard-context.service';
import { ReviewsModule } from '../reviews/reviews.module';
import { SkillsModule } from '../skills/skills.module';
import { DeepWorkModule } from '../deep-work/deep-work.module';

@Module({
  imports: [ReviewsModule, SkillsModule, DeepWorkModule],
  controllers: [DashboardController],
  providers: [DashboardService, DashboardContextService],
  exports: [DashboardService, DashboardContextService],
})
export class DashboardModule {}

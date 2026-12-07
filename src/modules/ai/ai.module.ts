import { Module } from '@nestjs/common';
import { AIController } from './controller/ai.controller';
import { AIService } from './service/ai.service';
import { GeminiService } from './service/gemini.service';
import { AIContextService } from '../../shared/services/ai-context.service';
import { AIFallbackService } from '../../shared/services/ai-fallback.service';
import { AIResponseParser } from '../../shared/parsers/ai-response.parser';
import { DashboardModule } from '../dashboard/dashboard.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { DeepWorkModule } from '../deep-work/deep-work.module';
import { GoalsModule } from '../goals/goals.module';

@Module({
  imports: [DashboardModule, ReviewsModule, DeepWorkModule, GoalsModule],
  controllers: [AIController],
  providers: [
    AIService,
    GeminiService,
    AIContextService,
    AIFallbackService,
    AIResponseParser,
  ],
  exports: [AIService, GeminiService],
})
export class AIModule {}

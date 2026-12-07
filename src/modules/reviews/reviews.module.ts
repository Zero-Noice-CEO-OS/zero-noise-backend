import { Module } from '@nestjs/common';
import { ReviewsController } from './controller/reviews.controller';
import { ReviewsService } from './service/reviews.service';
import { ReviewContextService } from '../../shared/services/review-context.service';
import { DeepWorkModule } from '../deep-work/deep-work.module';
import { GeminiService } from '../ai/service/gemini.service';
import { AIFallbackService } from '../../shared/services/ai-fallback.service';
import { AIResponseParser } from '../../shared/parsers/ai-response.parser';

@Module({
  imports: [DeepWorkModule],
  controllers: [ReviewsController],
  providers: [ReviewsService, ReviewContextService, GeminiService, AIFallbackService, AIResponseParser],
  exports: [ReviewsService, ReviewContextService],
})
export class ReviewsModule {}

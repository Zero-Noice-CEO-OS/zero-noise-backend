import { Module } from '@nestjs/common';
import { ReviewsController } from './controller/reviews.controller';
import { ReviewsService } from './service/reviews.service';
import { ReviewContextService } from '../../shared/services/review-context.service';
import { DeepWorkModule } from '../deep-work/deep-work.module';

@Module({
  imports: [DeepWorkModule],
  controllers: [ReviewsController],
  providers: [ReviewsService, ReviewContextService],
  exports: [ReviewsService, ReviewContextService],
})
export class ReviewsModule {}

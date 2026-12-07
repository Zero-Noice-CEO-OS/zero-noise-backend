import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { ReviewsService } from '../service/reviews.service';
import { GenerateReviewDto } from '../dto/generate-review.dto';
import { UpdateReviewDto } from '../dto/update-review.dto';
import { GetReviewsQueryDto } from '../dto/get-reviews-query.dto';
import { ReportExportQueryDto } from '../../../shared/reports/report-export.dto';
import { sendReport } from '../../../shared/reports/report-export';

@ApiTags('Reviews')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Post('generate')
  @ApiOperation({
    summary: 'Generate a new daily, weekly, or monthly performance review',
  })
  @ApiResponse({
    status: 201,
    description: 'Performance review generated successfully.',
  })
  async generate(
    @CurrentUser('id') userId: string,
    @Body() dto: GenerateReviewDto,
  ) {
    return this.reviewsService.generate(userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Get list of performance reviews with pagination' })
  @ApiResponse({
    status: 200,
    description: 'Performance reviews retrieved successfully.',
  })
  async findAll(
    @CurrentUser('id') userId: string,
    @Query() query: GetReviewsQueryDto,
  ) {
    return this.reviewsService.findAll(userId, query);
  }

  @Get(':id/export')
  @ApiOperation({ summary: 'Download a saved review as PDF, CSV, or JSON' })
  async exportReview(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Query() query: ReportExportQueryDto,
    @Res() response: Response,
  ) {
    const review = await this.reviewsService.findOne(userId, id);
    const date = review.date.toISOString().slice(0, 10);
    await sendReport(
      response,
      review,
      `${review.type} Performance Review · ${date}`,
      `zero-noise-${review.type.toLowerCase()}-review-${date}`,
      query.format,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get details of a performance review by ID' })
  @ApiResponse({
    status: 200,
    description: 'Review details retrieved successfully.',
  })
  async findOne(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.reviewsService.findOne(userId, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update personal notes or summary on a generated review',
  })
  @ApiResponse({
    status: 200,
    description: 'Review summary updated successfully.',
  })
  async update(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: UpdateReviewDto,
  ) {
    return this.reviewsService.update(userId, id, dto);
  }
}

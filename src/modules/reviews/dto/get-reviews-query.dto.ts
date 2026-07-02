import { IsEnum, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { ReviewType } from '@prisma/client';
import { PaginationParamsDto } from '../../../shared/pagination/pagination.util';

export class GetReviewsQueryDto extends PaginationParamsDto {
  @ApiProperty({ enum: ReviewType, required: false })
  @IsOptional()
  @IsEnum(ReviewType)
  type?: ReviewType;
}

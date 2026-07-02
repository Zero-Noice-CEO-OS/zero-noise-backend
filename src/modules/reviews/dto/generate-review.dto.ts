import { IsDateString, IsEnum, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { ReviewType } from '@prisma/client';

export class GenerateReviewDto {
  @ApiProperty({ enum: ReviewType, example: ReviewType.Daily })
  @IsNotEmpty()
  @IsEnum(ReviewType)
  type!: ReviewType;

  @ApiProperty({ example: '2026-07-02' })
  @IsNotEmpty()
  @IsDateString()
  date!: string;
}

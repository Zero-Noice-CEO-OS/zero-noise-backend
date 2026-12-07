import { IsDateString, IsEnum, IsNotEmpty, IsOptional, IsString, IsInt, Min, Max } from 'class-validator';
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

  // Reflection questions for Daily Review
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  wins?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  misses?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  achievement?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  challenge?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  lessons?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  tomorrowPriorities?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  quickNote?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  energy?: number;
}

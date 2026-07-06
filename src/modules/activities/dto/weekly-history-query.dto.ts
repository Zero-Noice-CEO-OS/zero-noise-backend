import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { ActivityCategory } from '@prisma/client';

export class WeeklyHistoryQueryDto {
  @ApiProperty({ enum: ActivityCategory, required: false })
  @IsOptional()
  @IsEnum(ActivityCategory)
  category?: ActivityCategory;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  goalId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  week?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  to?: string;
}

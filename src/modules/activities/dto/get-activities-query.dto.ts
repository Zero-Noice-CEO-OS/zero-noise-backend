import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { ActivityCategory } from '@prisma/client';
import { PaginationParamsDto } from '../../../shared/pagination/pagination.util';

export class GetActivitiesQueryDto extends PaginationParamsDto {
  @ApiProperty({ enum: ActivityCategory, required: false })
  @IsOptional()
  @IsEnum(ActivityCategory)
  category?: ActivityCategory;

  @ApiProperty({ required: false, example: '2026-07-01' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiProperty({ required: false, example: '2026-07-01' })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiProperty({ required: false, default: 'startedAt' })
  @IsOptional()
  @IsString()
  sortBy?: string = 'startedAt';

  @ApiProperty({ required: false, enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsEnum(['asc', 'desc'])
  order?: 'asc' | 'desc' = 'desc';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  searchQuery?: string;
}

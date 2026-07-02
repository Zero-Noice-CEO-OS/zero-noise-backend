import { IsEnum, IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { GoalLevel, GoalStatus } from '@prisma/client';
import { PaginationParamsDto } from '../../../shared/pagination/pagination.util';

export class GetGoalsQueryDto extends PaginationParamsDto {
  @ApiProperty({ enum: GoalStatus, required: false })
  @IsOptional()
  @IsEnum(GoalStatus)
  status?: GoalStatus;

  @ApiProperty({ enum: GoalLevel, required: false })
  @IsOptional()
  @IsEnum(GoalLevel)
  level?: GoalLevel;

  @ApiProperty({ required: false, default: 'createdAt' })
  @IsOptional()
  @IsString()
  sortBy?: string = 'createdAt';

  @ApiProperty({ required: false, enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsEnum(['asc', 'desc'])
  order?: 'asc' | 'desc' = 'desc';
}

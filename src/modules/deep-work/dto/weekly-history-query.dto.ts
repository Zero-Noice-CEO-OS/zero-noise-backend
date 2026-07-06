import { IsDateString, IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class DeepWorkWeeklyHistoryQueryDto {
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

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  minDuration?: string;
}

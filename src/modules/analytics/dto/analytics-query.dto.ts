import { IsDateString, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class AnalyticsQueryDto {
  @ApiProperty({ required: false, example: '2026-07-02' })
  @IsOptional()
  @IsDateString()
  date?: string;
}

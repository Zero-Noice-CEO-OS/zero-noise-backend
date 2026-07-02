import { IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class DashboardAnalyticsQueryDto {
  @ApiProperty({ required: false, example: 'ceoScore' })
  @IsOptional()
  @IsString()
  metric?: string;
}

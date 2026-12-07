import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

const EXPORT_FORMATS = ['pdf', 'csv', 'json'] as const;
export type ReportFormat = (typeof EXPORT_FORMATS)[number];

export class ReportExportQueryDto {
  @ApiPropertyOptional({ enum: EXPORT_FORMATS })
  @IsOptional()
  @IsIn(EXPORT_FORMATS)
  format?: ReportFormat;
}

import { IsDateString, IsEnum, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { DeepWorkStatus } from '@prisma/client';
import { PaginationParamsDto } from '../../../shared/pagination/pagination.util';

export class GetDeepWorkQueryDto extends PaginationParamsDto {
  @ApiProperty({ enum: DeepWorkStatus, required: false })
  @IsOptional()
  @IsEnum(DeepWorkStatus)
  status?: DeepWorkStatus;

  @ApiProperty({ required: false, example: '2026-07-01' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiProperty({ required: false, example: '2026-07-01' })
  @IsOptional()
  @IsDateString()
  to?: string;
}

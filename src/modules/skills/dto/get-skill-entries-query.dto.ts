import { IsEnum, IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { PaginationParamsDto } from '../../../shared/pagination/pagination.util';

export class GetSkillEntriesQueryDto extends PaginationParamsDto {
  @ApiProperty({ required: false, default: 'date' })
  @IsOptional()
  @IsString()
  sortBy?: string = 'date';

  @ApiProperty({ required: false, enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsEnum(['asc', 'desc'])
  order?: 'asc' | 'desc' = 'desc';
}

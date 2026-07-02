import { IsEnum, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { NotificationStatus } from '@prisma/client';
import { PaginationParamsDto } from '../../../shared/pagination/pagination.util';

export class NotificationQueryDto extends PaginationParamsDto {
  @ApiProperty({ enum: NotificationStatus, required: false })
  @IsOptional()
  @IsEnum(NotificationStatus)
  status?: NotificationStatus;
}

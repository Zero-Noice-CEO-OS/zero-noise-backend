import { OmitType, PartialType } from '@nestjs/swagger';
import { ActivityCategory } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';
import { CreateActivityDto } from './create-activity.dto';

export class UpdateActivityDto extends PartialType(OmitType(CreateActivityDto, ['category'])) {
  @IsOptional()
  @IsEnum(ActivityCategory)
  category?: ActivityCategory;
}

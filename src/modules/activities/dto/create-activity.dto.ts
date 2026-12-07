import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsUUID,
  Max,
  Min,
  IsDateString,
  ValidateIf,
  IsIn,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { ActivityCategory } from '@prisma/client';
import { ActivityTextDto } from './auto-categorize-activity.dto';

/**
 * Special value to trigger auto-categorization on the backend.
 */
export const ACTIVITY_CATEGORY_AUTO = 'AUTO' as const;

export class CreateActivityDto extends ActivityTextDto {
  @ApiProperty({
    required: false,
    enum: [...Object.values(ActivityCategory), ACTIVITY_CATEGORY_AUTO],
    example: ActivityCategory.Build,
    description:
      'Omit the category or use "AUTO" to classify the activity from its title and description.',
  })
  @IsOptional()
  @IsIn([...Object.values(ActivityCategory), ACTIVITY_CATEGORY_AUTO])
  category?: ActivityCategory | typeof ACTIVITY_CATEGORY_AUTO;

  @ApiProperty({ example: 45, minimum: 1 })
  @IsNotEmpty()
  @IsInt()
  @Min(1, { message: 'Duration must be greater than zero' })
  durationMinutes!: number;

  @ApiProperty({ example: 4, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  valueScore?: number;

  @ApiProperty({
    required: false,
    example: 'a0b1c2d3-e4f5-6789-abcd-ef0123456789',
  })
  @IsOptional()
  @ValidateIf((obj, val) => val !== null && val !== '')
  @IsUUID('4')
  goalId?: string | null;

  @ApiProperty({ required: false, example: '2026-07-01T09:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  startedAt?: string;

  @ApiProperty({ required: false, example: '2026-07-01T09:45:00.000Z' })
  @IsOptional()
  @IsDateString()
  endedAt?: string;
}

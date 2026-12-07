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

/** Activity Value Score scale (1-5): validation, defaults, suggestions and CEO score caps use it. */
export const VALUE_SCORE_MIN = 1;
export const VALUE_SCORE_MAX = 5;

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

  @ApiProperty({ example: 4, minimum: VALUE_SCORE_MIN, maximum: VALUE_SCORE_MAX })
  @IsOptional()
  @IsInt()
  @Min(VALUE_SCORE_MIN, { message: `Value score must be between ${VALUE_SCORE_MIN} and ${VALUE_SCORE_MAX}` })
  @Max(VALUE_SCORE_MAX, { message: `Value score must be between ${VALUE_SCORE_MIN} and ${VALUE_SCORE_MAX}` })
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

import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  IsDateString,
  ValidateIf,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { ActivityCategory } from '@prisma/client';

export class CreateActivityDto {
  @ApiProperty({ example: 'Writing API specs' })
  @IsNotEmpty()
  @IsString()
  title!: string;

  @ApiProperty({ enum: ActivityCategory, example: ActivityCategory.Build })
  @IsNotEmpty()
  @IsEnum(ActivityCategory)
  category!: ActivityCategory;

  @ApiProperty({ example: 45, minimum: 1 })
  @IsNotEmpty()
  @IsInt()
  @Min(1, { message: 'Duration must be greater than zero' })
  durationMinutes!: number;

  @ApiProperty({ example: 4, minimum: 1, maximum: 5 })
  @IsNotEmpty()
  @IsInt()
  @Min(1)
  @Max(5)
  valueScore!: number;

  @ApiProperty({
    required: false,
    example: 'a0b1c2d3-e4f5-6789-abcd-ef0123456789',
  })
  @IsOptional()
  @ValidateIf((obj, val) => val !== null && val !== '')
  @IsUUID('4')
  goalId?: string | null;

  @ApiProperty({ example: '2026-07-01T09:00:00.000Z' })
  @IsNotEmpty()
  @IsDateString()
  startedAt!: string;

  @ApiProperty({ example: '2026-07-01T09:45:00.000Z' })
  @IsNotEmpty()
  @IsDateString()
  endedAt!: string;
}

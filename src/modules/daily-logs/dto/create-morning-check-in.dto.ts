import {
  IsArray,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  ArrayMaxSize,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateMorningCheckInDto {
  @ApiProperty({ example: '2026-07-01' })
  @IsNotEmpty()
  @IsDateString()
  date!: string;

  @ApiProperty({ example: 8, minimum: 1, maximum: 10, required: false })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  energy?: number;

  @ApiProperty({
    example: ['Priority 1', 'Priority 2', 'Priority 3'],
    maxItems: 3,
  })
  @IsNotEmpty()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(3, { message: 'Maximum 3 priorities allowed' })
  topPriorities!: string[];

  @ApiProperty({ example: 'TypeScript Architecture' })
  @IsNotEmpty()
  @IsString()
  mainSkill!: string;

  @ApiProperty({ example: 'DB connection delays', required: false })
  @IsOptional()
  @IsString()
  risks?: string;
}

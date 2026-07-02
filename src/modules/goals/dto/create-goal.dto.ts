import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { GoalLevel } from '@prisma/client';

export class CreateGoalDto {
  @ApiProperty({ example: 'Increase ARR' })
  @IsNotEmpty()
  @IsString()
  title!: string;

  @ApiProperty({ enum: GoalLevel, example: GoalLevel.Quarterly })
  @IsNotEmpty()
  @IsEnum(GoalLevel)
  level!: GoalLevel;

  @ApiProperty({ example: 'ARR in USD' })
  @IsNotEmpty()
  @IsString()
  metric!: string;

  @ApiProperty({ example: 0 })
  @IsNotEmpty()
  @IsNumber()
  baseline!: number;

  @ApiProperty({ example: 1000000 })
  @IsNotEmpty()
  @IsNumber()
  target!: number;

  @ApiProperty({ example: '2026-12-31T23:59:59.000Z' })
  @IsNotEmpty()
  @IsDateString()
  deadline!: string;

  @ApiProperty({ required: false, example: 'Schedule strategic client calls' })
  @IsOptional()
  @IsString()
  nextAction?: string;
}

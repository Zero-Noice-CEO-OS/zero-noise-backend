import { IsNotEmpty, IsNumber } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class GoalProgressDto {
  @ApiProperty({ example: 450000 })
  @IsNotEmpty()
  @IsNumber()
  currentValue!: number;
}

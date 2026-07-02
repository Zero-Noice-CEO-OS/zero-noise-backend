import { PartialType, ApiProperty } from '@nestjs/swagger';
import { IsNumber, IsOptional } from 'class-validator';
import { CreateGoalDto } from './create-goal.dto';

export class UpdateGoalDto extends PartialType(CreateGoalDto) {
  @ApiProperty({ required: false, example: 450000 })
  @IsOptional()
  @IsNumber()
  currentValue?: number;
}

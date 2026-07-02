import { IsNotEmpty, IsNumber, IsString, Max, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateSkillDto {
  @ApiProperty({ example: 'TypeScript Coding' })
  @IsNotEmpty()
  @IsString()
  name!: string;

  @ApiProperty({ example: 3, minimum: 0, maximum: 10 })
  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  @Max(10)
  baselineScore!: number;
}

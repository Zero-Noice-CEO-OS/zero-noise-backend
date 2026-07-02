import { IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class StartDeepWorkSessionDto {
  @ApiProperty({
    required: false,
    example: 'a0b1c2d3-e4f5-6789-abcd-ef0123456789',
  })
  @IsOptional()
  @IsUUID('4')
  goalId?: string;

  @ApiProperty({ example: 60, minimum: 1 })
  @IsInt()
  @Min(1, { message: 'Planned duration must be greater than zero' })
  plannedDurationMinutes!: number;

  @ApiProperty({ required: false, example: 'Design auth APIs' })
  @IsOptional()
  @IsString()
  output?: string;
}

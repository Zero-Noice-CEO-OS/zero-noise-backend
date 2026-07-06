import { IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateDeepWorkSessionDto {
  @ApiProperty({ required: false, example: 'Finished authentication routes' })
  @IsOptional()
  @IsString()
  output?: string;

  @ApiProperty({
    required: false,
    example: 'a0b1c2d3-e4f5-6789-abcd-ef0123456789',
  })
  @IsOptional()
  @IsUUID('4')
  goalId?: string;

  @ApiProperty({ required: false, example: 45, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  plannedDurationMinutes?: number;

  @ApiProperty({ required: false, example: 2, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  interruptions?: number;
}

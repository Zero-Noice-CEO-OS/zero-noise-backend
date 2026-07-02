import { IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class PauseDeepWorkSessionDto {
  @ApiProperty({ required: false, example: 'Distraction by phone call' })
  @IsOptional()
  @IsString()
  reason?: string;
}

import { IsDateString, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class MorningCoachDto {
  @ApiProperty({ example: '2026-07-02' })
  @IsNotEmpty()
  @IsDateString()
  date!: string;
}

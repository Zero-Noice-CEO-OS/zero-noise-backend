import { IsDateString, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class SkillSummaryQueryDto {
  @ApiProperty({ example: '2026-07-01' })
  @IsNotEmpty()
  @IsDateString()
  from!: string;

  @ApiProperty({ example: '2026-07-02' })
  @IsNotEmpty()
  @IsDateString()
  to!: string;
}

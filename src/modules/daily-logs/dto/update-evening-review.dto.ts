import { IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateEveningReviewDto {
  @ApiProperty({ example: 'Completed NestJS modules setup', required: false })
  @IsOptional()
  @IsString()
  wins?: string;

  @ApiProperty({
    example: 'Stuck on Prisma v7 configurations',
    required: false,
  })
  @IsOptional()
  @IsString()
  misses?: string;

  @ApiProperty({
    example: 'Downgrade when v7 introduces heavy changes',
    required: false,
  })
  @IsOptional()
  @IsString()
  lessons?: string;

  @ApiProperty({
    example: 'Implement Activities module endpoints',
    required: false,
  })
  @IsOptional()
  @IsString()
  tomorrowPriorities?: string;
}

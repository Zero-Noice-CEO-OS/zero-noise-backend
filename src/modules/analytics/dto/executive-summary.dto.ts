import { ApiProperty } from '@nestjs/swagger';

export class ExecutiveSummaryDto {
  @ApiProperty({ example: 'Excellent' })
  overallPerformance!: string;

  @ApiProperty({
    example: ['Consistent execution aligned with morning checks.'],
  })
  topStrengths!: string[];

  @ApiProperty({ example: [] })
  topWeaknesses!: string[];

  @ApiProperty({ example: 85, type: Number, nullable: true })
  ceoScoreAverage!: number | null;

  @ApiProperty({ example: 'Good' })
  goalHealth!: string;

  @ApiProperty({ example: 'Good' })
  deepWorkHealth!: string;

  @ApiProperty({ example: 'Good' })
  capabilityHealth!: string;

  @ApiProperty({ example: true })
  aiReadiness!: boolean;
}

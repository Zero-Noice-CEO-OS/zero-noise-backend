import { ApiProperty } from '@nestjs/swagger';

export class DashboardSummaryDto {
  @ApiProperty({ example: 85 })
  currentCeoScore!: number;

  @ApiProperty({ example: 8 })
  energy!: number;

  @ApiProperty({ example: ['Priority 1'] })
  topPriorities!: string[];

  @ApiProperty({ example: 3 })
  todayActivitiesCount!: number;

  @ApiProperty({ example: 1 })
  todayDeepWorkSessionsCount!: number;

  @ApiProperty({ example: 5 })
  currentGoalsCount!: number;

  @ApiProperty({ example: 8.5 })
  currentCapability!: number;

  @ApiProperty({ example: 3 })
  currentStreak!: number;

  @ApiProperty({ example: 'Log completed.' })
  latestReview!: any;

  @ApiProperty({ example: true })
  aiReady!: boolean;
}

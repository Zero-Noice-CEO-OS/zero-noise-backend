import { Injectable } from '@nestjs/common';
import { ActivityCategory } from '@prisma/client';

@Injectable()
export class ExecutionScoreCalculator {
  calculate(
    activities: { category: ActivityCategory; valueScore: number }[],
  ): number {
    const executionCats: ActivityCategory[] = [
      ActivityCategory.Build,
      ActivityCategory.Sell,
      ActivityCategory.Lead,
    ];
    const score = activities
      .filter((a) => executionCats.includes(a.category))
      .reduce((sum, a) => sum + a.valueScore, 0);
    return Math.min(15, Math.max(0, score));
  }
}

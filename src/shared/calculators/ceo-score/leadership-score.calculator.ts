import { Injectable } from '@nestjs/common';
import { ActivityCategory } from '@prisma/client';

@Injectable()
export class LeadershipScoreCalculator {
  calculate(
    activities: { category: ActivityCategory; valueScore: number }[],
  ): number {
    const leadSellCats: ActivityCategory[] = [
      ActivityCategory.Lead,
      ActivityCategory.Sell,
    ];
    const score = activities
      .filter((a) => leadSellCats.includes(a.category))
      .reduce((sum, a) => sum + a.valueScore, 0);
    return Math.min(10, Math.max(0, score));
  }
}

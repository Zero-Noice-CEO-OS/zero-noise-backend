import { Injectable } from '@nestjs/common';

@Injectable()
export class FocusScoreCalculator {
  calculate(activities: { goalId: string | null }[]): number {
    if (activities.length === 0) return 0;
    const goalLinked = activities.filter((a) => a.goalId !== null).length;
    const score = (goalLinked / activities.length) * 15;
    return Math.min(15, Math.max(0, score));
  }
}

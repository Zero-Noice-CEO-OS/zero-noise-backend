import { Injectable } from '@nestjs/common';

@Injectable()
export class ReflectionScoreCalculator {
  calculate(params: {
    hasWins: boolean;
    hasMisses: boolean;
    hasLessons: boolean;
    hasTomorrowPriorities: boolean;
  }): number {
    let score = 0;
    if (params.hasWins) score += 2.5;
    if (params.hasMisses) score += 2.5;
    if (params.hasLessons) score += 2.5;
    if (params.hasTomorrowPriorities) score += 2.5;
    return score;
  }
}

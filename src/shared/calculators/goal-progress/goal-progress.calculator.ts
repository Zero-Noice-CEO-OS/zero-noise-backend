import { Injectable } from '@nestjs/common';

@Injectable()
export class GoalProgressCalculator {
  calculate(currentValue: number, baseline: number, target: number): number {
    const range = target - baseline;
    if (range === 0) {
      return currentValue >= target ? 100 : 0;
    }
    const rawProgress = ((currentValue - baseline) / range) * 100;
    return Math.min(100, Math.max(0, Math.round(rawProgress)));
  }
}

import { Injectable } from '@nestjs/common';

@Injectable()
export class DeepWorkScoreCalculator {
  /**
   * Deep Work (15): Sum of completed deep work session scores on that day, capped at 15.
   */
  calculate(sessions: { deepWorkScore: number | null }[]): number {
    const total = sessions.reduce((sum, s) => sum + (s.deepWorkScore ?? 0), 0);
    return Math.min(15, Math.max(0, total));
  }
}

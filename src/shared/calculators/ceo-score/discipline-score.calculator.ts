import { Injectable } from '@nestjs/common';

@Injectable()
export class DisciplineScoreCalculator {
  /**
   * Discipline Habits (10): Rewards daily execution discipline.
   * - Morning check-in with priorities set: +3
   * - Productive (non-Waste) activity or completed deep work session: +3
   * - Skill practice entry logged: +2
   * - Zero Waste activities logged on an active day: +2
   */
  calculate(params?: {
    hasMorningCheckIn: boolean;
    activities: { category: string }[];
    completedSessionsCount: number;
    skillEntriesCount: number;
  }): number {
    if (!params) return 0;

    let score = 0;
    if (params.hasMorningCheckIn) score += 3;

    const hasProductiveActivity = params.activities.some(
      (a) => a.category !== 'Waste',
    );
    if (hasProductiveActivity || params.completedSessionsCount > 0) {
      score += 3;
    }

    if (params.skillEntriesCount > 0) {
      score += 2;
    }

    const hasWaste = params.activities.some((a) => a.category === 'Waste');
    if (!hasWaste && (params.activities.length > 0 || params.completedSessionsCount > 0)) {
      score += 2;
    }

    return Math.min(10, Math.max(0, score));
  }
}

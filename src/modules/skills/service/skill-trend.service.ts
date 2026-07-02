import { Injectable } from '@nestjs/common';

@Injectable()
export class SkillTrendService {
  /**
   * Compares the average capability score of the last 5 entries against the previous 5 entries.
   * If entries are insufficient (fewer than 2 entries overall), returns 'Stable'.
   * If there are between 2 and 9 entries, it splits them in half to compare.
   * Assumes the scores array is sorted newest to oldest.
   */
  calculateTrend(scores: number[]): 'Improving' | 'Stable' | 'Declining' {
    if (scores.length < 2) {
      return 'Stable';
    }

    let lastGroup: number[];
    let prevGroup: number[];

    if (scores.length >= 10) {
      lastGroup = scores.slice(0, 5);
      prevGroup = scores.slice(5, 10);
    } else {
      const half = Math.floor(scores.length / 2);
      lastGroup = scores.slice(0, half);
      prevGroup = scores.slice(half);
    }

    const lastAvg = lastGroup.reduce((sum, s) => sum + s, 0) / lastGroup.length;
    const prevAvg = prevGroup.reduce((sum, s) => sum + s, 0) / prevGroup.length;

    const diff = lastAvg - prevAvg;
    if (diff > 0.05) {
      return 'Improving';
    } else if (diff < -0.05) {
      return 'Declining';
    } else {
      return 'Stable';
    }
  }
}

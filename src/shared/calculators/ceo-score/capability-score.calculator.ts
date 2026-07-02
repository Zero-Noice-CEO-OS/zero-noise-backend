import { Injectable } from '@nestjs/common';

@Injectable()
export class CapabilityScoreCalculator {
  /**
   * Capability Practice (15): Based on the average capability score of skill entries logged on that day.
   * We average the attributes (speed, quality, consistency, depth, retention, application, confidence)
   * which range from 0-10, and scale the result to the 15-point maximum:
   * (Average Score / 10) * 15.
   */
  calculate(
    entries: {
      speed: number;
      quality: number;
      consistency: number;
      depth: number;
      retention: number;
      application: number;
      confidence: number;
    }[],
  ): number {
    if (entries.length === 0) return 0;

    let totalScoreSum = 0;
    entries.forEach((e) => {
      const sum =
        e.speed +
        e.quality +
        e.consistency +
        e.depth +
        e.retention +
        e.application +
        e.confidence;
      totalScoreSum += sum / 7;
    });

    const averageScore = totalScoreSum / entries.length;
    const scaledScore = (averageScore / 10) * 15;
    return Math.min(15, Math.max(0, scaledScore));
  }
}

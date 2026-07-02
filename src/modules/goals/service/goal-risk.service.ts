import { Injectable } from '@nestjs/common';

@Injectable()
export class GoalRiskService {
  /**
   * Evaluates the risk status of a goal.
   * Expected Progress = (Time Elapsed / Total Time Window) * 100
   * If actual progress is 15% or more behind expected progress, return "At Risk".
   * If progress is >= 100%, return "Completed".
   * Otherwise, return "On Track".
   */
  evaluateRisk(
    createdAt: Date,
    deadline: Date,
    progress: number,
  ): 'At Risk' | 'On Track' | 'Completed' {
    if (progress >= 100) {
      return 'Completed';
    }

    const now = new Date();
    const totalDuration = deadline.getTime() - createdAt.getTime();

    if (totalDuration <= 0) {
      return progress >= 100 ? 'Completed' : 'At Risk';
    }

    const elapsed = now.getTime() - createdAt.getTime();

    // Clamp elapsed between 0 and totalDuration
    const clampedElapsed = Math.min(totalDuration, Math.max(0, elapsed));

    const expectedProgress = (clampedElapsed / totalDuration) * 100;
    const diff = expectedProgress - progress;

    if (diff >= 15) {
      return 'At Risk';
    }

    return 'On Track';
  }
}

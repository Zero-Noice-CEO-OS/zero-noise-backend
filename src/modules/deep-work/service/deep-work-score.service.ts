import { Injectable } from '@nestjs/common';

@Injectable()
export class DeepWorkScoreService {
  calculateScore(durationMinutes: number, interruptions: number): number {
    let baseScore = 0;
    if (durationMinutes < 25) {
      baseScore = 0;
    } else if (durationMinutes >= 25 && durationMinutes < 50) {
      baseScore = 5;
    } else if (durationMinutes >= 50 && durationMinutes < 90) {
      baseScore = 10;
    } else {
      baseScore = 15;
    }

    const finalScore = baseScore - interruptions;
    return Math.min(15, Math.max(0, finalScore));
  }
}

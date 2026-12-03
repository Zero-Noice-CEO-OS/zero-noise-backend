import { Injectable } from '@nestjs/common';

@Injectable()
export class CapabilityScoreCalculator {
  /**
   * PRD Capability Score: Weighted average of speed, quality, consistency, retention, application.
   */
  calculate(params: {
    speed: number;
    quality: number;
    consistency: number;
    depth?: number;
    retention: number;
    application: number;
    confidence?: number;
  }): number {
    const weighted =
      params.speed * 0.15 +
      params.quality * 0.25 +
      params.consistency * 0.25 +
      params.retention * 0.15 +
      params.application * 0.2;
    return Math.round(weighted * 100) / 100;
  }
}

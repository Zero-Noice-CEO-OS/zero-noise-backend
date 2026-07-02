import { Injectable } from '@nestjs/common';

@Injectable()
export class CapabilityScoreCalculator {
  calculate(params: {
    speed: number;
    quality: number;
    consistency: number;
    depth: number;
    retention: number;
    application: number;
    confidence: number;
  }): number {
    const sum =
      params.speed +
      params.quality +
      params.consistency +
      params.depth +
      params.retention +
      params.application +
      params.confidence;
    const average = sum / 7;
    return Math.round(average * 100) / 100;
  }
}

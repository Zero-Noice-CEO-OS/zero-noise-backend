import { Injectable } from '@nestjs/common';

@Injectable()
export class EnergyScoreCalculator {
  calculate(energy: number): number {
    return Math.min(10, Math.max(0, energy));
  }
}

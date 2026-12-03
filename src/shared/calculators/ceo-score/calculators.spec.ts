import { DisciplineScoreCalculator } from './discipline-score.calculator';
import { CapabilityScoreCalculator } from '../capability/capability-score.calculator';

describe('Scoring Calculators', () => {
  describe('DisciplineScoreCalculator', () => {
    const calc = new DisciplineScoreCalculator();

    it('returns 0 when no params provided', () => {
      expect(calc.calculate()).toBe(0);
    });

    it('awards 10 points for full discipline without waste', () => {
      expect(
        calc.calculate({
          hasMorningCheckIn: true,
          activities: [{ category: 'Build' }],
          completedSessionsCount: 1,
          skillEntriesCount: 1,
        }),
      ).toBe(10);
    });

    it('deducts noise bonus when Waste activity is logged', () => {
      expect(
        calc.calculate({
          hasMorningCheckIn: true,
          activities: [{ category: 'Build' }, { category: 'Waste' }],
          completedSessionsCount: 1,
          skillEntriesCount: 1,
        }),
      ).toBe(8);
    });
  });

  describe('CapabilityScoreCalculator', () => {
    const calc = new CapabilityScoreCalculator();

    it('computes weighted average of speed, quality, consistency, retention, application', () => {
      const score = calc.calculate({
        speed: 6,
        quality: 8,
        consistency: 10,
        depth: 2,
        retention: 6,
        application: 8,
        confidence: 2,
      });
      // 6*0.15 + 8*0.25 + 10*0.25 + 6*0.15 + 8*0.20 = 0.9 + 2.0 + 2.5 + 0.9 + 1.6 = 7.9
      expect(score).toBe(7.9);
    });
  });
});

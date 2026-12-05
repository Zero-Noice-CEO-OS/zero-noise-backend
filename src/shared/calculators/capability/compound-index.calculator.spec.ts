import { CompoundIndexCalculator } from './compound-index.calculator';

/**
 * Helper: create a SkillEntryLike for a given date (YYYY-MM-DD) and scores.
 * Scores are on a 0-10 scale.
 */
function entry(
  skillId: string,
  date: string,
  scores: Partial<{
    speed: number;
    quality: number;
    consistency: number;
    depth: number;
    retention: number;
    application: number;
    confidence: number;
  }> = {},
) {
  const base = { speed: 5, quality: 5, consistency: 5, depth: 5, retention: 5, application: 5, confidence: 5 };
  return {
    id: `${skillId}-${date}`,
    skillId,
    date,
    ...base,
    ...scores,
  };
}

/** Minimal skill shape. */
function skill(id: string, name: string, baselineScore = 5.0, currentScore = 5.0) {
  return { id, name, baselineScore, currentScore };
}

describe('CompoundIndexCalculator', () => {
  const calc = new CompoundIndexCalculator();
  const today = new Date('2026-12-05T10:00:00Z');

  // Window dates relative to today (2026-12-05):
  //   current window: [2026-11-29 .. 2026-12-05]
  //   previous window: [2026-11-22 .. 2026-11-28]
  const currentWindowDates = [
    '2026-11-29',
    '2026-11-30',
    '2026-12-01',
    '2026-12-02',
    '2026-12-03',
    '2026-12-04',
    '2026-12-05',
  ];
  const previousWindowDates = [
    '2026-11-22',
    '2026-11-23',
    '2026-11-24',
    '2026-11-25',
    '2026-11-26',
    '2026-11-27',
    '2026-11-28',
  ];

  describe('capabilityScore', () => {
    it('computes weighted average matching CapabilityScoreCalculator', () => {
      // speed*0.15 + quality*0.25 + consistency*0.25 + retention*0.15 + application*0.2
      const e = entry('s1', '2026-12-01', {
        speed: 6,
        quality: 8,
        consistency: 10,
        retention: 6,
        application: 8,
      });
      expect(calc.capabilityScore(e)).toBe(7.9);
    });

    it('ignores depth and confidence in the core score', () => {
      const e1 = entry('s1', '2026-12-01', { speed: 5, quality: 5, consistency: 5, retention: 5, application: 5 });
      const e2 = entry('s1', '2026-12-01', { speed: 5, quality: 5, consistency: 5, depth: 10, retention: 5, application: 5, confidence: 10 });
      expect(calc.capabilityScore(e1)).toBe(calc.capabilityScore(e2));
    });
  });

  describe('positive 7-day compounding improvement', () => {
    it('returns Compounding status with positive compoundIndex when current window > previous window', () => {
      const skillId = 'skill-A';
      const s = skill(skillId, 'Public Speaking', 5.0, 7.0);

      // Previous window: all entries score ~5.0 capability (baseline)
      const prevEntries = previousWindowDates.map((d) =>
        entry(skillId, d, { speed: 5, quality: 5, consistency: 5, retention: 5, application: 5 }),
      );
      // Current window: all entries score ~8.0 capability
      const currEntries = currentWindowDates.map((d) =>
        entry(skillId, d, { speed: 8, quality: 9, consistency: 9, retention: 8, application: 8 }),
      );

      const result = calc.calculate({ entries: [...prevEntries, ...currEntries], prioritySkills: [s], today });

      expect(result.compoundingStatus).toBe('Compounding');
      expect(result.compoundIndex).toBeGreaterThan(0);
      expect(result.current7DayAvg).toBeGreaterThan(result.previous7DayAvg ?? 0);
      expect(result.prioritySkillsBreakdown).toHaveLength(1);
      const breakdown = result.prioritySkillsBreakdown[0];
      expect(breakdown.entriesInCurrentWindow).toBe(7);
      expect(breakdown.entriesInPreviousWindow).toBe(7);
      expect(breakdown.usedBaselineFallback).toBe(false);
      expect(breakdown.percentageDelta).toBeGreaterThan(0);
    });

    it('produces a 7-day daily breakdown with one point per day', () => {
      const skillId = 'skill-A';
      const s = skill(skillId, 'Public Speaking');
      const entries = currentWindowDates.map((d) => entry(skillId, d));
      const result = calc.calculate({ entries, prioritySkills: [s], today });
      expect(result.dailyBreakdown).toHaveLength(7);
      expect(result.dailyBreakdown.map((p) => p.date)).toEqual(currentWindowDates);
    });
  });

  describe('negative / regressing 7-day window', () => {
    it('returns Regressing status with negative compoundIndex when current window < previous window', () => {
      const skillId = 'skill-B';
      const s = skill(skillId, 'Negotiation', 6.0, 4.0);

      // Previous window: high scores (~8)
      const prevEntries = previousWindowDates.map((d) =>
        entry(skillId, d, { speed: 9, quality: 9, consistency: 9, retention: 8, application: 9 }),
      );
      // Current window: low scores (~4)
      const currEntries = currentWindowDates.map((d) =>
        entry(skillId, d, { speed: 3, quality: 4, consistency: 4, retention: 4, application: 4 }),
      );

      const result = calc.calculate({ entries: [...prevEntries, ...currEntries], prioritySkills: [s], today });

      expect(result.compoundingStatus).toBe('Regressing');
      expect(result.compoundIndex).toBeLessThan(0);
      expect(result.current7DayAvg).toBeLessThan(result.previous7DayAvg ?? 0);
      const breakdown = result.prioritySkillsBreakdown[0];
      expect(breakdown.percentageDelta).toBeLessThan(0);
    });
  });

  describe('baseline fallback when previous window has no entries', () => {
    it('falls back to skill.baselineScore for previous window comparison', () => {
      const skillId = 'skill-C';
      const baseline = 4.0;
      const s = skill(skillId, 'Leadership', baseline, 6.0);

      // Only current window entries exist, scoring ~7 capability
      const currEntries = currentWindowDates.map((d) =>
        entry(skillId, d, { speed: 7, quality: 8, consistency: 8, retention: 7, application: 7 }),
      );

      const result = calc.calculate({ entries: currEntries, prioritySkills: [s], today });

      expect(result.compoundingStatus).toBe('Compounding');
      const breakdown = result.prioritySkillsBreakdown[0];
      expect(breakdown.usedBaselineFallback).toBe(true);
      expect(breakdown.entriesInPreviousWindow).toBe(0);
      expect(breakdown.previous7DayAvg).toBe(baseline);
      expect(breakdown.current7DayAvg).toBeGreaterThan(baseline);
      expect(breakdown.percentageDelta).toBeGreaterThan(0);
    });

    it('uses baseline fallback and reports Flat when current window equals baseline', () => {
      const skillId = 'skill-C2';
      const baseline = 5.0;
      const s = skill(skillId, 'Writing', baseline, baseline);

      // Current window entries scoring exactly baseline capability
      const currEntries = currentWindowDates.map((d) =>
        entry(skillId, d, { speed: 5, quality: 5, consistency: 5, retention: 5, application: 5 }),
      );

      const result = calc.calculate({ entries: currEntries, prioritySkills: [s], today });

      const breakdown = result.prioritySkillsBreakdown[0];
      expect(breakdown.usedBaselineFallback).toBe(true);
      expect(breakdown.previous7DayAvg).toBe(baseline);
      expect(breakdown.current7DayAvg).toBe(baseline);
      // Within noise band -> Flat
      expect(result.compoundingStatus).toBe('Flat');
      expect(Math.abs(result.compoundIndex)).toBeLessThanOrEqual(0.5);
    });
  });

  describe('empty data (0 entries)', () => {
    it('returns Flat status with zero averages and null previous average', () => {
      const skillId = 'skill-D';
      const s = skill(skillId, 'Strategy', 5.0, 5.0);

      const result = calc.calculate({ entries: [], prioritySkills: [s], today });

      expect(result.compoundingStatus).toBe('Flat');
      expect(result.compoundIndex).toBe(0);
      expect(result.current7DayAvg).toBe(0);
      expect(result.previous7DayAvg).toBeNull();
      expect(result.prioritySkillsBreakdown).toHaveLength(1);
      const breakdown = result.prioritySkillsBreakdown[0];
      expect(breakdown.current7DayAvg).toBe(0);
      expect(breakdown.entriesInCurrentWindow).toBe(0);
      expect(breakdown.entriesInPreviousWindow).toBe(0);
      expect(breakdown.usedBaselineFallback).toBe(true);
      // No current data -> percentageDelta stays 0 even with baseline fallback
      expect(result.compoundIndex).toBe(0);
    });

    it('handles multiple priority skills with no entries gracefully', () => {
      const skills = [
        skill('s1', 'Reading', 5.0, 5.0),
        skill('s2', 'Speaking', 6.0, 6.0),
      ];
      const result = calc.calculate({ entries: [], prioritySkills: skills, today });
      expect(result.prioritySkillsBreakdown).toHaveLength(2);
      expect(result.compoundingStatus).toBe('Flat');
      expect(result.current7DayAvg).toBe(0);
    });
  });

  describe('edge cases', () => {
    it('handles entries only in previous window (current empty)', () => {
      const skillId = 'skill-E';
      const baseline = 5.0;
      const s = skill(skillId, 'Focus', baseline, 5.0);

      const prevEntries = previousWindowDates.map((d) =>
        entry(skillId, d, { speed: 8, quality: 8, consistency: 8, retention: 8, application: 8 }),
      );

      const result = calc.calculate({ entries: prevEntries, prioritySkills: [s], today });

      // Current window empty -> current avg 0, previous avg from entries (~8)
      expect(result.current7DayAvg).toBe(0);
      expect(result.previous7DayAvg).toBeGreaterThan(0);
      expect(result.compoundingStatus).toBe('Regressing');
      expect(result.compoundIndex).toBeLessThan(0);
    });

    it('handles entries outside both windows (ignored)', () => {
      const skillId = 'skill-F';
      const s = skill(skillId, 'Delegation', 5.0, 5.0);
      const oldEntries = ['2026-10-01', '2026-10-15', '2026-11-01'].map((d) => entry(skillId, d));

      const result = calc.calculate({ entries: oldEntries, prioritySkills: [s], today });

      expect(result.current7DayAvg).toBe(0);
      expect(result.previous7DayAvg).toBeNull();
      expect(result.compoundingStatus).toBe('Flat');
      expect(result.prioritySkillsBreakdown[0].entriesInCurrentWindow).toBe(0);
      expect(result.prioritySkillsBreakdown[0].entriesInPreviousWindow).toBe(0);
    });

    it('only counts priority skills, ignoring non-priority entries', () => {
      const priorityId = 'priority-1';
      const otherId = 'other-1';
      const s = skill(priorityId, 'Priority Skill', 5.0, 5.0);

      const priorityEntries = currentWindowDates.map((d) =>
        entry(priorityId, d, { speed: 9, quality: 9, consistency: 9, retention: 9, application: 9 }),
      );
      const otherEntries = currentWindowDates.map((d) =>
        entry(otherId, d, { speed: 1, quality: 1, consistency: 1, retention: 1, application: 1 }),
      );

      const result = calc.calculate({ entries: [...priorityEntries, ...otherEntries], prioritySkills: [s], today });

      // Only priority skill counted -> current avg should be high (~8.5)
      expect(result.current7DayAvg).toBeGreaterThan(8);
      expect(result.prioritySkillsBreakdown).toHaveLength(1);
    });

    it('accepts Date objects for entry dates', () => {
      const skillId = 'skill-G';
      const s = skill(skillId, 'Planning', 5.0, 5.0);
      const dateObjs = currentWindowDates.map((d) => entry(skillId, new Date(d + 'T08:00:00Z')));
      const result = calc.calculate({ entries: dateObjs, prioritySkills: [s], today });
      expect(result.current7DayAvg).toBeGreaterThan(0);
    });
  });
});

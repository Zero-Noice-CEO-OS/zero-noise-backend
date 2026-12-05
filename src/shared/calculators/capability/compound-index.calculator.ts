import { Injectable } from '@nestjs/common';

/**
 * CompoundingStatus reflects the direction of 7-day rolling capability improvement.
 * - Compounding: current 7-day avg is meaningfully above previous window (or baseline fallback).
 * - Flat: within the noise band (±0.5%).
 * - Regressing: current 7-day avg is meaningfully below previous window.
 */
export type CompoundingStatus = 'Compounding' | 'Flat' | 'Regressing';

/** Minimal shape of a SkillEntry needed for compound index calculation. */
export interface SkillEntryLike {
  id?: string;
  skillId: string;
  date: Date | string;
  speed: number;
  quality: number;
  consistency: number;
  depth: number;
  retention: number;
  application: number;
  confidence: number;
}

/** Minimal shape of a Skill needed for baseline fallback. */
export interface SkillLike {
  id: string;
  name: string;
  baselineScore: number;
  currentScore: number;
}

/** Per-skill 7-day compound breakdown. */
export interface SkillCompoundBreakdown {
  skillId: string;
  skillName: string;
  current7DayAvg: number;
  previous7DayAvg: number | null;
  baselineScore: number;
  delta: number;
  percentageDelta: number;
  entriesInCurrentWindow: number;
  entriesInPreviousWindow: number;
  usedBaselineFallback: boolean;
}

/** Daily score point for sparkline rendering (last 7 days). */
export interface DailyScorePoint {
  date: string; // YYYY-MM-DD
  score: number;
}

/** Full compound index result returned by the calculator. */
export interface CompoundIndexResult {
  /** Overall 7-day rolling % improvement across priority skills. */
  compoundIndex: number;
  /** Alias for compoundIndex (explicit naming for API consumers). */
  percentageDelta: number;
  /** Overall previous 7-day window average capability score. */
  previous7DayAvg: number | null;
  /** Overall current 7-day window average capability score. */
  current7DayAvg: number;
  /** Directional status of the compound trend. */
  compoundingStatus: CompoundingStatus;
  /** Per-skill breakdown for priority skills. */
  prioritySkillsBreakdown: SkillCompoundBreakdown[];
  /** Last 7 days of daily average capability scores (for sparkline). */
  dailyBreakdown: DailyScorePoint[];
}

/**
 * CompoundIndexCalculator implements PRD Section 8:
 * "7-day rolling improvement across priority skills".
 *
 * It compares the current 7-day rolling window average capability score against
 * the previous 7-day rolling window average, producing a percentage improvement
 * (compoundIndex) and a directional status. When no entries exist in the previous
 * window, it falls back to the skill's baselineScore for comparison.
 *
 * The calculator is pure: it receives entry/skill data and a reference date,
 * making it trivially unit-testable without a database.
 */
@Injectable()
export class CompoundIndexCalculator {
  /** Window size in days (current and previous are both 7 days). */
  private readonly windowDays = 7;
  /** Noise band (percentage points) below which change is considered "Flat". */
  private readonly flatBand = 0.5;

  /**
   * Computes the capability score for a single entry using the same weighted
   * formula as CapabilityScoreCalculator:
   *   speed*0.15 + quality*0.25 + consistency*0.25 + retention*0.15 + application*0.2
   * depth and confidence are treated as contextual signals and excluded from the
   * core capability score to remain consistent with the canonical calculator.
   */
  capabilityScore(entry: SkillEntryLike): number {
    const weighted =
      entry.speed * 0.15 +
      entry.quality * 0.25 +
      entry.consistency * 0.25 +
      entry.retention * 0.15 +
      entry.application * 0.2;
    return Math.round(weighted * 100) / 100;
  }

  /** Normalizes a date to a UTC midnight Date (day granularity). */
  private normalizeDate(d: Date | string): Date {
    const date = typeof d === 'string' ? new Date(d) : d;
    return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  }

  /** Formats a Date to a YYYY-MM-DD string (UTC). */
  private toIsoDay(d: Date): string {
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  /** Subtracts N days from a UTC-normalized Date (returns a new Date). */
  private subDays(d: Date, n: number): Date {
    const copy = new Date(d.getTime());
    copy.setUTCDate(copy.getUTCDate() - n);
    return copy;
  }

  /**
   * Calculates the compound index across priority skills.
   *
   * @param params.entries        All skill entries for the user (or a subset).
   * @param params.prioritySkills Priority skills (from DailyLog.mainSkill + active Skills).
   * @param params.today          Reference "today" date (defaults to new Date()).
   * @returns                     Compound index result.
   */
  calculate(params: {
    entries: SkillEntryLike[];
    prioritySkills: SkillLike[];
    today?: Date | string;
  }): CompoundIndexResult {
    const { entries, prioritySkills } = params;
    const today = this.normalizeDate(params.today ?? new Date());

    // Window boundaries (inclusive):
    //   current: [today-6d .. today]
    //   previous: [today-13d .. today-7d]
    const currentStart = this.subDays(today, 6);
    const currentEnd = today;
    const prevStart = this.subDays(today, 13);
    const prevEnd = this.subDays(today, 7);

    const inWindow = (entryDate: Date, start: Date, end: Date): boolean => {
      const t = entryDate.getTime();
      return t >= start.getTime() && t <= end.getTime();
    };

    // Build daily breakdown for last 7 days (all priority-skill entries).
    const dailyMap = new Map<string, number[]>();
    for (let i = 6; i >= 0; i--) {
      const day = this.toIsoDay(this.subDays(today, i));
      dailyMap.set(day, []);
    }

    // Group entries by skillId for priority skills only.
    const entriesBySkill = new Map<string, SkillEntryLike[]>();
    for (const skill of prioritySkills) {
      entriesBySkill.set(skill.id, []);
    }

    for (const entry of entries) {
      const norm = this.normalizeDate(entry.date);
      const dayKey = this.toIsoDay(norm);

      // Populate daily breakdown if within last 7 days.
      if (dailyMap.has(dayKey)) {
        dailyMap.get(dayKey)!.push(this.capabilityScore(entry));
      }

      // Populate per-skill buckets for priority skills.
      const bucket = entriesBySkill.get(entry.skillId);
      if (bucket) {
        bucket.push(entry);
      }
    }

    const dailyBreakdown: DailyScorePoint[] = [];
    for (const [day, scores] of dailyMap) {
      const avg = scores.length > 0
        ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100
        : 0;
      dailyBreakdown.push({ date: day, score: avg });
    }

    // Per-skill breakdown.
    const prioritySkillsBreakdown: SkillCompoundBreakdown[] = [];
    const currentAverages: number[] = [];
    const previousAverages: number[] = [];

    for (const skill of prioritySkills) {
      const skillEntries = entriesBySkill.get(skill.id) ?? [];
      const currentEntries = skillEntries.filter((e) =>
        inWindow(this.normalizeDate(e.date), currentStart, currentEnd),
      );
      const previousEntries = skillEntries.filter((e) =>
        inWindow(this.normalizeDate(e.date), prevStart, prevEnd),
      );

      const current7DayAvg =
        currentEntries.length > 0
          ? Math.round(
              (currentEntries.reduce((s, e) => s + this.capabilityScore(e), 0) /
                currentEntries.length) *
                100,
            ) / 100
          : 0;

      const usedBaselineFallback = previousEntries.length === 0;
      const previous7DayAvg =
        previousEntries.length > 0
          ? Math.round(
              (previousEntries.reduce((s, e) => s + this.capabilityScore(e), 0) /
                previousEntries.length) *
                100,
            ) / 100
          : skill.baselineScore;

      const delta = current7DayAvg - previous7DayAvg;
      const percentageDelta =
        previous7DayAvg !== 0
          ? Math.round((delta / previous7DayAvg) * 10000) / 100
          : current7DayAvg > 0
            ? 100
            : 0;

      currentAverages.push(current7DayAvg);
      previousAverages.push(
        previousEntries.length > 0 ? previous7DayAvg : previous7DayAvg,
      );

      prioritySkillsBreakdown.push({
        skillId: skill.id,
        skillName: skill.name,
        current7DayAvg,
        previous7DayAvg: previousEntries.length > 0 ? previous7DayAvg : skill.baselineScore,
        baselineScore: skill.baselineScore,
        delta: Math.round(delta * 100) / 100,
        percentageDelta,
        entriesInCurrentWindow: currentEntries.length,
        entriesInPreviousWindow: previousEntries.length,
        usedBaselineFallback,
      });
    }

    // Aggregate overall averages across priority skills.
    const current7DayAvgOverall =
      currentAverages.length > 0
        ? Math.round(
            (currentAverages.reduce((a, b) => a + b, 0) / currentAverages.length) * 100,
          ) / 100
        : 0;

    const previous7DayAvgOverall =
      previousAverages.length > 0
        ? Math.round(
            (previousAverages.reduce((a, b) => a + b, 0) / previousAverages.length) * 100,
          ) / 100
        : null;

    const hasCurrentData = current7DayAvgOverall > 0;
    const overallDelta =
      previous7DayAvgOverall !== null
        ? current7DayAvgOverall - previous7DayAvgOverall
        : hasCurrentData
          ? current7DayAvgOverall - 0
          : 0;

    const overallPercentageDelta =
      previous7DayAvgOverall !== null && previous7DayAvgOverall !== 0
        ? Math.round((overallDelta / previous7DayAvgOverall) * 10000) / 100
        : hasCurrentData
          ? 100
          : 0;

    const compoundIndex = overallPercentageDelta;

    // Determine status.
    let compoundingStatus: CompoundingStatus;
    if (!hasCurrentData && previous7DayAvgOverall === null) {
      compoundingStatus = 'Flat';
    } else if (overallPercentageDelta > this.flatBand) {
      compoundingStatus = 'Compounding';
    } else if (overallPercentageDelta < -this.flatBand) {
      compoundingStatus = 'Regressing';
    } else {
      compoundingStatus = 'Flat';
    }

    return {
      compoundIndex,
      percentageDelta: compoundIndex,
      previous7DayAvg: previous7DayAvgOverall,
      current7DayAvg: current7DayAvgOverall,
      compoundingStatus,
      prioritySkillsBreakdown,
      dailyBreakdown,
    };
  }
}

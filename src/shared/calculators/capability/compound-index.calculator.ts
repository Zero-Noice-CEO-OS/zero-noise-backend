import { Injectable } from '@nestjs/common';
import { CapabilityScoreCalculator } from './capability-score.calculator';

export type CompoundingStatus = 'Compounding' | 'Flat' | 'Regressing';
export type ComparisonSource = 'previous' | 'baseline' | 'mixed' | null;

export interface SkillEntryLike {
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

export interface PrioritySkill {
  id: string;
  name: string;
  baselineScore: number;
}

export interface SkillCompoundBreakdown {
  skillId: string;
  skillName: string;
  current7DayAvg: number;
  previous7DayAvg: number | null;
  baselineScore: number;
  delta: number;
  percentageDelta: number | null;
  entriesInCurrentWindow: number;
  entriesInPreviousWindow: number;
  usedBaselineFallback: boolean;
}

const WINDOW_DAYS = 7;
const DAY_MS = 86_400_000;
const FLAT_BAND = 0.5;

export function utcSkillDay(date: Date | string): Date {
  const value = typeof date === 'string' ? new Date(date) : date;
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

export function getCompoundWindow(date: Date | string) {
  const today = utcSkillDay(date);
  return {
    today,
    start: new Date(today.getTime() - (2 * WINDOW_DAYS - 1) * DAY_MS),
  };
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function round(value: number): number {
  return Math.round(value * 100) / 100 || 0;
}

function percentageChange(delta: number, comparison: number | null): number | null {
  if (comparison === null || delta === 0) return 0;
  return comparison === 0 ? null : round((delta / comparison) * 100);
}

@Injectable()
export class CompoundIndexCalculator {
  constructor(private readonly capabilityCalculator: CapabilityScoreCalculator) {}

  capabilityScore(entry: SkillEntryLike): number {
    return this.capabilityCalculator.calculate(entry);
  }

  calculate({
    entries,
    prioritySkills,
    today = new Date(),
  }: {
    entries: SkillEntryLike[];
    prioritySkills: PrioritySkill[];
    today?: Date | string;
  }) {
    const { start } = getCompoundWindow(today);
    const entriesBySkill = new Map(
      prioritySkills.map((skill) => [skill.id, new Map<number, number[]>()]),
    );

    for (const entry of entries) {
      const skillDays = entriesBySkill.get(entry.skillId);
      if (!skillDays) continue;
      const day = (utcSkillDay(entry.date).getTime() - start.getTime()) / DAY_MS;
      if (!(day >= 0 && day < 2 * WINDOW_DAYS)) continue;

      const dayScores = skillDays.get(day) ?? [];
      dayScores.push(this.capabilityScore(entry));
      skillDays.set(day, dayScores);
    }

    const chartScores = Array.from({ length: WINDOW_DAYS }, () => [] as number[]);
    const currentAverages: number[] = [];
    const comparisonAverages: number[] = [];
    const previousAverages: number[] = [];
    const comparisonSources = new Set<'previous' | 'baseline'>();

    const prioritySkillsBreakdown: SkillCompoundBreakdown[] = prioritySkills.map((skill) => {
      const currentDays: number[] = [];
      const previousDays: number[] = [];
      let entriesInCurrentWindow = 0;
      let entriesInPreviousWindow = 0;

      for (const [day, scores] of entriesBySkill.get(skill.id) ?? []) {
        const dailyScore = average(scores)!;
        if (day < WINDOW_DAYS) {
          previousDays.push(dailyScore);
          entriesInPreviousWindow += scores.length;
        } else {
          currentDays.push(dailyScore);
          entriesInCurrentWindow += scores.length;
          chartScores[day - WINDOW_DAYS].push(dailyScore);
        }
      }

      const current = average(currentDays);
      const previous = average(previousDays);
      const comparison = previous ?? (current !== null ? skill.baselineScore : null);
      if (previous !== null) previousAverages.push(previous);
      if (current !== null) {
        currentAverages.push(current);
        comparisonAverages.push(previous ?? skill.baselineScore);
        comparisonSources.add(previous === null ? 'baseline' : 'previous');
      }

      const delta = current !== null && comparison !== null ? current - comparison : 0;
      return {
        skillId: skill.id,
        skillName: skill.name,
        current7DayAvg: round(current ?? 0),
        previous7DayAvg: comparison === null ? null : round(comparison),
        baselineScore: skill.baselineScore,
        delta: round(delta),
        percentageDelta: percentageChange(delta, comparison),
        entriesInCurrentWindow,
        entriesInPreviousWindow,
        usedBaselineFallback: current !== null && previous === null,
      };
    });

    const current = average(currentAverages);
    const comparison = average(comparisonAverages);
    const previous = comparison ?? average(previousAverages);
    const delta = current !== null && comparison !== null ? current - comparison : 0;
    const percentageDelta = percentageChange(delta, comparison);
    const compoundingStatus: CompoundingStatus =
      percentageDelta === null || percentageDelta > FLAT_BAND ? 'Compounding' :
      percentageDelta < -FLAT_BAND ? 'Regressing' : 'Flat';
    const comparisonSource: ComparisonSource =
      comparisonSources.size === 2 ? 'mixed' :
      comparisonSources.has('baseline') ? 'baseline' :
      previous !== null ? 'previous' : null;

    return {
      compoundIndex: percentageDelta,
      percentageDelta,
      delta: round(delta),
      current7DayAvg: round(current ?? 0),
      previous7DayAvg: previous === null ? null : round(previous),
      hasCurrentEntries: current !== null,
      compoundingStatus,
      comparisonSource,
      prioritySkillsBreakdown,
      dailyBreakdown: chartScores.map((scores, index) => {
        const dayScore = average(scores);
        return {
          date: new Date(start.getTime() + (WINDOW_DAYS + index) * DAY_MS).toISOString().slice(0, 10),
          score: dayScore === null ? null : round(dayScore),
        };
      }),
    };
  }
}

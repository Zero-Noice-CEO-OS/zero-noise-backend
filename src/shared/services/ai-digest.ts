/**
 * Compact, number-first summaries of a user's data for AI prompts. Small digests keep
 * prompts short (faster answers) and the same digest feeds the data-driven fallback,
 * so even without AI the user sees their own figures, never a generic template.
 */

export const CATEGORIES = [
  'Build',
  'Sell',
  'Lead',
  'Learn',
  'Maintain',
  'Waste',
] as const;
const HIGH_VALUE = new Set(['Build', 'Sell', 'Lead']);
/** Same threshold the Activities page uses for its noise alert. */
export const NOISE_ALERT_PCT = 20;

export interface ActivityLike {
  title: string;
  category: string;
  durationMinutes: number;
  valueScore: number;
}

export interface DeepWorkLike {
  durationMinutes: number;
  interruptions: number;
}

export interface ActivityStats {
  minutes: number;
  count: number;
  byCategory: Record<string, number>;
  highValuePct: number;
  /** Share of logged time spent in Waste: the app's "noise". */
  noisePct: number;
  avgValueScore: number;
  topActivities: string[];
}

export interface DeepWorkStats {
  minutes: number;
  sessions: number;
  interruptions: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const pct = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : 0;
const clip = (text: string | null | undefined, max = 240) =>
  text ? (text.length > max ? `${text.slice(0, max - 1)}…` : text) : null;

export function summarizeActivities(activities: ActivityLike[]): ActivityStats {
  const byCategory: Record<string, number> = {};
  let minutes = 0;
  let valueTotal = 0;
  for (const a of activities) {
    byCategory[a.category] = (byCategory[a.category] ?? 0) + a.durationMinutes;
    minutes += a.durationMinutes;
    valueTotal += a.valueScore;
  }
  const highValue = Object.entries(byCategory)
    .filter(([c]) => HIGH_VALUE.has(c))
    .reduce((s, [, m]) => s + m, 0);
  const topActivities = [...activities]
    .sort((x, y) => y.durationMinutes - x.durationMinutes)
    .slice(0, 5)
    .map((a) => `${a.title} (${a.category}, ${a.durationMinutes}m)`);
  return {
    minutes,
    count: activities.length,
    byCategory,
    highValuePct: pct(highValue, minutes),
    noisePct: pct(byCategory.Waste ?? 0, minutes),
    avgValueScore: activities.length
      ? round1(valueTotal / activities.length)
      : 0,
    topActivities,
  };
}

export function summarizeDeepWork(sessions: DeepWorkLike[]): DeepWorkStats {
  return {
    minutes: sessions.reduce((s, d) => s + d.durationMinutes, 0),
    sessions: sessions.length,
    interruptions: sessions.reduce((s, d) => s + d.interruptions, 0),
  };
}

export interface DailyLogLike {
  date: Date;
  energy: number;
  ceoScore: number | null;
  topPriorities?: unknown;
  mainSkill?: string | null;
  risks?: string | null;
  wins?: string | null;
  misses?: string | null;
  lessons?: string | null;
  tomorrowPriorities?: string | null;
}

export function priorities(value: unknown): string[] {
  if (Array.isArray(value))
    return value.map(String).filter(Boolean).slice(0, 5);
  if (typeof value === 'string' && value.trim()) return [value.trim()];
  return [];
}

export function describeLog(log: DailyLogLike | null | undefined) {
  if (!log) return null;
  return {
    // local calendar day (log dates are local-midnight keys, see DateUtil.fromStoredLocalDate)
    date: `${log.date.getFullYear()}-${String(log.date.getMonth() + 1).padStart(2, '0')}-${String(log.date.getDate()).padStart(2, '0')}`,
    ceoScore: log.ceoScore,
    energy: log.energy,
    topPriorities: priorities(log.topPriorities),
    mainSkill: log.mainSkill ?? null,
    risks: clip(log.risks),
    wins: clip(log.wins),
    misses: clip(log.misses),
    lessons: clip(log.lessons),
    tomorrowPriorities: clip(log.tomorrowPriorities),
  };
}

export interface ScoreTrend {
  loggedDays: number;
  avgCeoScore: number | null;
  avgEnergy: number | null;
  /** Average CEO score of the later half minus the earlier half (positive = improving). */
  ceoScoreChange: number | null;
}

export function scoreTrend(
  logs: { ceoScore: number | null; energy: number }[],
): ScoreTrend {
  const scored = logs.filter((l) => l.ceoScore !== null) as {
    ceoScore: number;
    energy: number;
  }[];
  const avg = (xs: number[]) =>
    xs.length ? round1(xs.reduce((s, x) => s + x, 0) / xs.length) : null;
  const half = Math.floor(scored.length / 2);
  const early = avg(scored.slice(0, half).map((l) => l.ceoScore));
  const late = avg(scored.slice(half).map((l) => l.ceoScore));
  return {
    loggedDays: logs.length,
    avgCeoScore: avg(scored.map((l) => l.ceoScore)),
    avgEnergy: avg(logs.map((l) => l.energy)),
    ceoScoreChange:
      half > 0 && early !== null && late !== null ? round1(late - early) : null,
  };
}

export interface GoalLike {
  title: string;
  metric: string;
  baseline: number;
  target: number;
  currentValue: number;
  progress: number;
  deadline: Date;
  createdAt: Date;
  status: string;
  nextAction?: string | null;
}

export interface GoalDigest {
  title: string;
  metric: string;
  current: number;
  target: number;
  progressPct: number;
  /** Progress expected by today if it moved evenly from creation to deadline. */
  expectedPct: number;
  daysLeft: number;
  pace: 'Completed' | 'Overdue' | 'At Risk' | 'On Track';
  nextAction: string | null;
}

export function describeGoal(goal: GoalLike, now = new Date()): GoalDigest {
  const total = goal.deadline.getTime() - goal.createdAt.getTime();
  const elapsed = Math.min(
    Math.max(0, now.getTime() - goal.createdAt.getTime()),
    Math.max(0, total),
  );
  const expectedPct = total > 0 ? Math.round((elapsed / total) * 100) : 100;
  const progressPct = Math.round(goal.progress);
  const daysLeft = Math.ceil(
    (goal.deadline.getTime() - now.getTime()) / 86_400_000,
  );
  const pace: GoalDigest['pace'] =
    progressPct >= 100 || goal.status === 'Completed'
      ? 'Completed'
      : daysLeft < 0
        ? 'Overdue'
        : expectedPct - progressPct >= 15
          ? 'At Risk'
          : 'On Track';
  return {
    title: goal.title,
    metric: goal.metric,
    current: round1(goal.currentValue),
    target: goal.target,
    progressPct,
    expectedPct,
    daysLeft,
    pace,
    nextAction: goal.nextAction ?? null,
  };
}

/** Facts every coach surface shares: today, yesterday, goals and the 30-day picture. */
export interface CoachDigest {
  date: string;
  today: {
    checkIn: ReturnType<typeof describeLog>;
    ceoScore: number | null;
    activities: ActivityStats;
    deepWork: DeepWorkStats;
  };
  yesterday: ReturnType<typeof describeLog>;
  goals: GoalDigest[];
  last30Days: ScoreTrend & {
    activities: Omit<ActivityStats, 'topActivities'>;
    deepWork: DeepWorkStats;
  };
  skills: { name: string; score: number }[];
}

/** Facts for a weekly or monthly review. */
export interface PeriodDigest {
  period: string;
  from: string;
  to: string;
  activities: ActivityStats;
  previousPeriodActivities: Pick<
    ActivityStats,
    'minutes' | 'count' | 'highValuePct' | 'noisePct'
  >;
  deepWork: DeepWorkStats;
  previousPeriodDeepWork: DeepWorkStats;
  scores: ScoreTrend;
  dailyScores: { date: string; ceoScore: number | null; energy: number }[];
  notes: {
    date: string;
    wins: string | null;
    misses: string | null;
    lessons: string | null;
  }[];
  goals: GoalDigest[];
  skillPracticeEntries: number;
}

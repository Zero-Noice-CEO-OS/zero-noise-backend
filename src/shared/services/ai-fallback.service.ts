import { Injectable } from '@nestjs/common';
import { AIResponseStructure } from '../parsers/ai-response.parser';
import {
  CoachDigest,
  GoalDigest,
  NOISE_ALERT_PCT,
  PeriodDigest,
} from './ai-digest';

export type CoachKind =
  'morning' | 'review' | 'strategic' | 'chat' | 'dashboard';

/** Facts behind a goal insight (also sent to the AI). */
export interface GoalInsightFacts {
  goal: GoalDigest;
  last30Days: {
    activityMinutes: number;
    activities: number;
    deepWorkMinutes: number;
    deepWorkSessions: number;
    daysSinceLastWork: number | null;
  };
  /** Metric change per week needed from now to hit the target by the deadline. */
  weeklyRateNeeded: number | null;
  recentUpdates: { date: string; value: number }[];
}

const take = (xs: (string | null | false | undefined)[], n = 3) =>
  xs.filter(Boolean).slice(0, n) as string[];
const mins = (m: number) =>
  m >= 60 ? `${Math.round((m / 60) * 10) / 10}h` : `${m}m`;
const signed = (n: number) => `${n >= 0 ? '+' : ''}${n}`;

/**
 * Builds coaching from the user's own numbers when no AI key can answer, so every surface
 * still shows real, specific guidance instead of a generic "unavailable" message.
 */
@Injectable()
export class AIFallbackService {
  fromCoachDigest(d: CoachDigest, kind: CoachKind): AIResponseStructure {
    const t = d.today;
    const m = d.last30Days;
    const behind = d.goals.filter(
      (g) => g.pace === 'At Risk' || g.pace === 'Overdue',
    );
    const noisy =
      t.activities.noisePct > NOISE_ALERT_PCT ||
      m.activities.noisePct > NOISE_ALERT_PCT;

    const summary = [
      t.checkIn
        ? `Energy is ${t.checkIn.energy}/10${t.checkIn.topPriorities.length ? ` with ${t.checkIn.topPriorities.length} priorities set` : ''}.`
        : 'No Morning Check-in yet today.',
      t.activities.count
        ? `Today: ${mins(t.activities.minutes)} across ${t.activities.count} activities (${t.activities.highValuePct}% high-value, ${t.activities.noisePct}% noise) and ${mins(t.deepWork.minutes)} of deep work.`
        : `No activities logged today${t.deepWork.minutes ? `, but ${mins(t.deepWork.minutes)} of deep work` : ''}.`,
      m.loggedDays
        ? `30-day average CEO score is ${m.avgCeoScore ?? '—'}${m.ceoScoreChange !== null ? ` (${signed(m.ceoScoreChange)} trend)` : ''} over ${m.loggedDays} logged days.`
        : '',
    ]
      .filter(Boolean)
      .join(' ');

    return {
      summary,
      strengths: take([
        t.activities.highValuePct >= 50 &&
          `${t.activities.highValuePct}% of today's time went to Build, Sell or Lead work.`,
        t.deepWork.minutes >= 90 &&
          `${mins(t.deepWork.minutes)} of deep work today across ${t.deepWork.sessions} sessions.`,
        (m.ceoScoreChange ?? 0) > 0 &&
          `CEO score trending up ${signed(m.ceoScoreChange!)} points over the last 30 days.`,
        d.yesterday?.wins && `Yesterday's win: ${d.yesterday.wins}`,
        d.goals.some((g) => g.pace === 'On Track') &&
          `${d.goals.filter((g) => g.pace === 'On Track').length} goal(s) on track.`,
      ]),
      weaknesses: take([
        noisy &&
          `Noise is ${Math.max(t.activities.noisePct, m.activities.noisePct)}% of logged time, above the ${NOISE_ALERT_PCT}% limit.`,
        ...behind.map(
          (g) =>
            `"${g.title}" is ${g.pace === 'Overdue' ? 'overdue' : 'at risk'}: ${g.progressPct}% done vs ${g.expectedPct}% expected.`,
        ),
        d.yesterday?.misses && `Yesterday's miss: ${d.yesterday.misses}`,
        !t.deepWork.minutes && 'No deep work logged today yet.',
        (m.ceoScoreChange ?? 0) < 0 &&
          `CEO score down ${Math.abs(m.ceoScoreChange!)} points over 30 days.`,
      ]),
      recommendations: take([
        d.yesterday?.lessons &&
          `Apply yesterday's lesson: ${d.yesterday.lessons}`,
        behind[0] &&
          `Block a deep work session for "${behind[0].title}" (${behind[0].daysLeft > 0 ? `${behind[0].daysLeft} days left` : 'past deadline'}).`,
        noisy && 'Cut Waste activities first to bring noise under 20%.',
        t.checkIn &&
          t.checkIn.energy <= 4 &&
          'Energy is low: schedule your hardest task in your best hour and keep the rest light.',
        !t.activities.count &&
          'Log your first activity so the day can be scored.',
      ]),
      priorityActions: take([
        !t.checkIn && kind !== 'review' && "Complete today's Morning Check-in.",
        ...(t.checkIn?.topPriorities ?? []),
        d.yesterday?.tomorrowPriorities &&
          `Carry over from yesterday: ${d.yesterday.tomorrowPriorities}`,
        ...behind.map(
          (g) =>
            g.nextAction || `Move "${g.title}" toward ${g.target} ${g.metric}.`,
        ),
        'Protect one 90-minute deep work block.',
      ]),
      motivationalMessage:
        kind === 'review'
          ? 'Close the day honestly: one lesson, one priority for tomorrow.'
          : 'Small, focused blocks compound. Start with the first priority.',
    };
  }

  fromPeriodDigest(
    d: PeriodDigest,
    label: 'week' | 'month',
  ): AIResponseStructure {
    const a = d.activities;
    const p = d.previousPeriodActivities;
    const behind = d.goals.filter(
      (g) => g.pace === 'At Risk' || g.pace === 'Overdue',
    );
    const latest = [...d.notes].reverse();
    return {
      summary: [
        `This ${label}: ${mins(a.minutes)} across ${a.count} activities (${a.highValuePct}% high-value, ${a.noisePct}% noise) vs ${mins(p.minutes)} the ${label} before.`,
        `Deep work: ${mins(d.deepWork.minutes)} in ${d.deepWork.sessions} sessions (previous: ${mins(d.previousPeriodDeepWork.minutes)}).`,
        d.scores.avgCeoScore !== null
          ? `Average CEO score ${d.scores.avgCeoScore} over ${d.scores.loggedDays} logged days.`
          : 'No CEO scores logged in this period.',
      ].join(' '),
      strengths: take([
        a.minutes > p.minutes &&
          `${mins(a.minutes - p.minutes)} more logged time than the previous ${label}.`,
        d.deepWork.minutes > d.previousPeriodDeepWork.minutes &&
          `Deep work up ${mins(d.deepWork.minutes - d.previousPeriodDeepWork.minutes)}.`,
        a.highValuePct >= 50 &&
          `${a.highValuePct}% of time on high-value work.`,
        latest.find((n) => n.wins)?.wins &&
          `Win: ${latest.find((n) => n.wins)!.wins}`,
        d.skillPracticeEntries > 0 &&
          `${d.skillPracticeEntries} skill practice entries logged.`,
      ]),
      weaknesses: take([
        a.noisePct > NOISE_ALERT_PCT &&
          `Noise at ${a.noisePct}% of logged time (limit ${NOISE_ALERT_PCT}%).`,
        ...behind.map(
          (g) =>
            `"${g.title}" ${g.pace === 'Overdue' ? 'is overdue' : 'is behind'}: ${g.progressPct}% vs ${g.expectedPct}% expected.`,
        ),
        latest.find((n) => n.misses)?.misses &&
          `Miss: ${latest.find((n) => n.misses)!.misses}`,
        a.minutes < p.minutes &&
          `${mins(p.minutes - a.minutes)} less logged time than the previous ${label}.`,
      ]),
      recommendations: take([
        latest.find((n) => n.lessons)?.lessons &&
          `Keep applying: ${latest.find((n) => n.lessons)!.lessons}`,
        a.noisePct > p.noisePct &&
          `Noise rose from ${p.noisePct}% to ${a.noisePct}%; cut the top Waste activity.`,
        (d.scores.ceoScoreChange ?? 0) < 0 &&
          `CEO score slipped ${Math.abs(d.scores.ceoScoreChange!)} points; protect deep work early in the day.`,
        d.deepWork.sessions === 0 &&
          'Schedule at least three deep work sessions.',
      ]),
      priorityActions: take([
        ...behind.map(
          (g) =>
            g.nextAction ||
            `Push "${g.title}" toward ${g.target} ${g.metric} (${g.daysLeft} days left).`,
        ),
        `Plan next ${label}'s deep work blocks before it starts.`,
      ]),
      motivationalMessage: `Your ${label} in numbers is the baseline to beat next.`,
    };
  }

  forGoal(f: GoalInsightFacts): AIResponseStructure {
    const g = f.goal;
    const work = f.last30Days;
    const status =
      g.pace === 'Completed'
        ? `"${g.title}" is complete (${g.current}/${g.target} ${g.metric}).`
        : g.pace === 'Overdue'
          ? `"${g.title}" passed its deadline at ${g.progressPct}% (${g.current}/${g.target} ${g.metric}).`
          : `"${g.title}" is ${g.progressPct}% done (${g.current}/${g.target} ${g.metric}) vs ${g.expectedPct}% expected, with ${g.daysLeft} days left: ${g.pace}.`;
    const effort =
      work.activities || work.deepWorkSessions
        ? `In the last 30 days you linked ${work.activities} activities (${mins(work.activityMinutes)}) and ${work.deepWorkSessions} deep work sessions (${mins(work.deepWorkMinutes)}) to it.`
        : 'No activities or deep work have been linked to it in the last 30 days.';
    return {
      summary: `${status} ${effort}`,
      strengths: [],
      weaknesses: [],
      recommendations: [],
      priorityActions: take([
        g.nextAction,
        f.weeklyRateNeeded !== null &&
          g.pace !== 'Completed' &&
          `Move the metric by about ${f.weeklyRateNeeded} ${g.metric} per week to finish on time.`,
        !work.deepWorkSessions &&
          g.pace !== 'Completed' &&
          'Link your next deep work session to this goal.',
        work.daysSinceLastWork !== null &&
          work.daysSinceLastWork > 7 &&
          `Nothing logged for ${work.daysSinceLastWork} days: schedule one session this week.`,
        g.pace === 'Overdue' && 'Set a new realistic deadline or archive it.',
        g.pace === 'Completed' &&
          'Archive it to lock the result and set the next target.',
      ]),
      motivationalMessage: '',
    };
  }
}

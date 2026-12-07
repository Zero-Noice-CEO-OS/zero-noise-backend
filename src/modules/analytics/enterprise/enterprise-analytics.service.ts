import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CapabilityScoreCalculator } from '../../../shared/calculators/capability/capability-score.calculator';

const DAY_MS = 86400000;
const dayKey = (date: Date) => date.toISOString().slice(0, 10);
const round = (value: number) => Math.round(value * 100) / 100;
const mean = (numbers: number[]) => numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
const percent = (part: number, total: number) => total ? round((part / total) * 100) : null;

export function requireEnterprise(membership: boolean, subscription: { plan: string; expiresAt: Date } | null, now: Date) {
  if (!membership || subscription?.plan !== 'Enterprise' || subscription.expiresAt <= now) {
    throw new ForbiddenException('An active Enterprise plan for this team is required.');
  }
}

export function reportRange(from: string, to: string, now = new Date()) {
  const start = new Date(from + 'T00:00:00Z');
  const end = new Date(to + 'T00:00:00Z');
  const until = new Date(end.getTime() + DAY_MS);
  const days = (until.getTime() - start.getTime()) / DAY_MS;
  if (!Number.isFinite(days) || days < 1 || days > 92 || to > dayKey(now)) {
    throw new BadRequestException('Choose a reporting period from 1 to 92 days, ending today or earlier.');
  }
  return { start, end, until, days, from, to };
}

interface DatedScore { userId: string; date: string; score: number }

export function capabilityGrowth(scores: DatedScore[], through: Date) {
  const current = new Map<string, number[]>();
  const prior = new Map<string, number[]>();
  for (const score of scores) {
    const offset = (through.getTime() - Date.parse(score.date + 'T00:00:00Z')) / DAY_MS;
    if (!(offset >= 0 && offset < 14)) continue;
    const bucket = offset < 7 ? current : prior;
    const values = bucket.get(score.userId) ?? [];
    values.push(score.score);
    bucket.set(score.userId, values);
  }
  const changes = [...current].flatMap(([member, values]) => {
    const previous = prior.get(member);
    return previous ? [mean(values) - mean(previous)] : [];
  });
  return changes.length ? round(mean(changes)) : null;
}

@Injectable()
export class EnterpriseAnalyticsService {
  constructor(private readonly prisma: PrismaService, private readonly calculator: CapabilityScoreCalculator) {}

  async get(userId: string, teamId: string, from: string, to: string) {
    const now = new Date();
    const range = reportRange(from, to, now);
    const membership = await this.prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId, userId } },
      select: { team: { select: { subscription: { select: { plan: true, expiresAt: true } } } } },
    });
    requireEnterprise(!!membership, membership?.team.subscription ?? null, now);

    const members = await this.prisma.teamMember.findMany({ where: { teamId }, select: { userId: true, joinedAt: true } });
    const joined = new Map(members.map(({ userId, joinedAt }) => [userId, joinedAt]));
    const users = { in: members.map(({ userId }) => userId) };
    const dates = { gte: range.start, lt: range.until };
    const growthStart = new Date(range.end.getTime() - 13 * DAY_MS);
    const [ceo, work, activities, capabilities, goals] = await Promise.all([
      this.prisma.dailyLog.findMany({
        where: { userId: users, date: dates, ceoScore: { not: null } },
        select: { userId: true, date: true, ceoScore: true },
      }),
      this.prisma.deepWorkSession.findMany({
        where: { userId: users, startTime: dates, status: 'COMPLETED' },
        select: { userId: true, startTime: true, durationMinutes: true },
      }),
      this.prisma.activity.findMany({
        where: { userId: users, startedAt: dates },
        select: { userId: true, startedAt: true, durationMinutes: true, category: true },
      }),
      this.prisma.skillEntry.findMany({
        where: { userId: users, date: { gte: range.start < growthStart ? range.start : growthStart, lt: range.until } },
        select: { userId: true, date: true, speed: true, quality: true, consistency: true, retention: true, application: true },
      }),
      this.prisma.teamGoal.findMany({
        where: { teamId, sharedAt: { lt: range.until }, goal: { userId: users, status: { not: 'Archived' } } },
        select: { goal: { select: { status: true } } },
      }),
    ]);

    const buckets = new Map(Array.from({ length: range.days }, (_, offset) => [
      dayKey(new Date(range.start.getTime() + offset * DAY_MS)),
      { ceo: [] as number[], deep: 0, minutes: 0, waste: 0, capability: [] as number[] },
    ]));
    const joinedOnDay = (member: string, date: string) => {
      const start = joined.get(member);
      return start !== undefined && dayKey(start) <= date;
    };
    for (const log of ceo) {
      const date = dayKey(log.date);
      if (log.ceoScore !== null && joinedOnDay(log.userId, date)) buckets.get(date)?.ceo.push(log.ceoScore);
    }
    for (const session of work) {
      const bucket = buckets.get(dayKey(session.startTime));
      const since = joined.get(session.userId);
      if (bucket && since && session.startTime >= since) bucket.deep += session.durationMinutes;
    }
    for (const activity of activities) {
      if (!activity.startedAt) continue;
      const bucket = buckets.get(dayKey(activity.startedAt));
      const since = joined.get(activity.userId);
      if (!bucket || !since || activity.startedAt < since) continue;
      bucket.minutes += activity.durationMinutes;
      if (activity.category === 'Waste') bucket.waste += activity.durationMinutes;
    }

    // Each member contributes a single capability score per recorded date.
    const memberScores = new Map<string, { userId: string; date: string; scores: number[] }>();
    for (const entry of capabilities) {
      const date = dayKey(entry.date);
      if (!joinedOnDay(entry.userId, date)) continue;
      const key = entry.userId + ':' + date;
      const row = memberScores.get(key) ?? { userId: entry.userId, date, scores: [] };
      row.scores.push(this.calculator.calculate(entry));
      memberScores.set(key, row);
    }
    const dailyMemberScores = Array.from(memberScores.values(), ({ userId, date, scores }) => {
      const score = mean(scores);
      buckets.get(date)?.capability.push(score);
      return { userId, date, score };
    });
    const days = Array.from(buckets, ([date, bucket]) => ({
      date,
      ceoScore: bucket.ceo.length ? round(mean(bucket.ceo)) : null,
      deepWorkHours: round(bucket.deep / 60),
      activityMinutes: bucket.minutes,
      wastePercent: percent(bucket.waste, bucket.minutes),
      capabilityScore: bucket.capability.length ? round(mean(bucket.capability)) : null,
    }));
    const totals = [...buckets.values()].reduce((sum, bucket) => ({
      ceoSum: sum.ceoSum + bucket.ceo.reduce((value, score) => value + score, 0),
      ceoCount: sum.ceoCount + bucket.ceo.length, deep: sum.deep + bucket.deep,
      minutes: sum.minutes + bucket.minutes, waste: sum.waste + bucket.waste,
    }), { ceoSum: 0, ceoCount: 0, deep: 0, minutes: 0, waste: 0 });
    const completed = goals.filter(({ goal }) => goal.status === 'Completed').length;
    return {
      from, to, members: members.length, days,
      summary: {
        ceoScore: totals.ceoCount ? round(totals.ceoSum / totals.ceoCount) : null,
        deepWorkHours: round(totals.deep / 60),
        wastePercent: percent(totals.waste, totals.minutes),
        goalCompletionPercent: percent(completed, goals.length),
        sharedGoals: goals.length, completedGoals: completed,
        capabilityGrowth: capabilityGrowth(dailyMemberScores, range.end),
      },
    };
  }

  async csv(userId: string, teamId: string, from: string, to: string) {
    const { summary, days } = await this.get(userId, teamId, from, to);
    return [
      ['Period', 'CEO Score', 'Deep Work Hours', 'Activity Minutes', 'Waste (%)', 'Capability Score', '7-day Capability Growth (pts)', 'Shared Goal Completion (%)', 'Shared Goals', 'Completed Goals'],
      [from + ' to ' + to, summary.ceoScore, summary.deepWorkHours, '', summary.wastePercent, '', summary.capabilityGrowth,
        summary.goalCompletionPercent, summary.sharedGoals, summary.completedGoals],
      ...days.map((day) => [day.date, day.ceoScore, day.deepWorkHours, day.activityMinutes, day.wastePercent, day.capabilityScore]),
    ].map((row) => Array.from({ length: 10 }, (_, index) => row[index] ?? '').join(',')).join('\r\n');
  }
}

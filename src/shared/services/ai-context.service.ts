import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { DateUtil } from '../../common/utils/date.util';
import {
  CoachDigest,
  PeriodDigest,
  describeGoal,
  describeLog,
  scoreTrend,
  summarizeActivities,
  summarizeDeepWork,
} from './ai-digest';

type Db = Pick<
  PrismaService,
  'dailyLog' | 'activity' | 'deepWorkSession' | 'goal' | 'skill' | 'skillEntry'
>;

/** Local midnight, the key DailyLog rows use (see DateUtil.toLocalCalendarDate). */
const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, days: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const LOG_SELECT = {
  date: true,
  energy: true,
  ceoScore: true,
  topPriorities: true,
  mainSkill: true,
  risks: true,
  wins: true,
  misses: true,
  lessons: true,
  tomorrowPriorities: true,
} as const;
const ACTIVITY_SELECT = {
  title: true,
  category: true,
  durationMinutes: true,
  valueScore: true,
  startedAt: true,
} as const;
const GOAL_SELECT = {
  title: true,
  metric: true,
  baseline: true,
  target: true,
  currentValue: true,
  progress: true,
  deadline: true,
  createdAt: true,
  status: true,
  nextAction: true,
} as const;

/** DailyLog dates come back as the UTC date of their local-midnight key; restore the local day. */
const toLocalLogDate = <T extends { date: Date }>(log: T): T => ({
  ...log,
  date: DateUtil.fromStoredLocalDate(log.date),
});

/** Today, yesterday, active goals and the last 30 days, anchored on `day` (defaults to today). */
export async function buildCoachDigest(
  prisma: Db,
  userId: string,
  day = new Date(),
): Promise<CoachDigest> {
  const today = startOfDay(day);
  const tomorrow = addDays(today, 1);
  const yesterday = addDays(today, -1);
  const from = addDays(today, -29);

  const [storedLogs, activities, deepWork, goals, skills] = await Promise.all([
    prisma.dailyLog.findMany({
      where: { userId, date: { gte: from, lte: today } },
      orderBy: { date: 'asc' },
      select: LOG_SELECT,
    }),
    prisma.activity.findMany({
      where: { userId, startedAt: { gte: from, lt: tomorrow } },
      select: ACTIVITY_SELECT,
    }),
    prisma.deepWorkSession.findMany({
      where: {
        userId,
        status: 'COMPLETED',
        startTime: { gte: from, lt: tomorrow },
      },
      select: { durationMinutes: true, interruptions: true, startTime: true },
    }),
    prisma.goal.findMany({
      where: { userId, status: 'Active' },
      select: GOAL_SELECT,
      orderBy: { deadline: 'asc' },
      take: 8,
    }),
    prisma.skill.findMany({
      where: { userId, archived: false },
      select: { name: true, currentScore: true },
      orderBy: { currentScore: 'desc' },
      take: 6,
    }),
  ]);

  const logs = storedLogs.map(toLocalLogDate);
  const sameDay = (d: Date, ref: Date) => d.getTime() === ref.getTime();
  const todayLog = logs.find((l) => sameDay(l.date, today)) ?? null;
  const yesterdayLog = logs.find((l) => sameDay(l.date, yesterday)) ?? null;
  const inToday = (d: Date | null) => !!d && d >= today && d < tomorrow;
  const { topActivities: _unused, ...monthActivities } =
    summarizeActivities(activities);
  void _unused;

  return {
    date: ymd(today),
    today: {
      checkIn: describeLog(todayLog),
      ceoScore: todayLog?.ceoScore ?? null,
      activities: summarizeActivities(
        activities.filter((a) => inToday(a.startedAt)),
      ),
      deepWork: summarizeDeepWork(deepWork.filter((s) => inToday(s.startTime))),
    },
    yesterday: describeLog(yesterdayLog),
    goals: goals.map((g) => describeGoal(g, day)),
    last30Days: {
      ...scoreTrend(logs),
      activities: monthActivities,
      deepWork: summarizeDeepWork(deepWork),
    },
    skills: skills.map((s) => ({
      name: s.name,
      score: Math.round(s.currentScore * 10) / 10,
    })),
  };
}

/** The `days`-long period ending on `day`, compared with the period before it. */
export async function buildPeriodDigest(
  prisma: Db,
  userId: string,
  days: number,
  day = new Date(),
): Promise<PeriodDigest> {
  const end = addDays(startOfDay(day), 1);
  const start = addDays(end, -days);
  const prevStart = addDays(start, -days);

  const [storedLogs, activities, deepWork, goals, skillPracticeEntries] =
    await Promise.all([
      prisma.dailyLog.findMany({
        where: { userId, date: { gte: start, lt: end } },
        orderBy: { date: 'asc' },
        select: LOG_SELECT,
      }),
      prisma.activity.findMany({
        where: { userId, startedAt: { gte: prevStart, lt: end } },
        select: ACTIVITY_SELECT,
      }),
      prisma.deepWorkSession.findMany({
        where: {
          userId,
          status: 'COMPLETED',
          startTime: { gte: prevStart, lt: end },
        },
        select: { durationMinutes: true, interruptions: true, startTime: true },
      }),
      prisma.goal.findMany({
        where: { userId, status: 'Active' },
        select: GOAL_SELECT,
        orderBy: { deadline: 'asc' },
        take: 8,
      }),
      prisma.skillEntry.count({
        where: { userId, date: { gte: start, lt: end } },
      }),
    ]);

  const logs = storedLogs.map(toLocalLogDate);
  const current = <T extends { startedAt?: Date | null; startTime?: Date }>(
    x: T,
  ) => {
    const d = x.startedAt ?? x.startTime;
    return !!d && d >= start;
  };
  const prevActivities = summarizeActivities(
    activities.filter((a) => !current(a)),
  );

  return {
    period: `last ${days} days`,
    from: ymd(start),
    to: ymd(addDays(end, -1)),
    activities: summarizeActivities(activities.filter(current)),
    previousPeriodActivities: {
      minutes: prevActivities.minutes,
      count: prevActivities.count,
      highValuePct: prevActivities.highValuePct,
      noisePct: prevActivities.noisePct,
    },
    deepWork: summarizeDeepWork(deepWork.filter(current)),
    previousPeriodDeepWork: summarizeDeepWork(
      deepWork.filter((s) => !current(s)),
    ),
    scores: scoreTrend(logs),
    dailyScores: logs.map((l) => ({
      date: ymd(l.date),
      ceoScore: l.ceoScore,
      energy: l.energy,
    })),
    notes: logs
      .filter((l) => l.wins || l.misses || l.lessons)
      .slice(-7)
      .map((l) => {
        const d = describeLog(l)!;
        return {
          date: d.date,
          wins: d.wins,
          misses: d.misses,
          lessons: d.lessons,
        };
      }),
    goals: goals.map((g) => describeGoal(g, day)),
    skillPracticeEntries,
  };
}

@Injectable()
export class AIContextService {
  constructor(private prisma: PrismaService) {}

  getCoachDigest(userId: string, day?: Date) {
    return buildCoachDigest(this.prisma, userId, day);
  }

  getMorningContext(userId: string) {
    return this.getCoachDigest(userId);
  }

  getDailyReviewContext(userId: string) {
    return this.getCoachDigest(userId);
  }

  getWeeklyReviewContext(userId: string) {
    return buildPeriodDigest(this.prisma, userId, 7);
  }

  getMonthlyReviewContext(userId: string) {
    return buildPeriodDigest(this.prisma, userId, 30);
  }

  async getStrategicContext(userId: string, historyDays: number) {
    const [digest, period] = await Promise.all([
      this.getCoachDigest(userId),
      buildPeriodDigest(this.prisma, userId, historyDays),
    ]);
    return {
      ...digest,
      dailyScores: period.dailyScores,
      previousPeriodActivities: period.previousPeriodActivities,
    };
  }

  async getChatContext(userId: string) {
    const [digest, recentReviews] = await Promise.all([
      this.getCoachDigest(userId),
      this.prisma.review.findMany({
        where: { userId },
        orderBy: { date: 'desc' },
        take: 3,
        select: { type: true, date: true, summary: true },
      }),
    ]);
    return {
      ...digest,
      recentReviews: recentReviews.map((r) => ({
        type: r.type,
        date: r.date.toISOString().slice(0, 10),
        summary:
          r.summary.length > 200 ? `${r.summary.slice(0, 199)}…` : r.summary,
      })),
    };
  }
}

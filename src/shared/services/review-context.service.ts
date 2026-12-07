import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ProductivityMetricsService } from './productivity-metrics.service';

@Injectable()
export class ReviewContextService {
  constructor(
    private prisma: PrismaService,
    private metricsService: ProductivityMetricsService,
  ) {}

  async getDailyContext(userId: string, date: Date) {
    const startOfDay = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
    );
    const startOfNextDay = new Date(startOfDay);
    startOfNextDay.setDate(startOfNextDay.getDate() + 1);

    const [dailyLog, activities, deepWorkSessions, skillEntries] =
      await Promise.all([
        this.prisma.dailyLog.findFirst({
          // findFirst, not findUnique: Prisma batches concurrent findUnique calls and then
          // misses @db.Date rows keyed by local midnight when the server is not on UTC
          where: { userId, date: startOfDay },
        }),
        this.prisma.activity.findMany({
          where: {
            userId,
            startedAt: {
              gte: startOfDay,
              lt: startOfNextDay,
            },
          },
          include: { goal: true },
        }),
        this.prisma.deepWorkSession.findMany({
          where: {
            userId,
            startTime: {
              gte: startOfDay,
              lt: startOfNextDay,
            },
            status: 'COMPLETED',
          },
        }),
        this.prisma.skillEntry.findMany({
          where: {
            userId,
            date: startOfDay,
          },
          include: { skill: true },
        }),
      ]);

    return {
      date: startOfDay,
      dailyLog,
      activities,
      deepWorkSessions,
      skillEntries,
    };
  }

  async getWeeklyContext(userId: string, date: Date) {
    const endOfPeriod = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      23,
      59,
      59,
      999,
    );
    const startOfPeriod = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate() - 6,
    );

    const [dailyLogs, activities, deepWorkSessions, skillEntries, goals] =
      await Promise.all([
        this.prisma.dailyLog.findMany({
          where: {
            userId,
            date: { gte: startOfPeriod, lte: endOfPeriod },
          },
        }),
        this.prisma.activity.findMany({
          where: {
            userId,
            startedAt: { gte: startOfPeriod, lte: endOfPeriod },
          },
        }),
        this.prisma.deepWorkSession.findMany({
          where: {
            userId,
            startTime: { gte: startOfPeriod, lte: endOfPeriod },
            status: 'COMPLETED',
          },
        }),
        this.prisma.skillEntry.findMany({
          where: {
            userId,
            date: { gte: startOfPeriod, lte: endOfPeriod },
          },
          include: { skill: true },
        }),
        this.prisma.goal.findMany({
          where: {
            userId,
            createdAt: { lte: endOfPeriod },
            status: 'Active',
          },
        }),
      ]);

    return {
      startDate: startOfPeriod,
      endDate: endOfPeriod,
      dailyLogs,
      activities,
      deepWorkSessions,
      skillEntries,
      goals,
    };
  }

  async getMonthlyContext(userId: string, date: Date) {
    const endOfPeriod = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      23,
      59,
      59,
      999,
    );
    const startOfPeriod = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate() - 29,
    );

    const [dailyLogs, activities, deepWorkSessions, skillEntries, goals] =
      await Promise.all([
        this.prisma.dailyLog.findMany({
          where: {
            userId,
            date: { gte: startOfPeriod, lte: endOfPeriod },
          },
        }),
        this.prisma.activity.findMany({
          where: {
            userId,
            startedAt: { gte: startOfPeriod, lte: endOfPeriod },
          },
        }),
        this.prisma.deepWorkSession.findMany({
          where: {
            userId,
            startTime: { gte: startOfPeriod, lte: endOfPeriod },
            status: 'COMPLETED',
          },
        }),
        this.prisma.skillEntry.findMany({
          where: {
            userId,
            date: { gte: startOfPeriod, lte: endOfPeriod },
          },
          include: { skill: true },
        }),
        this.prisma.goal.findMany({
          where: {
            userId,
            createdAt: { lte: endOfPeriod },
            status: 'Active',
          },
        }),
      ]);

    return {
      startDate: startOfPeriod,
      endDate: endOfPeriod,
      dailyLogs,
      activities,
      deepWorkSessions,
      skillEntries,
      goals,
    };
  }
}

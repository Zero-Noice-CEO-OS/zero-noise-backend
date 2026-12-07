import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { EnergyScoreCalculator } from './energy-score.calculator';
import { FocusScoreCalculator } from './focus-score.calculator';
import { ExecutionScoreCalculator } from './execution-score.calculator';
import { DeepWorkScoreCalculator } from './deep-work-score.calculator';
import { CapabilityScoreCalculator } from './capability-score.calculator';
import { LeadershipScoreCalculator } from './leadership-score.calculator';
import { ReflectionScoreCalculator } from './reflection-score.calculator';
import { DisciplineScoreCalculator } from './discipline-score.calculator';

@Injectable()
export class CeoScoreCalculator {
  private readonly logger = new Logger(CeoScoreCalculator.name);

  constructor(
    private prisma: PrismaService,
    private energyCalc: EnergyScoreCalculator,
    private focusCalc: FocusScoreCalculator,
    private executionCalc: ExecutionScoreCalculator,
    private deepWorkCalc: DeepWorkScoreCalculator,
    private capabilityCalc: CapabilityScoreCalculator,
    private leadershipCalc: LeadershipScoreCalculator,
    private reflectionCalc: ReflectionScoreCalculator,
    private disciplineCalc: DisciplineScoreCalculator,
  ) {}

  async recalculateDailyScore(userId: string, date: Date): Promise<number> {
    const startOfDay = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
    );

    const log = await this.prisma.dailyLog.findFirst({
      // findFirst, not findUnique: Prisma batches concurrent findUnique calls and then
      // misses @db.Date rows keyed by local midnight when the server is not on UTC
      where: { userId, date: startOfDay },
    });

    if (!log) {
      this.logger.warn(
        `No daily log found for user ${userId} on date ${startOfDay.toISOString()}`,
      );
      return 0;
    }

    const startOfNextDay = new Date(startOfDay);
    startOfNextDay.setDate(startOfNextDay.getDate() + 1);

    const activities = await this.prisma.activity.findMany({
      where: {
        userId,
        startedAt: {
          gte: startOfDay,
          lt: startOfNextDay,
        },
      },
      select: {
        category: true,
        valueScore: true,
        goalId: true,
      },
    });

    const sessions = await this.prisma.deepWorkSession.findMany({
      where: {
        userId,
        startTime: {
          gte: startOfDay,
          lt: startOfNextDay,
        },
        status: 'COMPLETED',
      },
      select: {
        deepWorkScore: true,
      },
    });

    const skillEntries = await this.prisma.skillEntry.findMany({
      where: {
        userId,
        date: startOfDay,
      },
      select: {
        speed: true,
        quality: true,
        consistency: true,
        depth: true,
        retention: true,
        application: true,
        confidence: true,
      },
    });

    const energyScore = this.energyCalc.calculate(log.energy);
    const reflectionScore = this.reflectionCalc.calculate({
      hasWins: !!log.wins,
      hasMisses: !!log.misses,
      hasLessons: !!log.lessons,
      hasTomorrowPriorities: !!log.tomorrowPriorities,
    });
    const focusScore = this.focusCalc.calculate(activities);
    const executionScore = this.executionCalc.calculate(activities);
    const deepWorkScore = this.deepWorkCalc.calculate(sessions);
    const capabilityScore = this.capabilityCalc.calculate(skillEntries);
    const leadershipScore = this.leadershipCalc.calculate(activities);
    const topPriorities = Array.isArray(log.topPriorities) ? log.topPriorities : [];
    const disciplineScore = this.disciplineCalc.calculate({
      hasMorningCheckIn: topPriorities.length > 0,
      activities,
      completedSessionsCount: sessions.length,
      skillEntriesCount: skillEntries.length,
    });

    const rawTotal =
      energyScore +
      reflectionScore +
      focusScore +
      executionScore +
      deepWorkScore +
      capabilityScore +
      leadershipScore +
      disciplineScore;

    const finalScore = Math.round(Math.min(100, Math.max(0, rawTotal)));

    await this.prisma.dailyLog.update({
      where: { id: log.id },
      data: { ceoScore: finalScore },
    });

    this.logger.log(
      `Recalculated CEO Score for user ${userId} on date ${startOfDay.toDateString()}: ${finalScore}`,
    );
    return finalScore;
  }
}

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { StartDeepWorkSessionDto } from '../dto/start-deep-work-session.dto';
import { PauseDeepWorkSessionDto } from '../dto/pause-deep-work-session.dto';
import { CompleteDeepWorkSessionDto } from '../dto/complete-deep-work-session.dto';
import { UpdateDeepWorkSessionDto } from '../dto/update-deep-work-session.dto';
import { GetDeepWorkQueryDto } from '../dto/get-deep-work-query.dto';
import { DeepWorkSummaryQueryDto } from '../dto/deep-work-summary-query.dto';
import { DeepWorkWeeklyHistoryQueryDto } from '../dto/weekly-history-query.dto';
import { DeepWorkScoreService } from './deep-work-score.service';
import { CeoScoreCalculator } from '../../../shared/calculators/ceo-score/ceo-score.calculator';
import {
  getPaginationOptions,
  createPaginatedResponse,
} from '../../../shared/pagination/pagination.util';
import { DeepWorkStatus, Prisma } from '@prisma/client';

const OPEN_STATUSES = [DeepWorkStatus.ACTIVE, DeepWorkStatus.PAUSED];

@Injectable()
export class DeepWorkService {
  private readonly logger = new Logger(DeepWorkService.name);

  constructor(
    private prisma: PrismaService,
    private scoreService: DeepWorkScoreService,
    private ceoScoreCalculator: CeoScoreCalculator,
  ) {}

  private mapSession(session: any) {
    if (!session) return null;
    return {
      ...session,
      startedAt: session.startTime,
      endedAt: session.endTime,
      actualDurationMinutes: session.durationMinutes,
    };
  }

  private async validateGoal(userId: string, goalId?: string) {
    if (!goalId) return;
    const goal = await this.prisma.goal.findUnique({
      where: { id: goalId },
    });
    if (!goal) {
      throw new NotFoundException(`Goal with ID ${goalId} not found`);
    }
    if (goal.userId !== userId) {
      throw new ForbiddenException('Goal does not belong to the user');
    }
  }

  async start(userId: string, dto: StartDeepWorkSessionDto) {
    const activeSession = await this.prisma.deepWorkSession.findFirst({
      where: {
        userId,
        status: { in: [DeepWorkStatus.ACTIVE, DeepWorkStatus.PAUSED] },
      },
    });

    if (activeSession) {
      throw new BadRequestException(
        'Another session is already active or paused',
      );
    }

    await this.validateGoal(userId, dto.goalId);

    const session = await this.prisma.deepWorkSession.create({
      data: {
        userId,
        startTime: new Date(),
        plannedDurationMinutes: dto.plannedDurationMinutes,
        output: dto.output || null,
        goalId: dto.goalId || null,
        status: DeepWorkStatus.ACTIVE,
      },
      include: {
        goal: true,
      },
    });

    this.logger.log(
      `Deep Work Session started: ${session.id} for user ${userId}`,
    );
    return this.mapSession(session);
  }

  private async findOwnedSession(userId: string, id: string) {
    const session = await this.prisma.deepWorkSession.findUnique({
      where: { id },
    });

    if (!session) {
      throw new NotFoundException(`Session with ID ${id} not found`);
    }

    if (session.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }
    return session;
  }

  private async updateSessionState(
    where: Prisma.DeepWorkSessionWhereUniqueInput,
    data: Prisma.DeepWorkSessionUpdateInput,
    conflictMessage: string,
  ) {
    try {
      return await this.prisma.deepWorkSession.update({ where, data, include: { goal: true } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new BadRequestException(conflictMessage);
      }
      throw error;
    }
  }

  async pause(userId: string, id: string, dto: PauseDeepWorkSessionDto) {
    const session = await this.findOwnedSession(userId, id);

    if (session.status !== DeepWorkStatus.ACTIVE) {
      throw new BadRequestException('Cannot pause an inactive session');
    }

    const updated = await this.updateSessionState(
      { id, status: DeepWorkStatus.ACTIVE },
      {
        status: DeepWorkStatus.PAUSED,
        lastPausedAt: new Date(),
        pauseCount: { increment: 1 },
      },
      'Cannot pause an inactive session',
    );

    this.logger.log(
      `Deep Work Session paused: ${id}. Reason: ${dto.reason || 'None'}`,
    );
    return this.mapSession(updated);
  }

  async resume(userId: string, id: string) {
    const session = await this.findOwnedSession(userId, id);

    if (session.status !== DeepWorkStatus.PAUSED) {
      throw new BadRequestException(
        'Cannot resume a session that is not paused',
      );
    }

    const now = new Date();
    const pausedMs = session.lastPausedAt
      ? now.getTime() - session.lastPausedAt.getTime()
      : 0;
    const pausedMins = Math.round(pausedMs / 60000);

    const updated = await this.updateSessionState(
      { id, status: DeepWorkStatus.PAUSED, lastPausedAt: session.lastPausedAt },
      {
        status: DeepWorkStatus.ACTIVE,
        pausedDurationMinutes: { increment: pausedMins },
        lastPausedAt: null,
      },
      'Cannot resume a session that is not paused',
    );

    this.logger.log(`Deep Work Session resumed: ${id}`);
    return this.mapSession(updated);
  }

  async logInterruption(userId: string, id: string) {
    await this.findOwnedSession(userId, id);
    const updated = await this.updateSessionState(
      { id, status: { in: OPEN_STATUSES } },
      { interruptions: { increment: 1 } },
      'Cannot log an interruption on a finished session',
    );
    return this.mapSession(updated);
  }

  async complete(userId: string, id: string, dto: CompleteDeepWorkSessionDto) {
    const session = await this.prisma.deepWorkSession.findUnique({
      where: { id },
    });

    if (!session) {
      throw new NotFoundException(`Session with ID ${id} not found`);
    }

    if (session.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    if (
      session.status === DeepWorkStatus.COMPLETED ||
      session.status === DeepWorkStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'Cannot complete an already finished or cancelled session',
      );
    }

    const now = new Date();

    // Compute total paused time including current pause if completed while paused
    let extraPausedMins = 0;
    if (session.status === DeepWorkStatus.PAUSED && session.lastPausedAt) {
      extraPausedMins = Math.round(
        (now.getTime() - session.lastPausedAt.getTime()) / 60000,
      );
    }

    const totalPausedMins = session.pausedDurationMinutes + extraPausedMins;
    const totalMs = now.getTime() - session.startTime.getTime();
    const totalMins = Math.round(totalMs / 60000);
    const durationMinutes = Math.max(0, totalMins - totalPausedMins);

    const interruptions = dto.interruptions ?? session.interruptions;
    const score = this.scoreService.calculateScore(durationMinutes, interruptions);

    const completed = await this.updateSessionState(
      { id, status: session.status, updatedAt: session.updatedAt, interruptions: session.interruptions },
      {
        endTime: now,
        durationMinutes,
        interruptions,
        deepWorkScore: score,
        output: dto.output,
        status: DeepWorkStatus.COMPLETED,
        lastPausedAt: null,
        pausedDurationMinutes: totalPausedMins,
      },
      'The session changed. Refresh the session and try again.',
    );

    this.logger.log(`Deep Work Session completed: ${id}. Score: ${score}`);

    if (session.goalId) {
      const goal = await this.prisma.goal.findUnique({
        where: { id: session.goalId },
      });
      if (goal) {
        const additionalHours = durationMinutes / 60;
        const newCurrentValue = Math.round((Number(goal.currentValue || 0) + additionalHours) * 100) / 100;
        const range = goal.target - goal.baseline;
        let newProgress = 0;
        if (range === 0) {
          newProgress = newCurrentValue >= goal.target ? 100 : 0;
        } else {
          const rawProgress = ((newCurrentValue - goal.baseline) / range) * 100;
          newProgress = Math.min(100, Math.max(0, Math.round(rawProgress)));
        }

        await this.prisma.goal.update({
          where: { id: session.goalId },
          data: {
            currentValue: newCurrentValue,
            progress: newProgress,
          },
        });
        this.logger.log(`Goal ${session.goalId} updated silently: currentValue=${newCurrentValue}, progress=${newProgress}%`);
      }
    }

    // Recalculate daily score
    await this.ceoScoreCalculator.recalculateDailyScore(
      userId,
      session.startTime,
    );

    return this.mapSession(completed);
  }

  async update(userId: string, id: string, dto: UpdateDeepWorkSessionDto) {
    const session = await this.prisma.deepWorkSession.findUnique({
      where: { id },
    });

    if (!session) {
      throw new NotFoundException(`Session with ID ${id} not found`);
    }

    if (session.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const isFinished =
      session.status === DeepWorkStatus.COMPLETED ||
      session.status === DeepWorkStatus.CANCELLED;

    if (isFinished) {
      // Completed sessions only allow output updates
      if (
        dto.goalId !== undefined ||
        dto.plannedDurationMinutes !== undefined
      ) {
        throw new BadRequestException(
          'Cannot edit configuration fields on a completed session',
        );
      }
    } else {
      if (dto.goalId !== undefined) {
        await this.validateGoal(userId, dto.goalId || undefined);
      }
    }

    const updated = await this.prisma.deepWorkSession.update({
      where: { id },
      data: {
        ...(dto.output !== undefined && { output: dto.output }),
        ...(dto.interruptions !== undefined && { interruptions: dto.interruptions }),
        ...(!isFinished &&
          dto.goalId !== undefined && { goalId: dto.goalId || null }),
        ...(!isFinished &&
          dto.plannedDurationMinutes !== undefined && {
            plannedDurationMinutes: dto.plannedDurationMinutes,
          }),
      },
      include: {
        goal: true,
      },
    });

    this.logger.log(`Deep Work Session updated: ${id}`);
    return this.mapSession(updated);
  }

  async getActive(userId: string) {
    const session = await this.prisma.deepWorkSession.findFirst({
      where: {
        userId,
        status: { in: [DeepWorkStatus.ACTIVE, DeepWorkStatus.PAUSED] },
      },
      include: {
        goal: true,
      },
    });

    if (!session) {
      return { active: false, session: null };
    }

    return { active: true, session: this.mapSession(session) };
  }

  async findOne(userId: string, id: string) {
    const session = await this.prisma.deepWorkSession.findUnique({
      where: { id },
      include: {
        goal: true,
      },
    });

    if (!session) {
      throw new NotFoundException(`Session with ID ${id} not found`);
    }

    if (session.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    return this.mapSession(session);
  }

  async findAll(userId: string, query: GetDeepWorkQueryDto) {
    const { skip, take, page, limit } = getPaginationOptions(query);

    const where: {
      userId: string;
      status?: DeepWorkStatus;
      startTime?: { gte?: Date; lte?: Date };
    } = { userId };
    if (query.status) {
      where.status = query.status;
    }
    if (query.from || query.to) {
      where.startTime = {};
      if (query.from) {
        where.startTime.gte = new Date(query.from);
      }
      if (query.to) {
        where.startTime.lte = new Date(query.to);
      }
    }

    const [data, total] = await Promise.all([
      this.prisma.deepWorkSession.findMany({
        where,
        orderBy: { startTime: 'desc' },
        skip,
        take,
        include: {
          goal: true,
        },
      }),
      this.prisma.deepWorkSession.count({ where }),
    ]);

    const mappedData = data.map((s) => this.mapSession(s));
    return createPaginatedResponse(mappedData, total, page, limit);
  }

  async getSummary(userId: string, query: DeepWorkSummaryQueryDto) {
    const from = new Date(query.from);
    const to = new Date(query.to);

    const sessions = await this.prisma.deepWorkSession.findMany({
      where: {
        userId,
        startTime: {
          gte: from,
          lte: to,
        },
        status: DeepWorkStatus.COMPLETED,
      },
    });

    const totalSessions = sessions.length;
    const totalMinutes = sessions.reduce(
      (sum, s) => sum + s.durationMinutes,
      0,
    );
    const totalInterruptions = sessions.reduce(
      (sum, s) => sum + s.interruptions,
      0,
    );
    const totalScore = sessions.reduce(
      (sum, s) => sum + (s.deepWorkScore ?? 0),
      0,
    );

    return {
      totalSessions,
      totalMinutes,
      averageDurationMinutes:
        totalSessions > 0
          ? Math.round((totalMinutes / totalSessions) * 100) / 100
          : 0,
      averageInterruptions:
        totalSessions > 0
          ? Math.round((totalInterruptions / totalSessions) * 100) / 100
          : 0,
      averageDeepWorkScore:
        totalSessions > 0
          ? Math.round((totalScore / totalSessions) * 100) / 100
          : 0,
    };
  }

  async getWeeklyHistory(userId: string, query: DeepWorkWeeklyHistoryQueryDto) {
    // 1. Find user's earliest activity or deep work session or user creation date to establish Week 1
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { createdAt: true },
    });

    const earliestActivity = await this.prisma.activity.findFirst({
      where: { userId },
      orderBy: { startedAt: 'asc' },
      select: { startedAt: true },
    });

    const earliestDeepWork = await this.prisma.deepWorkSession.findFirst({
      where: { userId },
      orderBy: { startTime: 'asc' },
      select: { startTime: true },
    });

    let firstDate = user?.createdAt || new Date();
    if (earliestActivity?.startedAt && earliestActivity.startedAt < firstDate) {
      firstDate = earliestActivity.startedAt;
    }
    if (earliestDeepWork?.startTime && earliestDeepWork.startTime < firstDate) {
      firstDate = earliestDeepWork.startTime;
    }

    const getSunday = (d: Date) => {
      const date = new Date(d);
      const day = date.getDay();
      const diff = date.getDate() - day;
      const sun = new Date(date.setDate(diff));
      sun.setHours(0, 0, 0, 0);
      return sun;
    };

    const firstSunday = getSunday(firstDate);
    const today = new Date();
    const todaySunday = getSunday(today);

    // Generate weeks
    const weeks: Array<{
      weekNumber: number;
      startDate: Date;
      endDate: Date;
      label: string;
    }> = [];

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const formatDayMonth = (d: Date) => {
      return `${d.getDate().toString().padStart(2, '0')} ${monthNames[d.getMonth()]}`;
    };

    const tempSun = new Date(firstSunday);
    let weekIndex = 1;
    while (tempSun <= todaySunday) {
      const sun = new Date(tempSun);
      const sat = new Date(sun);
      sat.setDate(sun.getDate() + 6);
      sat.setHours(23, 59, 59, 999);

      weeks.push({
        weekNumber: weekIndex,
        startDate: sun,
        endDate: sat,
        label: `Week ${weekIndex} (${formatDayMonth(sun)} - ${formatDayMonth(sat)})`,
      });

      tempSun.setDate(tempSun.getDate() + 7);
      weekIndex++;
    }

    // Default to the current week (latest week in the list) if none requested
    let selectedWeek = weeks[weeks.length - 1];
    if (query.week) {
      const cleanWeekStr = query.week.replace('Week ', '').trim();
      const num = parseInt(cleanWeekStr, 10);
      const found = weeks.find((w) => w.weekNumber === num);
      if (found) {
        selectedWeek = found;
      }
    }

    // Determine target range for database query
    let queryFrom = selectedWeek ? selectedWeek.startDate : firstSunday;
    let queryTo = selectedWeek ? selectedWeek.endDate : today;

    // Override if Date range filter is provided
    if (query.from) {
      const parsedFrom = new Date(query.from);
      if (!isNaN(parsedFrom.getTime())) {
        queryFrom = parsedFrom;
      }
    }
    if (query.to) {
      const parsedTo = new Date(query.to);
      if (!isNaN(parsedTo.getTime())) {
        queryTo = parsedTo;
        queryTo.setHours(23, 59, 59, 999);
      }
    }

    // Query matching deep work sessions
    const where: any = {
      userId,
      startTime: {
        gte: queryFrom,
        lte: queryTo,
      },
      status: 'COMPLETED',
    };

    if (query.goalId && query.goalId !== 'All') {
      where.goalId = query.goalId;
    }

    if (query.minDuration) {
      const minDur = parseInt(query.minDuration, 10);
      if (!isNaN(minDur)) {
        where.durationMinutes = {
          gte: minDur,
        };
      }
    }

    const sessions = await this.prisma.deepWorkSession.findMany({
      where,
      orderBy: { startTime: 'asc' },
      include: { goal: true },
    });

    const mappedSessions = sessions.map((s) => this.mapSession(s));

    // If we have a selected week, populate day-by-day focus stats (7 columns)
    let days: any[] = [];
    if (selectedWeek) {
      const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      for (let j = 0; j < 7; j++) {
        const dayDate = new Date(selectedWeek.startDate);
        dayDate.setDate(selectedWeek.startDate.getDate() + j);
        dayDate.setHours(0, 0, 0, 0);

        const normalizedToday = new Date(today);
        normalizedToday.setHours(0, 0, 0, 0);
        const isFuture = dayDate.getTime() > normalizedToday.getTime();

        // Calculate total focused minutes for this day
        const dayStart = new Date(dayDate);
        const dayEnd = new Date(dayDate);
        dayEnd.setHours(23, 59, 59, 999);

        const daySessions = mappedSessions.filter((s) => {
          const sTime = s.startedAt ? new Date(s.startedAt) : null;
          return sTime && sTime >= dayStart && sTime <= dayEnd;
        });

        const totalMins = isFuture
          ? 0
          : daySessions.reduce((sum, s) => sum + (s.durationMinutes || 0), 0);

        days.push({
          date: dayDate.toISOString().split('T')[0],
          dayName: daysOfWeek[j],
          dateStr: formatDayMonth(dayDate),
          minutes: totalMins,
          isFuture,
        });
      }
    }

    return {
      weeks: weeks.map((w) => ({
        weekNumber: w.weekNumber,
        label: w.label,
        startDate: w.startDate.toISOString().split('T')[0],
        endDate: w.endDate.toISOString().split('T')[0],
      })),
      selectedWeek: selectedWeek
        ? {
            weekNumber: selectedWeek.weekNumber,
            label: selectedWeek.label,
            startDate: selectedWeek.startDate.toISOString().split('T')[0],
            endDate: selectedWeek.endDate.toISOString().split('T')[0],
            days,
            sessions: mappedSessions,
          }
        : null,
    };
  }
}

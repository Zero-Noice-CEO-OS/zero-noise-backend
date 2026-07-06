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
import { DeepWorkScoreService } from './deep-work-score.service';
import { CeoScoreCalculator } from '../../../shared/calculators/ceo-score/ceo-score.calculator';
import {
  getPaginationOptions,
  createPaginatedResponse,
} from '../../../shared/pagination/pagination.util';
import { DeepWorkStatus } from '@prisma/client';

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

  async pause(userId: string, id: string, dto: PauseDeepWorkSessionDto) {
    const session = await this.prisma.deepWorkSession.findUnique({
      where: { id },
    });

    if (!session) {
      throw new NotFoundException(`Session with ID ${id} not found`);
    }

    if (session.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    if (session.status !== DeepWorkStatus.ACTIVE) {
      throw new BadRequestException('Cannot pause an inactive session');
    }

    const updated = await this.prisma.deepWorkSession.update({
      where: { id },
      data: {
        status: DeepWorkStatus.PAUSED,
        lastPausedAt: new Date(),
        pauseCount: session.pauseCount + 1,
        interruptions: session.interruptions + 1, // pausing counts as an interruption
      },
    });

    this.logger.log(
      `Deep Work Session paused: ${id}. Reason: ${dto.reason || 'None'}`,
    );
    return this.mapSession(updated);
  }

  async resume(userId: string, id: string) {
    const session = await this.prisma.deepWorkSession.findUnique({
      where: { id },
    });

    if (!session) {
      throw new NotFoundException(`Session with ID ${id} not found`);
    }

    if (session.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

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

    const updated = await this.prisma.deepWorkSession.update({
      where: { id },
      data: {
        status: DeepWorkStatus.ACTIVE,
        pausedDurationMinutes: session.pausedDurationMinutes + pausedMins,
        lastPausedAt: null,
      },
    });

    this.logger.log(`Deep Work Session resumed: ${id}`);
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

    const score = this.scoreService.calculateScore(
      durationMinutes,
      dto.interruptions,
    );

    const completed = await this.prisma.deepWorkSession.update({
      where: { id },
      data: {
        endTime: now,
        durationMinutes,
        interruptions: dto.interruptions,
        deepWorkScore: score,
        output: dto.output,
        status: DeepWorkStatus.COMPLETED,
        lastPausedAt: null,
        pausedDurationMinutes: totalPausedMins,
      },
      include: {
        goal: true,
      },
    });

    this.logger.log(`Deep Work Session completed: ${id}. Score: ${score}`);

    if (session.goalId) {
      const goal = await this.prisma.goal.findUnique({
        where: { id: session.goalId },
      });
      if (goal) {
        const additionalHours = durationMinutes / 60;
        const newCurrentValue = Number(goal.currentValue || 0) + additionalHours;
        const targetValue = Number(goal.target || 1);
        const newProgress = Math.min(100, Math.round((newCurrentValue / targetValue) * 100));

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
}

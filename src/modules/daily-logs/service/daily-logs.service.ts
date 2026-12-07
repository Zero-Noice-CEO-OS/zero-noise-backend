import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateMorningCheckInDto } from '../dto/create-morning-check-in.dto';
import { UpdateEveningReviewDto } from '../dto/update-evening-review.dto';
import { GetDailyLogsQueryDto } from '../dto/get-daily-logs-query.dto';
import { CeoScoreCalculator } from '../../../shared/calculators/ceo-score/ceo-score.calculator';
import {
  getPaginationOptions,
  createPaginatedResponse,
} from '../../../shared/pagination/pagination.util';
import { DateUtil } from '../../../common/utils/date.util';
import { DEFAULT_ENERGY } from '../../../common/utils/energy.util';

@Injectable()
export class DailyLogsService {
  private readonly logger = new Logger(DailyLogsService.name);

  constructor(
    private prisma: PrismaService,
    private ceoScoreCalculator: CeoScoreCalculator,
  ) {}

  private parseDateString(dateStr: string): Date {
    const parsed = DateUtil.toLocalCalendarDate(dateStr);
    if (!parsed) {
      throw new BadRequestException('Invalid date format');
    }
    return parsed;
  }

  async upsertMorningCheckIn(userId: string, dto: CreateMorningCheckInDto) {
    const logDateOnly = this.parseDateString(dto.date);

    const today = new Date();
    const todayOnly = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
    );
    if (logDateOnly > todayOnly) {
      throw new BadRequestException('Date cannot be in the future');
    }

    const dateForReading = new Date(new Date(dto.date).toISOString().slice(0, 10) + 'T00:00:00Z');
    const reading = dto.energy == null ? await this.prisma.wearableReading.findUnique({
      where: { userId_date: { userId, date: dateForReading } },
      select: { energy: true },
    }) : null;
    const energy = dto.energy ?? reading?.energy;
    const log = await this.prisma.dailyLog.upsert({
      where: {
        userId_date: {
          userId,
          date: logDateOnly,
        },
      },
      update: {
        energy,
        topPriorities: dto.topPriorities,
        mainSkill: dto.mainSkill,
        risks: dto.risks ?? null,
      },
      create: {
        userId,
        date: logDateOnly,
        energy: energy ?? DEFAULT_ENERGY,
        topPriorities: dto.topPriorities,
        mainSkill: dto.mainSkill,
        risks: dto.risks ?? null,
        ceoScore: 0,
      },
    });

    const score = await this.ceoScoreCalculator.recalculateDailyScore(
      userId,
      logDateOnly,
    );
    log.ceoScore = score;

    this.logger.log(
      `Morning Check-in logged. User: ${userId}, Date: ${dto.date}, CEO Score: ${score}`,
    );
    return log;
  }

  async updateEveningReview(
    userId: string,
    dateStr: string,
    dto: UpdateEveningReviewDto,
  ) {
    const logDateOnly = this.parseDateString(dateStr);

    const log = await this.prisma.dailyLog.findFirst({
      // findFirst, not findUnique: Prisma batches concurrent findUnique calls and then
      // misses @db.Date rows keyed by local midnight when the server is not on UTC
      where: { userId, date: logDateOnly },
    });

    if (!log) {
      throw new NotFoundException(
        'Daily log not found for this date. Perform Morning Check-in first.',
      );
    }

    const updatedLog = await this.prisma.dailyLog.update({
      where: {
        userId_date: {
          userId,
          date: logDateOnly,
        },
      },
      data: {
        wins: dto.wins ?? null,
        misses: dto.misses ?? null,
        lessons: dto.lessons ?? null,
        tomorrowPriorities: dto.tomorrowPriorities ?? null,
      },
    });

    const score = await this.ceoScoreCalculator.recalculateDailyScore(
      userId,
      logDateOnly,
    );
    updatedLog.ceoScore = score;

    this.logger.log(
      `Evening Review logged. User: ${userId}, Date: ${dateStr}, CEO Score: ${score}`,
    );
    return updatedLog;
  }

  async getLogs(userId: string, query: GetDailyLogsQueryDto) {
    const { skip, take, page, limit } = getPaginationOptions(query);

    const where: { userId: string; date?: { gte?: Date; lte?: Date } } = {
      userId,
    };
    if (query.from || query.to) {
      where.date = {};
      if (query.from) {
        where.date.gte = this.parseDateString(query.from);
      }
      if (query.to) {
        where.date.lte = this.parseDateString(query.to);
      }
    }

    const [data, total] = await Promise.all([
      this.prisma.dailyLog.findMany({
        where,
        orderBy: { date: 'desc' },
        skip,
        take,
      }),
      this.prisma.dailyLog.count({ where }),
    ]);

    return createPaginatedResponse(data, total, page, limit);
  }

  async getSingleLog(userId: string, dateStr: string) {
    const logDateOnly = this.parseDateString(dateStr);

    const log = await this.prisma.dailyLog.findFirst({
      // findFirst, not findUnique: Prisma batches concurrent findUnique calls and then
      // misses @db.Date rows keyed by local midnight when the server is not on UTC
      where: { userId, date: logDateOnly },
    });

    if (!log) {
      return null;
    }

    return log;
  }
}

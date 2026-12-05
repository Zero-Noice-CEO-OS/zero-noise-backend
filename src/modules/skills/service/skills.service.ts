import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateSkillDto } from '../dto/create-skill.dto';
import { UpdateSkillDto } from '../dto/update-skill.dto';
import { CreateSkillEntryDto } from '../dto/create-skill-entry.dto';
import { UpdateSkillEntryDto } from '../dto/update-skill-entry.dto';
import { GetSkillsQueryDto } from '../dto/get-skills-query.dto';
import { GetSkillEntriesQueryDto } from '../dto/get-skill-entries-query.dto';
import { SkillSummaryQueryDto } from '../dto/skill-summary-query.dto';
import { CapabilityScoreCalculator } from '../../../shared/calculators/capability/capability-score.calculator';
import { CompoundIndexCalculator } from '../../../shared/calculators/capability/compound-index.calculator';
import { SkillTrendService } from './skill-trend.service';
import { SkillStreakService } from './skill-streak.service';
import { CeoScoreCalculator } from '../../../shared/calculators/ceo-score/ceo-score.calculator';
import { ProductivityMetricsService } from '../../../shared/services/productivity-metrics.service';
import {
  getPaginationOptions,
  createPaginatedResponse,
} from '../../../shared/pagination/pagination.util';

@Injectable()
export class SkillsService {
  private readonly logger = new Logger(SkillsService.name);

  constructor(
    private prisma: PrismaService,
    private capabilityCalculator: CapabilityScoreCalculator,
    private compoundIndexCalculator: CompoundIndexCalculator,
    private trendService: SkillTrendService,
    private streakService: SkillStreakService,
    private ceoScoreCalculator: CeoScoreCalculator,
    private metricsService: ProductivityMetricsService,
  ) {}

  private parseDate(dateStr: string): Date {
    const parsed = new Date(dateStr);
    if (isNaN(parsed.getTime())) {
      throw new BadRequestException('Invalid date format');
    }
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }

  private validateAttributes(dto: {
    speed?: number;
    quality?: number;
    consistency?: number;
    depth?: number;
    retention?: number;
    application?: number;
    confidence?: number;
  }) {
    const attrs = [
      dto.speed,
      dto.quality,
      dto.consistency,
      dto.depth,
      dto.retention,
      dto.application,
      dto.confidence,
    ];
    for (const val of attrs) {
      if (val !== undefined && (val < 0 || val > 10)) {
        throw new BadRequestException(
          'Score attributes must be between 0 and 10',
        );
      }
    }
  }

  async create(userId: string, dto: CreateSkillDto) {
    const existing = await this.prisma.skill.findUnique({
      where: {
        userId_name: {
          userId,
          name: dto.name,
        },
      },
    });

    if (existing && !existing.archived) {
      throw new ConflictException('Skill with this name already exists');
    }

    if (existing && existing.archived) {
      // Restore archived skill
      const restored = await this.prisma.skill.update({
        where: { id: existing.id },
        data: {
          archived: false,
          baselineScore: dto.baselineScore,
          currentScore: dto.baselineScore,
        },
      });
      return restored;
    }

    const skill = await this.prisma.skill.create({
      data: {
        userId,
        name: dto.name,
        baselineScore: dto.baselineScore,
        currentScore: dto.baselineScore,
      },
    });

    this.logger.log(`Skill created: ${skill.id} for user ${userId}`);
    return skill;
  }

  async update(userId: string, id: string, dto: UpdateSkillDto) {
    const skill = await this.prisma.skill.findUnique({
      where: { id },
    });

    if (!skill) {
      throw new NotFoundException(`Skill with ID ${id} not found`);
    }

    if (skill.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    // Check name uniqueness if changed
    if (dto.name !== skill.name) {
      const existing = await this.prisma.skill.findUnique({
        where: {
          userId_name: {
            userId,
            name: dto.name,
          },
        },
      });
      if (existing && !existing.archived) {
        throw new ConflictException(
          'Another active skill already uses this name',
        );
      }
    }

    const updated = await this.prisma.skill.update({
      where: { id },
      data: { name: dto.name },
    });

    this.logger.log(`Skill updated: ${id}`);
    return updated;
  }

  async archive(userId: string, id: string) {
    const skill = await this.prisma.skill.findUnique({
      where: { id },
    });

    if (!skill) {
      throw new NotFoundException(`Skill with ID ${id} not found`);
    }

    if (skill.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const archived = await this.prisma.skill.update({
      where: { id },
      data: { archived: true },
    });

    this.logger.log(`Skill archived: ${id}`);
    return archived;
  }

  async createEntry(userId: string, skillId: string, dto: CreateSkillEntryDto) {
    const date = this.parseDate(dto.date);
    const today = new Date();
    const todayOnly = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
    );
    if (date > todayOnly) {
      throw new BadRequestException('Date cannot be in the future');
    }

    const skill = await this.prisma.skill.findUnique({
      where: { id: skillId },
    });

    if (!skill) {
      throw new NotFoundException(`Skill with ID ${skillId} not found`);
    }

    if (skill.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    this.validateAttributes(dto);

    const calculatedScore = this.capabilityCalculator.calculate({
      speed: dto.speed,
      quality: dto.quality,
      consistency: dto.consistency,
      depth: dto.depth,
      retention: dto.retention,
      application: dto.application,
      confidence: dto.confidence,
    });

    const scoreDiff = calculatedScore - skill.currentScore;
    const cappedScore = Math.round((skill.currentScore + (Math.abs(scoreDiff) > 1.0 ? Math.sign(scoreDiff) * 1.0 : scoreDiff)) * 100) / 100;

    const [entry] = await this.prisma.$transaction([
      this.prisma.skillEntry.create({
        data: {
          skillId,
          userId,
          date,
          speed: dto.speed,
          quality: dto.quality,
          consistency: dto.consistency,
          depth: dto.depth,
          retention: dto.retention,
          application: dto.application,
          confidence: dto.confidence,
          notes: dto.notes || null,
        },
      }),
      this.prisma.skill.update({
        where: { id: skillId },
        data: { currentScore: cappedScore },
      }),
    ]);

    this.logger.log(
      `Skill entry created: ${entry.id}. Skill capability updated to: ${calculatedScore}`,
    );

    // Recalculate daily score
    await this.ceoScoreCalculator.recalculateDailyScore(userId, date);

    return entry;
  }

  async updateEntry(userId: string, entryId: string, dto: UpdateSkillEntryDto) {
    const entry = await this.prisma.skillEntry.findUnique({
      where: { id: entryId },
    });

    if (!entry) {
      throw new NotFoundException(`Skill Entry with ID ${entryId} not found`);
    }

    if (entry.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const date = dto.date ? this.parseDate(dto.date) : entry.date;
    const today = new Date();
    const todayOnly = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
    );
    if (date > todayOnly) {
      throw new BadRequestException('Date cannot be in the future');
    }

    this.validateAttributes(dto);

    const speed = dto.speed !== undefined ? dto.speed : entry.speed;
    const quality = dto.quality !== undefined ? dto.quality : entry.quality;
    const consistency =
      dto.consistency !== undefined ? dto.consistency : entry.consistency;
    const depth = dto.depth !== undefined ? dto.depth : entry.depth;
    const retention =
      dto.retention !== undefined ? dto.retention : entry.retention;
    const application =
      dto.application !== undefined ? dto.application : entry.application;
    const confidence =
      dto.confidence !== undefined ? dto.confidence : entry.confidence;

    const calculatedScore = this.capabilityCalculator.calculate({
      speed,
      quality,
      consistency,
      depth,
      retention,
      application,
      confidence,
    });

    const skill = await this.prisma.skill.findUnique({
      where: { id: entry.skillId },
    });
    if (!skill) {
      throw new NotFoundException(`Skill not found`);
    }

    const scoreDiff = calculatedScore - skill.currentScore;
    const cappedScore = Math.round((skill.currentScore + (Math.abs(scoreDiff) > 1.0 ? Math.sign(scoreDiff) * 1.0 : scoreDiff)) * 100) / 100;

    const oldDate = entry.date;

    const [updatedEntry] = await this.prisma.$transaction([
      this.prisma.skillEntry.update({
        where: { id: entryId },
        data: {
          date,
          speed,
          quality,
          consistency,
          depth,
          retention,
          application,
          confidence,
          ...(dto.notes !== undefined && { notes: dto.notes || null }),
        },
      }),
      this.prisma.skill.update({
        where: { id: entry.skillId },
        data: { currentScore: cappedScore },
      }),
    ]);

    this.logger.log(
      `Skill entry updated: ${entryId}. Skill capability updated to: ${calculatedScore}`,
    );

    // Recalculate for dates
    await this.ceoScoreCalculator.recalculateDailyScore(userId, date);
    if (oldDate.toDateString() !== date.toDateString()) {
      await this.ceoScoreCalculator.recalculateDailyScore(userId, oldDate);
    }

    return updatedEntry;
  }

  async findOne(userId: string, id: string) {
    const skill = await this.prisma.skill.findUnique({
      where: { id },
    });

    if (!skill) {
      throw new NotFoundException(`Skill with ID ${id} not found`);
    }

    if (skill.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    // Latest 10 entries
    const latestEntries = await this.prisma.skillEntry.findMany({
      where: { skillId: id },
      orderBy: { date: 'desc' },
      take: 10,
    });

    // Score averages array for trend calculation
    const scores = latestEntries.map((e) => {
      return (
        (e.speed +
          e.quality +
          e.consistency +
          e.depth +
          e.retention +
          e.application +
          e.confidence) /
        7
      );
    });

    const trend = this.trendService.calculateTrend(scores);

    return {
      ...skill,
      latestEntries,
      trend,
      currentCapability: skill.currentScore,
    };
  }

  async findAll(userId: string, query: GetSkillsQueryDto) {
    const { skip, take, page, limit } = getPaginationOptions(query);

    const sortBy = query.sortBy || 'name';
    const order = query.order || 'asc';

    const [data, total] = await Promise.all([
      this.prisma.skill.findMany({
        where: { userId, archived: false },
        orderBy: { [sortBy]: order },
        skip,
        take,
      }),
      this.prisma.skill.count({ where: { userId, archived: false } }),
    ]);

    return createPaginatedResponse(data, total, page, limit);
  }

  async findEntries(
    userId: string,
    skillId: string,
    query: GetSkillEntriesQueryDto,
  ) {
    const skill = await this.prisma.skill.findUnique({
      where: { id: skillId },
    });

    if (!skill) {
      throw new NotFoundException(`Skill with ID ${skillId} not found`);
    }

    if (skill.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const { skip, take, page, limit } = getPaginationOptions(query);
    const sortBy = query.sortBy || 'date';
    const order = query.order || 'desc';

    const [data, total] = await Promise.all([
      this.prisma.skillEntry.findMany({
        where: { skillId },
        orderBy: { [sortBy]: order },
        skip,
        take,
      }),
      this.prisma.skillEntry.count({ where: { skillId } }),
    ]);

    return createPaginatedResponse(data, total, page, limit);
  }

  async getSummary(userId: string, query: SkillSummaryQueryDto) {
    const from = new Date(query.from);
    const to = new Date(query.to);

    const activeSkills = await this.prisma.skill.findMany({
      where: { userId, archived: false },
    });

    const entries = await this.prisma.skillEntry.findMany({
      where: {
        userId,
        date: {
          gte: from,
          lte: to,
        },
      },
    });

    const count = activeSkills.length;
    const averageScore =
      count > 0
        ? activeSkills.reduce((sum, s) => sum + s.currentScore, 0) / count
        : 0;

    let averageCapability = 0;
    if (entries.length > 0) {
      const sum = entries.reduce((total, e) => {
        return (
          total +
          (e.speed +
            e.quality +
            e.consistency +
            e.depth +
            e.retention +
            e.application +
            e.confidence) /
            7
        );
      }, 0);
      averageCapability = sum / entries.length;
    }

    // Monthly growth calculation
    const today = new Date();
    const startOfThisMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const startOfLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const endOfLastMonth = new Date(today.getFullYear(), today.getMonth(), 0, 23, 59, 59, 999);

    const [thisMonthEntries, lastMonthEntries] = await Promise.all([
      this.prisma.skillEntry.findMany({
        where: {
          userId,
          date: { gte: startOfThisMonth },
        },
      }),
      this.prisma.skillEntry.findMany({
        where: {
          userId,
          date: { gte: startOfLastMonth, lte: endOfLastMonth },
        },
      }),
    ]);

    const getEntriesAverage = (entriesList: typeof entries) => {
      if (entriesList.length === 0) return 0;
      const sum = entriesList.reduce((total, e) => {
        return (
          total +
          (e.speed +
            e.quality +
            e.consistency +
            e.depth +
            e.retention +
            e.application +
            e.confidence) /
            7
        );
      }, 0);
      return sum / entriesList.length;
    };

    const thisMonthAvg = getEntriesAverage(thisMonthEntries);
    const lastMonthAvg = getEntriesAverage(lastMonthEntries);
    const monthlyGrowth = lastMonthEntries.length > 0 ? thisMonthAvg - lastMonthAvg : 0;

    // Top and Weakest
    const sortedSkills = [...activeSkills].sort(
      (a, b) => b.currentScore - a.currentScore,
    );
    const topSkills = sortedSkills
      .slice(0, 3)
      .map((s) => ({ name: s.name, score: s.currentScore, currentScore: s.currentScore }));
    const weakestSkills = [...sortedSkills]
      .reverse()
      .slice(0, 3)
      .map((s) => ({ name: s.name, score: s.currentScore, currentScore: s.currentScore }));

    const metrics = await this.metricsService.getSkillMetrics(userId);

    // Compound Index (PRD Section 8: 7-day rolling improvement across priority skills)
    const today = new Date();
    const todayOnly = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
    );

    // Priority skills = active skills whose name matches today's DailyLog.mainSkill,
    // plus all active skills (the engine treats active skills as priority candidates).
    const dailyLog = await this.prisma.dailyLog.findUnique({
      where: { userId_date: { userId, date: todayOnly } },
      select: { mainSkill: true },
    });
    const mainSkillName = dailyLog?.mainSkill;

    const prioritySkills = activeSkills.filter(
      (s) => mainSkillName === undefined || mainSkillName === null || s.name === mainSkillName,
    );

    // All entries for priority skills (no date filter — calculator handles windows).
    const prioritySkillIds = new Set(prioritySkills.map((s) => s.id));
    const priorityEntries = await this.prisma.skillEntry.findMany({
      where: {
        userId,
        skillId: { in: Array.from(prioritySkillIds) },
      },
    });

    const compoundIndex = this.compoundIndexCalculator.calculate({
      entries: priorityEntries,
      prioritySkills: prioritySkills.map((s) => ({
        id: s.id,
        name: s.name,
        baselineScore: s.baselineScore,
        currentScore: s.currentScore,
      })),
      today: todayOnly,
    });

    return {
      averageScore: Math.round(averageScore * 100) / 100,
      totalTracked: count,
      monthlyGrowth: Math.round(monthlyGrowth * 100) / 100,
      capabilitySummary: {
        currentCapability: Math.round(averageScore * 100) / 100,
        averageCapability: Math.round(averageCapability * 100) / 100,
      },
      compoundIndex: {
        value: compoundIndex.compoundIndex,
        percentageDelta: compoundIndex.percentageDelta,
        previous7DayAvg: compoundIndex.previous7DayAvg,
        current7DayAvg: compoundIndex.current7DayAvg,
        compoundingStatus: compoundIndex.compoundingStatus,
        prioritySkillsBreakdown: compoundIndex.prioritySkillsBreakdown,
        dailyBreakdown: compoundIndex.dailyBreakdown,
      },
      topSkills,
      weakestSkills,
      practiceFrequency: entries.length,
      currentStreak: metrics.currentStreak,
      trendSummary: metrics.trend,
    };
  }
}

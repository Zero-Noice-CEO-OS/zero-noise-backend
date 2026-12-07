import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import ICAL from 'ical.js';
import { PrismaService } from '../../prisma/prisma.service';
import { ActivityAutoCategorizationService } from '../activities/service/activity-auto-categorization.service';
import { CeoScoreCalculator } from '../../shared/calculators/ceo-score/ceo-score.calculator';
import { utcDate } from './v2-validation';

const DAY_MS = 86400000;

function calendarDate(time: ICAL.Time, timezone: string) {
  if (time.zone.tzid !== 'floating') return time.toJSDate();
  const local = Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second);
  const formatter = new Intl.DateTimeFormat('en', {
    timeZone: timezone, year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23',
  });
  let guess = local;
  for (let i = 0; i < 2; i++) {
    const values = Object.fromEntries(formatter.formatToParts(guess).map(({ type, value }) => [type, +value]));
    const represented = Date.UTC(values.year, values.month - 1, values.day, values.hour, values.minute, values.second);
    guess += local - represented;
  }
  return new Date(guess);
}

export function parseCalendar(contents: string, timezone: string, from: Date, until: Date) {
  const blocks = new Map<string, { sourceKey: string; title: string; startsAt: Date; endsAt: Date }>();
  const calendar = new ICAL.Component(ICAL.parse(contents));
  if (calendar.name !== 'vcalendar') throw new Error('Expected a VCALENDAR export.');
  const events = calendar.getAllSubcomponents('vevent').map((entry) => new ICAL.Event(entry));
  let totalIterations = 0;
  const overrides = new Map<string, ICAL.Event[]>();
  for (const event of events) {
    if (!event.isRecurrenceException()) continue;
    overrides.set(event.uid, [...(overrides.get(event.uid) ?? []), event]);
  }

  for (const event of events) {
    if (event.isRecurrenceException() || !event.uid || !event.startDate || event.startDate.isDate ||
        event.component.getFirstPropertyValue('status') === 'CANCELLED') continue;
    for (const exception of overrides.get(event.uid) ?? []) event.relateException(exception);
    const zone = event.component.getFirstProperty('dtstart')?.getParameter('tzid');
    const eventZone = typeof zone === 'string' && event.startDate.zone.tzid === 'floating' ? zone : timezone;
    const iterator = event.isRecurring() ? event.iterator() : null;
    let occurrence: ICAL.Time | null = iterator ? iterator.next() : event.startDate;
    let iterations = 0;
    while (occurrence) {
      if (++iterations > 10000 || ++totalIterations > 30000) {
        throw new Error('This recurrence exceeds the import limit.');
      }
      const original = calendarDate(occurrence, eventZone);
      if (original >= until && !overrides.has(event.uid)) break;
      if (original >= new Date(until.getTime() + 366 * DAY_MS)) break;
      const details = iterator ? event.getOccurrenceDetails(occurrence) : {
        item: event, startDate: event.startDate, endDate: event.endDate,
      };
      if (details.item.component.getFirstPropertyValue('status') !== 'CANCELLED') {
        const startsAt = calendarDate(details.startDate, eventZone);
        const endsAt = calendarDate(details.endDate, eventZone);
        if (startsAt >= from && startsAt < until && endsAt > startsAt &&
            endsAt.getTime() - startsAt.getTime() <= DAY_MS) {
          const key = iterator ? [event.uid, original.toISOString()] : [event.uid];
          const sourceKey = createHash('sha256').update(JSON.stringify(key)).digest('hex');
          blocks.set(sourceKey, {
            sourceKey, title: (details.item.summary?.trim() || 'Calendar block').slice(0, 160), startsAt, endsAt,
          });
          if (blocks.size > 500) throw new Error('Choose a smaller range (up to 500 blocks).');
        }
      }
      occurrence = iterator?.next() ?? null;
    }
  }
  return [...blocks.values()].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

@Injectable()
export class CalendarService {
  private readonly logger = new Logger(CalendarService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly classifier: ActivityAutoCategorizationService,
    private readonly score: CeoScoreCalculator,
  ) {}

  list(userId: string) {
    return this.prisma.calendarBlock.findMany({ where: { userId }, orderBy: { endsAt: 'desc' }, take: 100 });
  }

  async import(userId: string, data: { calendar: string; target: string; from: string; to: string }) {
    const from = utcDate(data.from);
    const until = new Date(utcDate(data.to).getTime() + DAY_MS);
    if (until <= from || until.getTime() - from.getTime() > 366 * DAY_MS) {
      throw new BadRequestException('Choose a date range of up to one year.');
    }
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
    let blocks: ReturnType<typeof parseCalendar>;
    try {
      blocks = parseCalendar(data.calendar, user.timezone, from, until);
    } catch (err) {
      const message = err instanceof Error && /import limit|smaller range/.test(err.message)
        ? err.message : 'Could not read that calendar export. Check the file and its timezones.';
      throw new BadRequestException(message);
    }
    const added = await this.prisma.calendarBlock.createMany({
      data: blocks.map((block) => ({ ...block, userId, target: data.target })), skipDuplicates: true,
    });
    return { found: blocks.length, added: added.count, ...(await this.sync(userId)) };
  }

  async sync(userId: string) {
    const now = new Date();
    const ready = await this.prisma.calendarBlock.findMany({
      where: { userId, appliedAt: null, endsAt: { lte: now } }, orderBy: { endsAt: 'asc' }, take: 500,
    });
    let logged = 0;
    const days = new Set<string>();
    for (const block of ready) {
      const applied = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.calendarBlock.updateMany({
          where: { id: block.id, userId, appliedAt: null }, data: { appliedAt: now },
        });
        if (!claimed.count) return 0;
        const durationMinutes = Math.max(1, Math.round((block.endsAt.getTime() - block.startsAt.getTime()) / 60000));
        if (block.target === 'deep-work') {
          await tx.deepWorkSession.create({ data: {
            userId, startTime: block.startsAt, endTime: block.endsAt, output: block.title,
            status: 'COMPLETED', durationMinutes, plannedDurationMinutes: durationMinutes,
          } });
        } else {
          const { category } = this.classifier.autoCategorize({ title: block.title });
          await tx.activity.create({ data: {
            userId, title: block.title, category, durationMinutes, valueScore: 3,
            startedAt: block.startsAt, endedAt: block.endsAt,
          } });
        }
        return 1;
      });
      logged += applied;
      if (applied) days.add(block.startsAt.toISOString().slice(0, 10));
    }
    for (const day of days) {
      await this.score.recalculateDailyScore(userId, utcDate(day)).catch(() => {
        this.logger.warn('Could not refresh the daily score after syncing a calendar block.');
      });
    }
    return { logged };
  }
}

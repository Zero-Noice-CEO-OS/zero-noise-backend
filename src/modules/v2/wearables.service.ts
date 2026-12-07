import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service';
import { dateInTimezone, day, utcDate } from './v2-validation';

export interface WearableInput {
  date: string;
  sleepMinutes?: number;
  recovery?: number;
}

const readiness = z.object({ data: z.array(z.object({ day, score: z.number().int().min(0).max(100).nullish() })) });
const sleep = z.object({ data: z.array(z.object({
  day, type: z.string(), total_sleep_duration: z.number().nonnegative().nullish(),
})) });

export function estimateDailyEnergy(reading: WearableInput) {
  const inputs = [
    reading.sleepMinutes === undefined ? undefined : Math.min(10, reading.sleepMinutes / 48),
    reading.recovery === undefined ? undefined : reading.recovery / 10,
  ].filter((score): score is number => score !== undefined);
  if (!inputs.length) throw new BadRequestException('Enter sleep minutes or a recovery score.');
  return Math.max(1, Math.round(inputs.reduce((sum, score) => sum + score, 0) / inputs.length));
}

@Injectable()
export class WearablesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
    const date = utcDate(dateInTimezone(new Date(), user.timezone));
    const [today, readings] = await Promise.all([
      this.prisma.wearableReading.findUnique({ where: { userId_date: { userId, date } } }),
      this.prisma.wearableReading.findMany({ where: { userId }, orderBy: { date: 'desc' }, take: 14 }),
    ]);
    return { today, readings };
  }

  async syncOura(userId: string, token: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
    const today = dateInTimezone(new Date(), user.timezone);
    const from = utcDate(today);
    from.setUTCDate(from.getUTCDate() - 6);
    const dates = { start_date: from.toISOString().slice(0, 10), end_date: today };
    async function collection(name: string, fields: string) {
      const query = new URLSearchParams({ ...dates, fields });
      const response = await fetch('https://api.ouraring.com/v2/usercollection/' + name + '?' + query, {
        headers: { Authorization: 'Bearer ' + token, 'User-Agent': 'ZeroNoise/2.0' },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error('Oura request failed');
      return response.json() as Promise<unknown>;
    }

    const readings = new Map<string, WearableInput>();
    try {
      const [recoveryData, sleepData] = await Promise.all([
        collection('daily_readiness', 'day,score'),
        collection('sleep', 'day,type,total_sleep_duration'),
      ]);
      for (const item of readiness.parse(recoveryData).data) {
        if (item.score != null) readings.set(item.day, { date: item.day, recovery: item.score });
      }
      for (const item of sleep.parse(sleepData).data) {
        if (item.type === 'deleted' || !item.total_sleep_duration) continue;
        const reading = readings.get(item.day) ?? { date: item.day };
        reading.sleepMinutes = Math.min(1440, (reading.sleepMinutes ?? 0) + Math.max(1, Math.round(item.total_sleep_duration / 60)));
        readings.set(item.day, reading);
      }
    } catch {
      throw new ServiceUnavailableException('Could not sync Oura. Check the access token and its daily permission.');
    }
    return this.sync(userId, 'oura', [...readings.values()].filter((entry) => entry.date >= dates.start_date && entry.date <= today));
  }

  async sync(userId: string, source: string, entries: WearableInput[]) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
    const today = dateInTimezone(new Date(), user.timezone);
    const unique = new Map(entries.map((entry) => [entry.date, entry]));
    const readings = [...unique.values()].map((entry) => {
      if (entry.date > today) throw new BadRequestException('Wearable dates must be today or earlier.');
      return {
        userId, date: utcDate(entry.date), source, sleepMinutes: entry.sleepMinutes ?? null,
        recovery: entry.recovery ?? null, energy: estimateDailyEnergy(entry),
      };
    });
    await this.prisma.$transaction(readings.map((reading) =>
      this.prisma.wearableReading.upsert({
        where: { userId_date: { userId, date: reading.date } },
        create: reading,
        update: { source, sleepMinutes: reading.sleepMinutes, recovery: reading.recovery, energy: reading.energy },
      }),
    ));
    return { synced: readings.length };
  }
}

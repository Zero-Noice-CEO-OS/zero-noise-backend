import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

export function input<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new BadRequestException(result.error.issues.map((issue) => issue.message));
}

export const title = z.string().trim().min(1).max(160);
export const id = z.uuid();
export const day = z.iso.date();
export const voiceContext = z.enum(['activity', 'reflection', 'coach']);
export const minutes = z.number().int().min(1).max(1440);

export function utcDate(date: string) {
  return new Date(date + 'T00:00:00.000Z');
}

export function dateInTimezone(now: Date, timezone: string) {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en', {
      timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return [values.year, values.month, values.day].join('-');
}

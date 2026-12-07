import dayjs from 'dayjs';

/** Reads the calendar day (YYYY-MM-DD) a client sent, without letting the server timezone move it. */
function calendarParts(dateStr: string): [number, number, number] | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr ?? '');
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  const check = new Date(Date.UTC(year, month, day));
  if (check.getUTCMonth() !== month || check.getUTCDate() !== day) return null;
  return [year, month, day];
}

export const DateUtil = {
  /**
   * Midnight UTC of the given calendar day. Use when writing @db.Date columns that are
   * shown back to the user as-is, so "2026-12-07" is stored and returned as 2026-12-07.
   */
  toUtcCalendarDate(dateStr: string): Date | null {
    const parts = calendarParts(dateStr);
    return parts ? new Date(Date.UTC(...parts)) : null;
  },

  /**
   * Local-midnight of the given calendar day: the key DailyLog rows, CEO score and
   * review context use. Built from the day's parts so the server timezone cannot shift it.
   */
  toLocalCalendarDate(dateStr: string): Date | null {
    const parts = calendarParts(dateStr);
    return parts ? new Date(...parts) : null;
  },

  formatDate(date: Date | string, format = 'YYYY-MM-DD HH:mm:ss'): string {
    return dayjs(date).format(format);
  },

  getCurrentTimestamp(): string {
    return dayjs().toISOString();
  },

  addDays(date: Date | string, days: number): Date {
    return dayjs(date).add(days, 'day').toDate();
  },

  isBefore(dateA: Date | string, dateB: Date | string): boolean {
    return dayjs(dateA).isBefore(dayjs(dateB));
  },
};

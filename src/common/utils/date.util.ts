import dayjs from 'dayjs';

export const DateUtil = {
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

import { DateUtil } from './date.util';

/** What Postgres keeps of a Date written to a @db.Date column: its UTC calendar date. */
const storeAsDbDate = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

describe('DateUtil local calendar dates (DailyLog keys)', () => {
  it.each([
    '2026-12-07',
    '2026-01-01',
    '2026-03-29',
    '2026-10-25',
    '2028-02-29',
  ])(
    'reads back the day %s was saved under, whatever the server timezone',
    (day) => {
      const key = DateUtil.toLocalCalendarDate(day)!;
      const restored = DateUtil.fromStoredLocalDate(storeAsDbDate(key));
      expect(restored.getTime()).toBe(key.getTime());
      expect(DateUtil.formatDate(restored, 'YYYY-MM-DD')).toBe(day);
    },
  );
});

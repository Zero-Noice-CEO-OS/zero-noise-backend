import { parseCalendar } from './calendar.service';

const wrap = (events: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events, 'END:VCALENDAR'].join('\r\n');
const windowStart = new Date('2026-12-01T00:00:00Z');
const windowEnd = new Date('2026-12-31T00:00:00Z');

describe('Calendar import', () => {
  it('unfolds the event title and uses the event timezone', () => {
    const calendar = wrap([
      'BEGIN:VEVENT', 'UID:weekly-1', 'SUMMARY:Roadmap',
      ' planning', 'DTSTART;TZID=America/New_York:20261203T090000',
      'DTEND;TZID=America/New_York:20261203T100000', 'END:VEVENT',
    ]);
    expect(parseCalendar(calendar, 'UTC', windowStart, windowEnd)).toEqual([
      { sourceKey: expect.any(String), title: 'Roadmapplanning',
        startsAt: new Date('2026-12-03T14:00:00Z'), endsAt: new Date('2026-12-03T15:00:00Z') },
    ]);
  });

  it('expands bounded recurrences and skips exclusions, all-day and out-of-range events', () => {
    const calendar = wrap([
      'BEGIN:VEVENT', 'UID:series-1', 'SUMMARY:Focus block',
      'DTSTART:20261201T100000Z', 'DURATION:PT30M',
      'RRULE:FREQ=DAILY;COUNT=3', 'EXDATE:20261202T100000Z', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:day', 'SUMMARY:Holiday', 'DTSTART;VALUE=DATE:20261201', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:future', 'SUMMARY:Later', 'DTSTART:20270101T100000Z', 'DURATION:PT30M', 'END:VEVENT',
    ]);
    const blocks = parseCalendar(calendar, 'UTC', windowStart, windowEnd);
    expect(blocks.map((block) => block.startsAt.toISOString())).toEqual([
      '2026-12-01T10:00:00.000Z', '2026-12-03T10:00:00.000Z',
    ]);
    expect(new Set(blocks.map((block) => block.sourceKey)).size).toBe(2);
    expect(parseCalendar(calendar, 'UTC', windowStart, windowEnd)).toEqual(blocks);
  });
});

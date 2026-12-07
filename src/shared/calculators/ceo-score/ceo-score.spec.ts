import { ActivityCategory } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { CapabilityScoreCalculator as SkillCapabilityCalculator } from '../capability/capability-score.calculator';
import { CompoundIndexCalculator } from '../capability/compound-index.calculator';
import { CapabilityScoreCalculator } from './capability-score.calculator';
import { CeoScoreCalculator } from './ceo-score.calculator';
import { DeepWorkScoreCalculator } from './deep-work-score.calculator';
import { DisciplineScoreCalculator } from './discipline-score.calculator';
import { EnergyScoreCalculator } from './energy-score.calculator';
import { ExecutionScoreCalculator } from './execution-score.calculator';
import { FocusScoreCalculator } from './focus-score.calculator';
import { LeadershipScoreCalculator } from './leadership-score.calculator';
import { ReflectionScoreCalculator } from './reflection-score.calculator';

/** PRD Daily CEO Score weights: the 8 components add up to 100. */
const PRD_WEIGHTS = {
  focus: 15,
  energy: 10,
  deepWork: 15,
  execution: 15,
  capability: 15,
  leadership: 10,
  reflection: 10,
  discipline: 10,
};

const act = (
  category: ActivityCategory,
  valueScore: number,
  goalId: string | null = null,
) => ({ category, valueScore, goalId });

const skillEntry = (v: number) => ({
  speed: v,
  quality: v,
  consistency: v,
  depth: v,
  retention: v,
  application: v,
  confidence: v,
});

const energy = new EnergyScoreCalculator();
const focus = new FocusScoreCalculator();
const deepWork = new DeepWorkScoreCalculator();
const execution = new ExecutionScoreCalculator();
const capability = new CapabilityScoreCalculator();
const leadership = new LeadershipScoreCalculator();
const reflection = new ReflectionScoreCalculator();
const discipline = new DisciplineScoreCalculator();

const fullReflection = {
  hasWins: true,
  hasMisses: true,
  hasLessons: true,
  hasTomorrowPriorities: true,
};
const fullDiscipline = {
  hasMorningCheckIn: true,
  activities: [{ category: 'Build' }],
  completedSessionsCount: 1,
  skillEntriesCount: 1,
};

describe('Daily CEO Score components (PRD weights)', () => {
  it('weights add up to exactly 100', () => {
    expect(Object.values(PRD_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it('each component maxes out at its PRD weight and the maxima sum to 100', () => {
    const maxima = {
      focus: focus.calculate([act('Build', 5, 'g1'), act('Learn', 5, 'g1')]),
      energy: energy.calculate(10),
      deepWork: deepWork.calculate([{ deepWorkScore: 15 }]),
      execution: execution.calculate([
        act('Build', 5),
        act('Sell', 5),
        act('Lead', 5),
      ]),
      capability: capability.calculate([skillEntry(10)]),
      leadership: leadership.calculate([act('Lead', 5), act('Sell', 5)]),
      reflection: reflection.calculate(fullReflection),
      discipline: discipline.calculate(fullDiscipline),
    };
    expect(maxima).toEqual(PRD_WEIGHTS);
    expect(Object.values(maxima).reduce((a, b) => a + b, 0)).toBe(100);
  });

  describe('Focus (15): share of activities linked to a goal', () => {
    it('is 0 with no activities', () => {
      expect(focus.calculate([])).toBe(0);
    });
    it('scales the goal-linked share to 15', () => {
      expect(
        focus.calculate([
          act('Build', 3, 'g1'),
          act('Learn', 3),
          act('Maintain', 3),
        ]),
      ).toBeCloseTo(5);
      expect(
        focus.calculate([act('Build', 3, 'g1'), act('Sell', 3, 'g2')]),
      ).toBe(15);
      expect(focus.calculate([act('Build', 3), act('Sell', 3)])).toBe(0);
    });
  });

  describe('Energy (10): Morning Check-in energy', () => {
    it('uses the logged 1-10 energy as points', () => {
      expect(energy.calculate(1)).toBe(1);
      expect(energy.calculate(7)).toBe(7);
      expect(energy.calculate(10)).toBe(10);
    });
    it('clamps out-of-range values to 0-10', () => {
      expect(energy.calculate(14)).toBe(10);
      expect(energy.calculate(-3)).toBe(0);
    });
  });

  describe('Deep Work (15): sum of completed session scores', () => {
    it('sums session scores and treats a missing score as 0', () => {
      expect(
        deepWork.calculate([
          { deepWorkScore: 4 },
          { deepWorkScore: null },
          { deepWorkScore: 6 },
        ]),
      ).toBe(10);
    });
    it('caps at 15', () => {
      expect(
        deepWork.calculate([{ deepWorkScore: 12 }, { deepWorkScore: 9 }]),
      ).toBe(15);
      expect(deepWork.calculate([])).toBe(0);
    });
  });

  describe('Execution (15): value of Build, Sell and Lead work', () => {
    it('counts only Build, Sell and Lead', () => {
      expect(
        execution.calculate([
          act('Build', 4),
          act('Sell', 3),
          act('Lead', 2),
          act('Learn', 5),
          act('Maintain', 5),
          act('Waste', 5),
        ]),
      ).toBe(9);
    });
    it('caps at 15', () => {
      expect(
        execution.calculate([
          act('Build', 5),
          act('Build', 5),
          act('Sell', 5),
          act('Lead', 5),
        ]),
      ).toBe(15);
    });
  });

  describe('Capability Practice (15): weighted skill entry average scaled to 15', () => {
    it('is 0 with no skill entries', () => {
      expect(capability.calculate([])).toBe(0);
    });
    it('averages entries then scales /10 * 15', () => {
      // weighted 6 and 8 -> average 7 -> 10.5
      expect(capability.calculate([skillEntry(6), skillEntry(8)])).toBeCloseTo(
        10.5,
      );
    });
    it('ignores depth and confidence in the weighting', () => {
      const a = { ...skillEntry(8), depth: 0, confidence: 0 };
      const b = { ...skillEntry(8), depth: 10, confidence: 10 };
      expect(capability.calculate([a])).toBeCloseTo(capability.calculate([b]));
    });
  });

  describe('Leadership/Sales (10): value of Lead and Sell work', () => {
    it('counts only Lead and Sell', () => {
      expect(
        leadership.calculate([act('Lead', 3), act('Sell', 4), act('Build', 5)]),
      ).toBe(7);
    });
    it('caps at 10', () => {
      expect(
        leadership.calculate([act('Lead', 5), act('Sell', 5), act('Sell', 5)]),
      ).toBe(10);
    });
  });

  describe('Reflection (10): 2.5 per evening answer', () => {
    it.each([
      [
        {
          hasWins: false,
          hasMisses: false,
          hasLessons: false,
          hasTomorrowPriorities: false,
        },
        0,
      ],
      [
        {
          hasWins: true,
          hasMisses: false,
          hasLessons: false,
          hasTomorrowPriorities: false,
        },
        2.5,
      ],
      [
        {
          hasWins: true,
          hasMisses: true,
          hasLessons: true,
          hasTomorrowPriorities: false,
        },
        7.5,
      ],
      [fullReflection, 10],
    ])('%p scores %d', (params, expected) => {
      expect(reflection.calculate(params)).toBe(expected);
    });
  });

  describe('Discipline (10): daily habits', () => {
    it('awards check-in 3 + productive work 3 + skill practice 2 + no waste 2', () => {
      expect(discipline.calculate(fullDiscipline)).toBe(10);
      expect(
        discipline.calculate({ ...fullDiscipline, hasMorningCheckIn: false }),
      ).toBe(7);
      expect(
        discipline.calculate({ ...fullDiscipline, skillEntriesCount: 0 }),
      ).toBe(8);
    });
    it('drops the no-waste bonus when Waste is logged', () => {
      expect(
        discipline.calculate({
          ...fullDiscipline,
          activities: [{ category: 'Build' }, { category: 'Waste' }],
        }),
      ).toBe(8);
    });
    it('gives only the check-in points on an empty day', () => {
      expect(
        discipline.calculate({
          hasMorningCheckIn: true,
          activities: [],
          completedSessionsCount: 0,
          skillEntriesCount: 0,
        }),
      ).toBe(3);
    });
  });
});

describe('CeoScoreCalculator.recalculateDailyScore (total out of 100)', () => {
  const date = new Date(2026, 11, 7, 15, 30); // local afternoon

  function setup(data: {
    log: Record<string, unknown> | null;
    activities?: ReturnType<typeof act>[];
    sessions?: { deepWorkScore: number | null }[];
    skillEntries?: ReturnType<typeof skillEntry>[];
  }) {
    const prisma = {
      dailyLog: {
        findFirst: jest.fn().mockResolvedValue(data.log),
        update: jest.fn().mockResolvedValue({}),
      },
      activity: {
        findMany: jest.fn().mockResolvedValue(data.activities ?? []),
      },
      deepWorkSession: {
        findMany: jest.fn().mockResolvedValue(data.sessions ?? []),
      },
      skillEntry: {
        findMany: jest.fn().mockResolvedValue(data.skillEntries ?? []),
      },
    };
    const calc = new CeoScoreCalculator(
      prisma as unknown as PrismaService,
      energy,
      focus,
      execution,
      deepWork,
      capability,
      leadership,
      reflection,
      discipline,
    );
    return { prisma, calc };
  }

  const log = (overrides: Record<string, unknown> = {}) => ({
    id: 'log-1',
    energy: 5,
    topPriorities: [],
    wins: null,
    misses: null,
    lessons: null,
    tomorrowPriorities: null,
    ...overrides,
  });

  it('scores a perfect day at exactly 100 and saves it on the daily log', async () => {
    const { prisma, calc } = setup({
      log: log({
        energy: 10,
        topPriorities: ['Close the round'],
        wins: 'w',
        misses: 'm',
        lessons: 'l',
        tomorrowPriorities: 't',
      }),
      activities: [
        act('Build', 5, 'g1'),
        act('Sell', 5, 'g1'),
        act('Lead', 5, 'g2'),
      ],
      sessions: [{ deepWorkScore: 15 }],
      skillEntries: [skillEntry(10)],
    });

    await expect(calc.recalculateDailyScore('u1', date)).resolves.toBe(100);
    expect(prisma.dailyLog.update).toHaveBeenCalledWith({
      where: { id: 'log-1' },
      data: { ceoScore: 100 },
    });
  });

  it('never exceeds 100 even when inputs overflow every cap', async () => {
    const { calc } = setup({
      log: log({
        energy: 15,
        topPriorities: ['a'],
        wins: 'w',
        misses: 'm',
        lessons: 'l',
        tomorrowPriorities: 't',
      }),
      activities: Array.from({ length: 10 }, () => act('Sell', 5, 'g1')),
      sessions: [{ deepWorkScore: 15 }, { deepWorkScore: 15 }],
      skillEntries: [skillEntry(10), skillEntry(10)],
    });
    await expect(calc.recalculateDailyScore('u1', date)).resolves.toBe(100);
  });

  it('adds the 8 components and rounds the total', async () => {
    // energy 7 + focus 5 (1 of 3 linked) + execution 3 + leadership 0 + deep work 0
    // + capability 0 + reflection 2.5 + discipline 6 (check-in + productive, Waste logged) = 23.5 -> 24
    const { calc } = setup({
      log: log({
        energy: 7,
        topPriorities: ['Ship v2'],
        wins: 'Closed a deal',
      }),
      activities: [act('Build', 3, 'g1'), act('Learn', 2), act('Waste', 1)],
    });
    await expect(calc.recalculateDailyScore('u1', date)).resolves.toBe(24);
  });

  it('counts only energy when a log has no check-in priorities or activity', async () => {
    const { calc } = setup({ log: log({ energy: 6 }) });
    await expect(calc.recalculateDailyScore('u1', date)).resolves.toBe(6);
  });

  it('returns 0 and writes nothing when the day has no daily log', async () => {
    const { prisma, calc } = setup({ log: null });
    await expect(calc.recalculateDailyScore('u1', date)).resolves.toBe(0);
    expect(prisma.dailyLog.update).not.toHaveBeenCalled();
  });

  it('looks the day up by local midnight and only counts completed sessions that day', async () => {
    const { prisma, calc } = setup({ log: log() });
    await calc.recalculateDailyScore('u1', date);

    const midnight = new Date(2026, 11, 7);
    const nextMidnight = new Date(2026, 11, 8);
    expect(prisma.dailyLog.findFirst.mock.calls[0][0].where).toEqual({
      userId: 'u1',
      date: midnight,
    });
    expect(prisma.activity.findMany.mock.calls[0][0].where).toEqual({
      userId: 'u1',
      startedAt: { gte: midnight, lt: nextMidnight },
    });
    expect(prisma.deepWorkSession.findMany.mock.calls[0][0].where).toEqual({
      userId: 'u1',
      startTime: { gte: midnight, lt: nextMidnight },
      status: 'COMPLETED',
    });
  });
});

describe('Capability Score rules (skill entries, 0-10)', () => {
  const calc = new SkillCapabilityCalculator();
  const base = {
    speed: 0,
    quality: 0,
    consistency: 0,
    depth: 0,
    retention: 0,
    application: 0,
    confidence: 0,
  };

  it.each([
    ['speed', 0.15],
    ['quality', 0.25],
    ['consistency', 0.25],
    ['retention', 0.15],
    ['application', 0.2],
  ])('weights %s at %d', (dimension, weight) => {
    expect(calc.calculate({ ...base, [dimension]: 10 })).toBeCloseTo(
      10 * weight,
    );
  });

  it('weights sum to 1, so a perfect entry is 10 and an empty one is 0', () => {
    expect(
      calc.calculate({
        ...base,
        speed: 10,
        quality: 10,
        consistency: 10,
        retention: 10,
        application: 10,
      }),
    ).toBe(10);
    expect(calc.calculate(base)).toBe(0);
  });

  it('does not use depth or confidence (recorded, but not scored)', () => {
    expect(calc.calculate({ ...base, depth: 10, confidence: 10 })).toBe(0);
  });

  it('rounds to 2 decimals', () => {
    // 7*0.15 + 8*0.25 + 6*0.25 + 9*0.15 + 7*0.2 = 7.3
    expect(
      calc.calculate({
        ...base,
        speed: 7,
        quality: 8,
        consistency: 6,
        retention: 9,
        application: 7,
      }),
    ).toBe(7.3);
    // 3*0.15 = 0.45, 1*0.25 = 0.25 -> 0.7
    expect(calc.calculate({ ...base, speed: 3, quality: 1 })).toBe(0.7);
  });
});

describe('Compound Index rules (7-day vs previous 7-day capability)', () => {
  const calc = new CompoundIndexCalculator(new SkillCapabilityCalculator());
  const today = '2026-12-07';
  const day = (offset: number) => {
    const d = new Date(Date.UTC(2026, 11, 7 - offset));
    return d.toISOString().slice(0, 10);
  };
  const entry = (offset: number, v: number) => ({
    skillId: 's1',
    date: day(offset),
    ...skillEntry(v),
  });
  const run = (previous: number, current: number) =>
    calc.calculate({
      entries: [entry(10, previous), entry(2, current)],
      prioritySkills: [{ id: 's1', name: 'Negotiation', baselineScore: 3 }],
      today,
    });

  it('is the % change of the current 7-day average over the previous 7 days', () => {
    const result = run(5, 6);
    expect(result.current7DayAvg).toBe(6);
    expect(result.previous7DayAvg).toBe(5);
    expect(result.delta).toBe(1);
    expect(result.compoundIndex).toBe(20);
    expect(result.compoundingStatus).toBe('Compounding');
    expect(result.comparisonSource).toBe('previous');
  });

  it('treats changes within +/-0.5% as Flat', () => {
    expect(run(5, 5.02).compoundingStatus).toBe('Flat'); // +0.4%
    expect(run(5, 4.98).compoundingStatus).toBe('Flat'); // -0.4%
    expect(run(5, 5.05).compoundingStatus).toBe('Compounding'); // +1%
    expect(run(5, 4.95).compoundingStatus).toBe('Regressing'); // -1%
  });

  it('compares against the skill baseline when the previous week has no entries', () => {
    const result = calc.calculate({
      entries: [entry(1, 6)],
      prioritySkills: [{ id: 's1', name: 'Negotiation', baselineScore: 4 }],
      today,
    });
    expect(result.comparisonSource).toBe('baseline');
    expect(result.compoundIndex).toBe(50);
  });

  it('ignores entries older than the 14-day window', () => {
    const result = calc.calculate({
      entries: [entry(20, 1), entry(2, 6)],
      prioritySkills: [{ id: 's1', name: 'Negotiation', baselineScore: 6 }],
      today,
    });
    expect(result.prioritySkillsBreakdown[0].entriesInPreviousWindow).toBe(0);
    expect(result.compoundingStatus).toBe('Flat');
  });
});

import { ActivityCategory } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from '../../../prisma/prisma.service';
import { CeoScoreCalculator } from '../../../shared/calculators/ceo-score/ceo-score.calculator';
import { CreateActivityDto, VALUE_SCORE_MAX, VALUE_SCORE_MIN } from '../dto/create-activity.dto';
import { UpdateActivityDto } from '../dto/update-activity.dto';
import { ActivitiesService } from './activities.service';
import { ActivityAutoCategorizationService } from './activity-auto-categorization.service';

describe('Activity Value Score (1-5)', () => {
  const userId = 'user-1';
  const prisma = {
    activity: {
      create: jest.fn(async ({ data }) => ({ id: 'activity-1', ...data })),
      findUnique: jest.fn(),
      update: jest.fn(async ({ data }) => ({ id: 'activity-1', userId, ...data })),
    },
  };
  const service = new ActivitiesService(
    prisma as unknown as PrismaService,
    { recalculateDailyScore: jest.fn() } as unknown as CeoScoreCalculator,
    new ActivityAutoCategorizationService(),
  );
  const base = { title: 'Investor call', category: ActivityCategory.Sell, durationMinutes: 30 };
  const errorsFor = async (cls: typeof CreateActivityDto | typeof UpdateActivityDto, body: object) =>
    (await validate(plainToInstance(cls, body))).map((e) => e.property);

  beforeEach(() => jest.clearAllMocks());

  it('uses 1 to 5 as the scale', () => {
    expect([VALUE_SCORE_MIN, VALUE_SCORE_MAX]).toEqual([1, 5]);
  });

  it.each([1, 2, 3, 4, 5])('accepts %i on create and update', async (valueScore) => {
    await expect(errorsFor(CreateActivityDto, { ...base, valueScore })).resolves.toEqual([]);
    await expect(errorsFor(UpdateActivityDto, { valueScore })).resolves.toEqual([]);
  });

  it.each([0, 6, 8, 10, 3.5])('rejects %p on create and update', async (valueScore) => {
    await expect(errorsFor(CreateActivityDto, { ...base, valueScore })).resolves.toContain('valueScore');
    await expect(errorsFor(UpdateActivityDto, { valueScore })).resolves.toContain('valueScore');
  });

  it.each([1, 3, 5])('saves and returns exactly %i when creating', async (valueScore) => {
    const activity = await service.create(userId, { ...base, valueScore });

    expect(prisma.activity.create.mock.calls[0][0].data.valueScore).toBe(valueScore);
    expect(activity.valueScore).toBe(valueScore);
  });

  it('saves exactly the edited score when updating', async () => {
    prisma.activity.findUnique.mockResolvedValue({ id: 'activity-1', userId, startedAt: null, endedAt: null });

    const updated = await service.update(userId, 'activity-1', { valueScore: 2 });

    expect(prisma.activity.update.mock.calls[0][0].data).toEqual({ valueScore: 2 });
    expect(updated.valueScore).toBe(2);
  });

  it('suggests and defaults to scores on the same scale', async () => {
    const categorizer = new ActivityAutoCategorizationService();
    for (const title of ['Shipped the API build', 'Closed a sales deal', 'Scrolled social media', 'Misc']) {
      const { suggestedValueScore } = categorizer.autoCategorize({ title });
      expect(suggestedValueScore).toBeGreaterThanOrEqual(VALUE_SCORE_MIN);
      expect(suggestedValueScore).toBeLessThanOrEqual(VALUE_SCORE_MAX);
    }

    const withDefault = await service.create(userId, base);
    expect(withDefault.valueScore).toBeGreaterThanOrEqual(VALUE_SCORE_MIN);
    expect(withDefault.valueScore).toBeLessThanOrEqual(VALUE_SCORE_MAX);
  });
});

import { ActivityCategory } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from '../../../prisma/prisma.service';
import { CeoScoreCalculator } from '../../../shared/calculators/ceo-score/ceo-score.calculator';
import { ACTIVITY_CATEGORY_AUTO, CreateActivityDto } from '../dto/create-activity.dto';
import { ActivitiesService } from './activities.service';
import { ActivityAutoCategorizationService } from './activity-auto-categorization.service';

describe('Activity creation with categorization', () => {
  const userId = 'test-user';
  const create = jest.fn(async ({ data }) => ({ id: 'activity-1', ...data }));
  const service = new ActivitiesService(
    { activity: { create } } as unknown as PrismaService,
    { recalculateDailyScore: jest.fn() } as unknown as CeoScoreCalculator,
    new ActivityAutoCategorizationService(),
  );

  beforeEach(() => jest.clearAllMocks());

  it.each([{}, { category: ACTIVITY_CATEGORY_AUTO }])(
    'categorizes from the description when the request uses %p',
    async (categoryInput) => {
      const dto = plainToInstance(CreateActivityDto, {
        title: 'Afternoon session',
        description: 'Finished an online course on product analytics.',
        durationMinutes: 45,
        ...categoryInput,
      });

      await expect(validate(dto, { whitelist: true, forbidNonWhitelisted: true }))
        .resolves.toEqual([]);
      await expect(service.create(userId, dto)).resolves.toMatchObject({
        category: ActivityCategory.Learn,
        description: dto.description,
        autoCategorization: { source: 'rule' },
      });
      expect(create).toHaveBeenCalledWith({
        data: expect.objectContaining({ userId, category: ActivityCategory.Learn }),
      });
    },
  );

  it('keeps an explicitly selected category', async () => {
    const activity = await service.create(userId, {
      title: 'Shipped an API endpoint',
      category: ActivityCategory.Lead,
      durationMinutes: 45,
    });

    expect(activity.category).toBe(ActivityCategory.Lead);
    expect(activity).not.toHaveProperty('autoCategorization');
  });
});

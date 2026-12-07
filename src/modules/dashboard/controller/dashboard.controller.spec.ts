import { DashboardContextService } from '../../../shared/services/dashboard-context.service';
import { DashboardService } from '../service/dashboard.service';
import { DashboardController } from './dashboard.controller';

describe('DashboardController.getTodayOverview', () => {
  const getDailyContext = jest.fn();
  const dependencies = [
    {}, {}, { getDailyContext }, {}, {}, {}, {},
  ] as unknown as ConstructorParameters<typeof DashboardContextService>;
  const controller = new DashboardController(new DashboardService(new DashboardContextService(...dependencies)));

  function mockSavedLog(dailyLog: object | null) {
    getDailyContext.mockResolvedValueOnce({ dailyLog, activities: [], deepWorkSessions: [], skillEntries: [] });
  }

  it('returns the saved morning check-in including main skill and risks', async () => {
    const saved = {
      energy: 7,
      topPriorities: ['Send the proposal', 'Review the roadmap', 'Run the demo'],
      mainSkill: 'Leadership',
      risks: 'Back-to-back meetings\nSlack notifications',
    };
    mockSavedLog({ ...saved, ceoScore: 42 });

    await expect(controller.getTodayOverview('user-1')).resolves.toMatchObject({
      morningCheckIn: saved,
    });
    expect(getDailyContext).toHaveBeenLastCalledWith('user-1', expect.any(Date));
  });

  it('preserves empty optional fields on a saved check-in', async () => {
    mockSavedLog({ energy: 5, topPriorities: [], mainSkill: null, risks: null });

    await expect(controller.getTodayOverview('user-1')).resolves.toMatchObject({
      morningCheckIn: { mainSkill: null, risks: null },
    });
  });

  it('returns no check-in when there is no saved daily log', async () => {
    mockSavedLog(null);

    await expect(controller.getTodayOverview('user-1')).resolves.toMatchObject({ morningCheckIn: null });
  });
});

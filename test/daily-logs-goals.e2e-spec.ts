import {
  api,
  createE2EApp,
  E2EContext,
  localDate,
  signupAndLogin,
  TestUser,
} from './e2e/app';

describe('Daily Logs and Goals (e2e)', () => {
  let ctx: E2EContext;
  let user: TestUser;
  const today = localDate();

  beforeAll(async () => {
    ctx = await createE2EApp();
    user = await signupAndLogin(ctx);
  });
  afterAll(() => ctx.close());

  describe('Daily Logs', () => {
    it('reports no energy anywhere before the Morning Check-in', async () => {
      const dash = await ctx
        .http()
        .get(api('/dashboard'))
        .set(user.auth)
        .expect(200);
      expect(dash.body.data.energy).toBeNull();
      const today_ = await ctx
        .http()
        .get(api('/dashboard/today'))
        .set(user.auth)
        .expect(200);
      expect(today_.body.data.morningCheckIn).toBeNull();
      const log = await ctx
        .http()
        .get(api(`/daily-logs/${today}`))
        .set(user.auth)
        .expect(200);
      expect(log.body.data).toBeNull();
    });

    it('requires a main skill and rejects energy outside 1-10', async () => {
      await ctx
        .http()
        .post(api('/daily-logs'))
        .set(user.auth)
        .send({ date: today, energy: 8, topPriorities: ['Ship'] })
        .expect(400);
      await ctx
        .http()
        .post(api('/daily-logs'))
        .set(user.auth)
        .send({
          date: today,
          energy: 11,
          topPriorities: ['Ship'],
          mainSkill: 'Strategy',
        })
        .expect(400);
      await ctx
        .http()
        .post(api('/daily-logs'))
        .set(user.auth)
        .send({
          date: localDate(1),
          energy: 8,
          topPriorities: ['Ship'],
          mainSkill: 'Strategy',
        })
        .expect(400);
    });

    it('saves the Morning Check-in with a core skill and scores the day', async () => {
      const res = await ctx
        .http()
        .post(api('/daily-logs'))
        .set(user.auth)
        .send({
          date: today,
          energy: 8,
          topPriorities: ['Close seed round', 'Hire CTO'],
          mainSkill: 'Negotiation',
          risks: 'Back-to-back meetings',
        })
        .expect(201);
      expect(res.body.data).toMatchObject({
        energy: 8,
        mainSkill: 'Negotiation',
        topPriorities: ['Close seed round', 'Hire CTO'],
      });
      // Energy 8 + discipline 3 (check-in with priorities)
      expect(res.body.data.ceoScore).toBe(11);
    });

    it('shows the same check-in energy on Dashboard, Today, Daily Log, Analytics and the Daily Report', async () => {
      const [dash, overview, log, analytics, report] = await Promise.all([
        ctx.http().get(api('/dashboard')).set(user.auth),
        ctx.http().get(api('/dashboard/today')).set(user.auth),
        ctx
          .http()
          .get(api(`/daily-logs/${today}`))
          .set(user.auth),
        ctx.http().get(api('/analytics/daily')).set(user.auth),
        ctx.http().get(api('/analytics/reports/daily')).set(user.auth),
      ]);
      expect(dash.body.data.energy).toBe(8);
      expect(overview.body.data.morningCheckIn).toMatchObject({
        energy: 8,
        mainSkill: 'Negotiation',
      });
      expect(log.body.data.energy).toBe(8);
      expect(analytics.body.data.energy).toBe(8);
      expect(report.body.data.sections.metrics.energy).toBe(8);
    });

    it('adds the evening reflection and raises the CEO score by 2.5 per answer', async () => {
      const res = await ctx
        .http()
        .patch(api(`/daily-logs/${today}`))
        .set(user.auth)
        .send({
          wins: 'Signed LOI',
          misses: 'Skipped gym',
          lessons: 'Batch calls',
          tomorrowPriorities: 'Investor update',
        })
        .expect(200);
      expect(res.body.data).toMatchObject({ wins: 'Signed LOI', energy: 8 });
      expect(res.body.data.ceoScore).toBe(21); // 11 + 10 reflection
    });

    it("lists the user's logs and keeps them private to that user", async () => {
      const list = await ctx
        .http()
        .get(api('/daily-logs'))
        .set(user.auth)
        .expect(200);
      expect(list.body.data.data).toHaveLength(1);
      const other = await signupAndLogin(ctx, 'Other CEO');
      const theirs = await ctx
        .http()
        .get(api(`/daily-logs/${today}`))
        .set(other.auth)
        .expect(200);
      expect(theirs.body.data).toBeNull();
    });
  });

  describe('Goals', () => {
    const levels = [
      'Daily',
      'Weekly',
      'Monthly',
      'Quarterly',
      'Annual',
      'Vision12Year',
    ] as const;
    const deadlines: Record<(typeof levels)[number], number> = {
      Daily: 1,
      Weekly: 7,
      Monthly: 30,
      Quarterly: 90,
      Annual: 365,
      Vision12Year: 4380,
    };
    const ids: Record<string, string> = {};

    it.each(levels)('creates a %s goal', async (level) => {
      const res = await ctx
        .http()
        .post(api('/goals'))
        .set(user.auth)
        .send({
          title: `${level} goal`,
          level,
          metric: 'units',
          baseline: 0,
          target: 100,
          deadline: localDate(deadlines[level]),
        })
        .expect(201);
      expect(res.body.data).toMatchObject({
        level,
        progress: 0,
        currentValue: 0,
        target: 100,
      });
      ids[level] = res.body.data.id;
    });

    it('rejects an unknown level', async () => {
      await ctx
        .http()
        .post(api('/goals'))
        .set(user.auth)
        .send({
          title: 'Bad',
          level: 'Decade',
          metric: 'x',
          baseline: 0,
          target: 1,
          deadline: localDate(10),
        })
        .expect(400);
    });

    it('lists all 6 levels and filters by level', async () => {
      const all = await ctx
        .http()
        .get(api('/goals?limit=50'))
        .set(user.auth)
        .expect(200);
      expect(
        new Set(all.body.data.data.map((g: { level: string }) => g.level)),
      ).toEqual(new Set(levels));
      const annual = await ctx
        .http()
        .get(api('/goals?level=Annual'))
        .set(user.auth)
        .expect(200);
      expect(annual.body.data.data).toHaveLength(1);
      expect(annual.body.data.data[0].level).toBe('Annual');
    });

    it('tracks progress from baseline to target', async () => {
      const goal = await ctx
        .http()
        .post(api('/goals'))
        .set(user.auth)
        .send({
          title: 'Raise seed',
          level: 'Quarterly',
          metric: 'USD k',
          baseline: 100,
          target: 500,
          deadline: localDate(60),
        })
        .expect(201);
      const id = goal.body.data.id;

      const half = await ctx
        .http()
        .patch(api(`/goals/${id}/progress`))
        .set(user.auth)
        .send({ currentValue: 300 })
        .expect(200);
      expect(half.body.data).toMatchObject({ currentValue: 300, progress: 50 });

      const done = await ctx
        .http()
        .patch(api(`/goals/${id}/progress`))
        .set(user.auth)
        .send({ currentValue: 500 })
        .expect(200);
      expect(done.body.data.progress).toBe(100);

      const fetched = await ctx
        .http()
        .get(api(`/goals/${id}`))
        .set(user.auth)
        .expect(200);
      expect(fetched.body.data.progress).toBe(100);
    });

    it('blocks other users and archives (not deletes) on DELETE', async () => {
      const other = await signupAndLogin(ctx, 'Other CEO');
      await ctx
        .http()
        .get(api(`/goals/${ids.Daily}`))
        .set(other.auth)
        .expect(403);
      await ctx
        .http()
        .patch(api(`/goals/${ids.Daily}/progress`))
        .set(other.auth)
        .send({ currentValue: 5 })
        .expect(403);
      await ctx
        .http()
        .delete(api(`/goals/${ids.Daily}`))
        .set(user.auth)
        .expect(200);
      const archived = await ctx
        .http()
        .get(api(`/goals/${ids.Daily}`))
        .set(user.auth)
        .expect(200);
      expect(archived.body.data.status).toBe('Archived');
    });
  });
});

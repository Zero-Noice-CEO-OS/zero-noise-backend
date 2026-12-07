import {
  api,
  createE2EApp,
  E2EContext,
  localDate,
  signupAndLogin,
  TestUser,
} from './e2e/app';

describe('Notifications, Analytics/Reports and Subscriptions (e2e)', () => {
  let ctx: E2EContext;
  let user: TestUser;
  const today = localDate();

  beforeAll(async () => {
    ctx = await createE2EApp();
    user = await signupAndLogin(ctx);
    const h = () => ctx.http();
    await h()
      .post(api('/daily-logs'))
      .set(user.auth)
      .send({
        date: today,
        energy: 7,
        topPriorities: ['Ship v2'],
        mainSkill: 'Product Thinking',
      })
      .expect(201);
    const goal = await h()
      .post(api('/goals'))
      .set(user.auth)
      .send({
        title: 'Ship v2',
        level: 'Monthly',
        metric: 'features',
        baseline: 0,
        target: 10,
        deadline: localDate(30),
      })
      .expect(201);
    await h()
      .patch(api(`/goals/${goal.body.data.id}/progress`))
      .set(user.auth)
      .send({ currentValue: 4 })
      .expect(200);
    await h()
      .post(api('/activities'))
      .set(user.auth)
      .send({
        title: 'Build billing',
        category: 'Build',
        durationMinutes: 90,
        valueScore: 5,
        goalId: goal.body.data.id,
      })
      .expect(201);
    await h()
      .post(api('/activities'))
      .set(user.auth)
      .send({
        title: 'Doomscrolling',
        category: 'Waste',
        durationMinutes: 30,
        valueScore: 1,
      })
      .expect(201);
  });
  afterAll(() => ctx.close());

  describe('Notifications', () => {
    it('starts empty, then receives a test notification', async () => {
      const count0 = await ctx
        .http()
        .get(api('/notifications/unread-count'))
        .set(user.auth)
        .expect(200);
      const start = count0.body.data.count;
      await ctx
        .http()
        .post(api('/notifications/test'))
        .set(user.auth)
        .send({})
        .expect(201);
      const count1 = await ctx
        .http()
        .get(api('/notifications/unread-count'))
        .set(user.auth)
        .expect(200);
      expect(count1.body.data.count).toBe(start + 1);
    });

    it('lists, marks one read, then marks all read', async () => {
      await ctx
        .http()
        .post(api('/notifications/test'))
        .set(user.auth)
        .send({})
        .expect(201);
      const list = await ctx
        .http()
        .get(api('/notifications?limit=50'))
        .set(user.auth)
        .expect(200);
      const unread = list.body.data.data.filter(
        (n: { status: string }) => n.status === 'UNREAD',
      );
      expect(unread.length).toBeGreaterThanOrEqual(2);

      await ctx
        .http()
        .patch(api(`/notifications/${unread[0].id}/read`))
        .set(user.auth)
        .expect(200);
      const after = await ctx
        .http()
        .get(api('/notifications/unread-count'))
        .set(user.auth)
        .expect(200);
      expect(after.body.data.count).toBe(unread.length - 1);

      await ctx
        .http()
        .patch(api('/notifications/read-all'))
        .set(user.auth)
        .expect(200);
      const none = await ctx
        .http()
        .get(api('/notifications/unread-count'))
        .set(user.auth)
        .expect(200);
      expect(none.body.data.count).toBe(0);
    });

    it("does not let another user read someone else's notification", async () => {
      const list = await ctx
        .http()
        .get(api('/notifications?limit=1'))
        .set(user.auth)
        .expect(200);
      const other = await signupAndLogin(ctx, 'Other CEO');
      const res = await ctx
        .http()
        .patch(api(`/notifications/${list.body.data.data[0].id}/read`))
        .set(other.auth);
      expect([403, 404]).toContain(res.status);
    });
  });

  describe('Analytics and Reports', () => {
    it('daily analytics matches the dashboard (score, energy, activities)', async () => {
      const [dash, daily] = await Promise.all([
        ctx.http().get(api('/dashboard')).set(user.auth).expect(200),
        ctx.http().get(api('/analytics/daily')).set(user.auth).expect(200),
      ]);
      expect(daily.body.data).toMatchObject({
        ceoScore: dash.body.data.currentCeoScore,
        energy: 7,
        goals: 1,
      });
      expect(daily.body.data.activities).toHaveLength(2);
      expect(dash.body.data.currentCeoScore).toBeGreaterThan(0);
    });

    it.each([
      'weekly',
      'monthly',
      'goals',
      'skills',
      'deep-work',
      'executive-summary',
    ])('serves %s analytics', async (path) => {
      const res = await ctx
        .http()
        .get(api(`/analytics/${path}`))
        .set(user.auth)
        .expect(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeTruthy();
    });

    it.each(['daily', 'weekly', 'monthly', 'executive'])(
      'builds the %s report',
      async (type) => {
        const res = await ctx
          .http()
          .get(api(`/analytics/reports/${type}`))
          .set(user.auth)
          .expect(200);
        expect(res.body.data.reportType).toEqual(expect.any(String));
        expect(res.body.data.generatedAt).toEqual(expect.any(String));
      },
    );

    it('exports a report as JSON and CSV, and rejects an unknown type', async () => {
      const json = await ctx
        .http()
        .get(api('/analytics/reports/daily/export?format=json'))
        .set(user.auth)
        .expect(200);
      expect(json.headers['content-type']).toMatch(/json/);
      const csv = await ctx
        .http()
        .get(api('/analytics/reports/weekly/export?format=csv'))
        .set(user.auth)
        .expect(200);
      expect(csv.headers['content-type']).toMatch(/csv/);
      await ctx
        .http()
        .get(api('/analytics/reports/yearly/export?format=json'))
        .set(user.auth)
        .expect(400);
    });
  });

  describe('Subscriptions', () => {
    it('starts on the Free plan with accurate usage', async () => {
      await ctx
        .http()
        .post(api('/ai/morning'))
        .set(user.auth)
        .send({ date: today })
        .expect(201);
      const res = await ctx
        .http()
        .get(api('/subscriptions/me'))
        .set(user.auth)
        .expect(200);
      expect(res.body.data.subscription).toMatchObject({
        plan: 'Free',
        status: 'active',
      });
      expect(res.body.data.usage).toMatchObject({
        aiRequests: 1,
        aiRequestLimit: 20,
        activeGoals: 1,
      });
    });

    it('requires authentication', async () => {
      await ctx.http().get(api('/subscriptions/me')).expect(401);
    });
  });
});

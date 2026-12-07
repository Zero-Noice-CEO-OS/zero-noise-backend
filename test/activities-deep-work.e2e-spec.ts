import {
  api,
  createE2EApp,
  E2EContext,
  localDate,
  signupAndLogin,
  TestUser,
} from './e2e/app';

describe('Activities and Deep Work (e2e)', () => {
  let ctx: E2EContext;
  let user: TestUser;
  const today = localDate();
  const summary = () =>
    ctx
      .http()
      .get(api(`/activities/summary?from=${today}&to=${today}`))
      .set(user.auth)
      .expect(200);

  beforeAll(async () => {
    ctx = await createE2EApp();
    user = await signupAndLogin(ctx);
  });
  afterAll(() => ctx.close());

  describe('Activities', () => {
    const categories = ['Build', 'Sell', 'Lead', 'Learn', 'Maintain'] as const;

    it.each(categories)('logs a %s activity', async (category) => {
      const res = await ctx
        .http()
        .post(api('/activities'))
        .set(user.auth)
        .send({
          title: `${category} work`,
          category,
          durationMinutes: 30,
          valueScore: 4,
        })
        .expect(201);
      expect(res.body.data).toMatchObject({
        category,
        durationMinutes: 30,
        valueScore: 4,
      });
    });

    it('has no noise alert while Waste is at or under 20%', async () => {
      const res = await summary();
      expect(res.body.data.totalDurationMinutes).toBe(150);
      expect(res.body.data.noiseAlerts).toMatchObject({
        noiseDetected: false,
        noisePercentage: 0,
      });
    });

    it.each([0, 6, 2.5])(
      'rejects value score %p (must be a whole number 1-5)',
      async (valueScore) => {
        await ctx
          .http()
          .post(api('/activities'))
          .set(user.auth)
          .send({
            title: 'Bad score',
            category: 'Build',
            durationMinutes: 10,
            valueScore,
          })
          .expect(400);
      },
    );

    it.each([1, 5])('accepts value score %p', async (valueScore) => {
      const res = await ctx
        .http()
        .post(api('/activities'))
        .set(user.auth)
        .send({
          title: `Edge ${valueScore}`,
          category: 'Learn',
          durationMinutes: 5,
          valueScore,
        })
        .expect(201);
      expect(res.body.data.valueScore).toBe(valueScore);
    });

    it('suggests a category and value score from the title', async () => {
      const sell = await ctx
        .http()
        .post(api('/activities/auto-categorize'))
        .set(user.auth)
        .send({ title: 'Investor pitch call with Sequoia' })
        .expect(200);
      expect(sell.body.data).toMatchObject({ category: 'Sell' });
      expect(sell.body.data.suggestedValueScore).toBeGreaterThanOrEqual(1);
      expect(sell.body.data.suggestedValueScore).toBeLessThanOrEqual(5);
    });

    it('auto-categorizes on create with category AUTO', async () => {
      const res = await ctx
        .http()
        .post(api('/activities'))
        .set(user.auth)
        .send({
          title: 'Scrolling Twitter and Instagram',
          category: 'AUTO',
          durationMinutes: 50,
        })
        .expect(201);
      expect(res.body.data.category).toBe('Waste');
      expect(res.body.data.valueScore).toBeGreaterThanOrEqual(1);
      expect(res.body.data.valueScore).toBeLessThanOrEqual(5);
    });

    it('raises the noise alert once Waste passes 20% of logged time', async () => {
      // 50 Waste of 210 total minutes = 23.81%
      const res = await summary();
      expect(res.body.data.categoryTotals.Waste).toBe(50);
      expect(res.body.data.noiseAlerts.noiseDetected).toBe(true);
      expect(res.body.data.noiseAlerts.noisePercentage).toBeCloseTo(23.81, 2);
      expect(res.body.data.noiseAlerts.recommendation).toMatch(/exceed 20%/);
    });

    it('updates and deletes an activity', async () => {
      const created = await ctx
        .http()
        .post(api('/activities'))
        .set(user.auth)
        .send({
          title: 'Inbox zero',
          category: 'Maintain',
          durationMinutes: 20,
          valueScore: 2,
        })
        .expect(201);
      const id = created.body.data.id;
      const updated = await ctx
        .http()
        .patch(api(`/activities/${id}`))
        .set(user.auth)
        .send({ category: 'Build', valueScore: 5 })
        .expect(200);
      expect(updated.body.data).toMatchObject({
        category: 'Build',
        valueScore: 5,
      });
      await ctx
        .http()
        .patch(api(`/activities/${id}`))
        .set(user.auth)
        .send({ valueScore: 9 })
        .expect(400);
      await ctx
        .http()
        .delete(api(`/activities/${id}`))
        .set(user.auth)
        .expect(200);
      await ctx
        .http()
        .get(api(`/activities/${id}`))
        .set(user.auth)
        .expect(404);
    });
  });

  describe('Deep Work', () => {
    let id: string;

    it('starts a session', async () => {
      const res = await ctx
        .http()
        .post(api('/deep-work/start'))
        .set(user.auth)
        .send({ plannedDurationMinutes: 90 })
        .expect(201);
      expect(res.body.data).toMatchObject({
        status: 'ACTIVE',
        plannedDurationMinutes: 90,
        pauseCount: 0,
      });
      id = res.body.data.id;
      const active = await ctx
        .http()
        .get(api('/deep-work/active'))
        .set(user.auth)
        .expect(200);
      expect(active.body.data).toMatchObject({
        active: true,
        session: { id, status: 'ACTIVE' },
      });
    });

    it('pauses and resumes', async () => {
      const paused = await ctx
        .http()
        .post(api(`/deep-work/${id}/pause`))
        .set(user.auth)
        .send({ reason: 'Call' })
        .expect(201);
      expect(paused.body.data).toMatchObject({
        status: 'PAUSED',
        pauseCount: 1,
      });
      expect(paused.body.data.lastPausedAt).toEqual(expect.any(String));

      const resumed = await ctx
        .http()
        .post(api(`/deep-work/${id}/resume`))
        .set(user.auth)
        .send({})
        .expect(201);
      expect(resumed.body.data).toMatchObject({
        status: 'ACTIVE',
        pauseCount: 1,
        lastPausedAt: null,
      });
    });

    it('completes with output and interruptions', async () => {
      const done = await ctx
        .http()
        .post(api(`/deep-work/${id}/complete`))
        .set(user.auth)
        .send({ output: 'Investor deck v2', interruptions: 1 })
        .expect(201);
      expect(done.body.data).toMatchObject({
        status: 'COMPLETED',
        output: 'Investor deck v2',
        interruptions: 1,
      });
      expect(done.body.data.endTime).toEqual(expect.any(String));
      expect(done.body.data.deepWorkScore).toEqual(expect.any(Number));
    });

    it('has no active session after completing', async () => {
      const active = await ctx
        .http()
        .get(api('/deep-work/active'))
        .set(user.auth)
        .expect(200);
      expect(active.body.data).toEqual({ active: false, session: null });
    });

    it('refuses to pause or resume a completed session', async () => {
      const pause = await ctx
        .http()
        .post(api(`/deep-work/${id}/pause`))
        .set(user.auth)
        .send({});
      const resume = await ctx
        .http()
        .post(api(`/deep-work/${id}/resume`))
        .set(user.auth)
        .send({});
      expect(pause.status).toBeGreaterThanOrEqual(400);
      expect(resume.status).toBeGreaterThanOrEqual(400);
    });

    it('lists the completed session and counts it on the dashboard', async () => {
      const list = await ctx
        .http()
        .get(api('/deep-work?status=COMPLETED'))
        .set(user.auth)
        .expect(200);
      expect(list.body.data.data.map((s: { id: string }) => s.id)).toContain(
        id,
      );
      const dash = await ctx
        .http()
        .get(api('/dashboard'))
        .set(user.auth)
        .expect(200);
      expect(dash.body.data.todayDeepWorkSessionsCount).toBe(1);
    });

    it('rejects a non-positive planned duration', async () => {
      await ctx
        .http()
        .post(api('/deep-work/start'))
        .set(user.auth)
        .send({ plannedDurationMinutes: 0 })
        .expect(400);
    });
  });
});

import {
  api,
  createE2EApp,
  E2EContext,
  localDate,
  signupAndLogin,
  TestUser,
} from './e2e/app';

describe('Reviews and AI Coach (e2e)', () => {
  let ctx: E2EContext;
  let user: TestUser;
  let goalId: string;
  const today = localDate();

  const checkIn = (u: TestUser, date: string, energy: number) =>
    ctx
      .http()
      .post(api('/daily-logs'))
      .set(u.auth)
      .send({
        date,
        energy,
        topPriorities: ['Close seed round'],
        mainSkill: 'Fundraising',
      })
      .expect(201);

  beforeAll(async () => {
    ctx = await createE2EApp();
    user = await signupAndLogin(ctx);
    await checkIn(user, localDate(-1), 4);
    await checkIn(user, today, 8);
    const goal = await ctx
      .http()
      .post(api('/goals'))
      .set(user.auth)
      .send({
        title: 'Raise seed',
        level: 'Quarterly',
        metric: 'USD k',
        baseline: 0,
        target: 500,
        deadline: localDate(60),
      })
      .expect(201);
    goalId = goal.body.data.id;
    await ctx
      .http()
      .post(api('/activities'))
      .set(user.auth)
      .send({
        title: 'Investor call',
        category: 'Sell',
        durationMinutes: 60,
        valueScore: 5,
        goalId,
      })
      .expect(201);
  });
  afterAll(() => ctx.close());

  describe('Reviews', () => {
    let dailyId: string;

    it('generates a Daily review that keeps the Morning Check-in energy', async () => {
      const res = await ctx
        .http()
        .post(api('/reviews/generate'))
        .set(user.auth)
        .send({
          type: 'Daily',
          date: today,
          wins: 'Signed LOI',
          lessons: 'Batch calls',
          tomorrowPriorities: 'Investor update',
        })
        .expect(201);
      const review = res.body.data;
      dailyId = review.id;
      expect(review).toMatchObject({
        type: 'Daily',
        summary: expect.any(String),
      });
      expect(review.date.slice(0, 10)).toBe(today);
      expect(review.recommendations).toMatchObject({
        aiProvider: 'gemini-primary',
        fallbackUsed: false,
      });
      expect(review.recommendations.stats).toMatchObject({
        energy: 8,
        activitiesLogged: 1,
      });

      const log = await ctx
        .http()
        .get(api(`/daily-logs/${today}`))
        .set(user.auth)
        .expect(200);
      expect(log.body.data).toMatchObject({
        energy: 8,
        wins: 'Signed LOI',
        lessons: 'Batch calls',
      });
    });

    it('updates energy everywhere when the reflection changes it', async () => {
      const res = await ctx
        .http()
        .post(api('/reviews/generate'))
        .set(user.auth)
        .send({ type: 'Daily', date: today, energy: 6 })
        .expect(201);
      expect(res.body.data.recommendations.stats.energy).toBe(6);
      dailyId = res.body.data.id; // re-generating replaces the day's Daily review
      const dash = await ctx
        .http()
        .get(api('/dashboard'))
        .set(user.auth)
        .expect(200);
      expect(dash.body.data.energy).toBe(6);
    });

    it('generates Weekly and Monthly reviews with average logged energy', async () => {
      for (const type of ['Weekly', 'Monthly']) {
        const res = await ctx
          .http()
          .post(api('/reviews/generate'))
          .set(user.auth)
          .send({ type, date: today })
          .expect(201);
        expect(res.body.data.type).toBe(type);
        expect(res.body.data.recommendations.stats.energy).toBe(5); // (4 + 6) / 2
      }
    });

    it('lists, reads and edits reviews', async () => {
      const list = await ctx
        .http()
        .get(api('/reviews?limit=20'))
        .set(user.auth)
        .expect(200);
      expect(
        new Set(list.body.data.data.map((r: { type: string }) => r.type)),
      ).toEqual(new Set(['Daily', 'Weekly', 'Monthly']));
      const weekly = await ctx
        .http()
        .get(api('/reviews?type=Weekly'))
        .set(user.auth)
        .expect(200);
      expect(
        weekly.body.data.data.every(
          (r: { type: string }) => r.type === 'Weekly',
        ),
      ).toBe(true);

      await ctx
        .http()
        .get(api(`/reviews/${dailyId}`))
        .set(user.auth)
        .expect(200);
      const edited = await ctx
        .http()
        .patch(api(`/reviews/${dailyId}`))
        .set(user.auth)
        .send({ summary: 'My own words' })
        .expect(200);
      expect(edited.body.data.summary).toBe('My own words');
    });

    it("still produces a review from the user's data when every AI key fails", async () => {
      const fresh = await signupAndLogin(ctx, 'Fallback CEO');
      await checkIn(fresh, today, 9);
      ctx.ai.down = true;
      try {
        const res = await ctx
          .http()
          .post(api('/reviews/generate'))
          .set(fresh.auth)
          .send({ type: 'Daily', date: today, wins: 'Shipped' })
          .expect(201);
        expect(res.body.data.recommendations.fallbackUsed).toBe(true);
        expect(res.body.data.summary.length).toBeGreaterThan(0);
        expect(res.body.data.recommendations.stats.energy).toBe(9);
      } finally {
        ctx.ai.down = false;
      }
    });
  });

  describe('AI Coach', () => {
    const expectCoach = (body: { data: Record<string, unknown> }) =>
      expect(body.data).toMatchObject({
        summary: expect.any(String),
        strengths: expect.any(Array),
        weaknesses: expect.any(Array),
        recommendations: expect.any(Array),
        priorityActions: expect.any(Array),
      });

    it("Morning coach answers from the user's data, including today's energy", async () => {
      const before = ctx.ai.prompts.length;
      const res = await ctx
        .http()
        .post(api('/ai/morning'))
        .set(user.auth)
        .send({ date: today })
        .expect(201);
      expectCoach(res.body);
      expect(res.body.data.metadata).toMatchObject({
        provider: 'gemini-primary',
        fallbackUsed: false,
      });
      const prompt = ctx.ai.prompts.slice(before).join('\n');
      expect(prompt).toContain('"energy":6');
      expect(prompt).toContain('Raise seed');
    });

    it.each(['review', 'weekly', 'monthly'])(
      '%s coach answers',
      async (kind) => {
        const res = await ctx
          .http()
          .post(api(`/ai/${kind}`))
          .set(user.auth)
          .send({ date: today })
          .expect(201);
        expectCoach(res.body);
      },
    );

    it('Chat coach answers a question', async () => {
      const res = await ctx
        .http()
        .post(api('/ai/chat'))
        .set(user.auth)
        .send({ message: 'What should I focus on today?' })
        .expect(201);
      expectCoach(res.body);
    });

    it("Goal insight answers for the user's goal only", async () => {
      const res = await ctx
        .http()
        .get(api(`/ai/goals/${goalId}/insight`))
        .set(user.auth)
        .expect(200);
      expectCoach(res.body);
      await ctx
        .http()
        .get(api('/ai/goals/not-a-uuid/insight'))
        .set(user.auth)
        .expect(400);
      const other = await signupAndLogin(ctx, 'Other CEO');
      const foreign = await ctx
        .http()
        .get(api(`/ai/goals/${goalId}/insight`))
        .set(other.auth);
      expect([403, 404]).toContain(foreign.status);
    });

    it('Dashboard insight answers', async () => {
      const res = await ctx
        .http()
        .get(api('/ai/dashboard-insight'))
        .set(user.auth)
        .expect(200);
      expectCoach(res.body);
    });

    it('Strategic coach stays locked until 30 logged days, then answers', async () => {
      const locked = await ctx
        .http()
        .post(api('/ai/strategic'))
        .set(user.auth)
        .send({})
        .expect(201);
      expect(locked.body.data).toMatchObject({
        locked: true,
        status: { eligible: false, loggedDays: 2, requiredDays: 30 },
      });

      const days = Array.from({ length: 28 }, (_, i) => {
        const d = new Date();
        return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (i + 2));
      });
      await ctx.prisma.dailyLog.createMany({
        data: days.map((date) => ({
          userId: user.id,
          date,
          energy: 7,
          topPriorities: ['Grow ARR'],
          ceoScore: 60,
        })),
      });

      const status = await ctx
        .http()
        .get(api('/ai/strategic/status'))
        .set(user.auth)
        .expect(200);
      expect(status.body.data).toMatchObject({
        eligible: true,
        loggedDays: 30,
      });
      const open = await ctx
        .http()
        .post(api('/ai/strategic'))
        .set(user.auth)
        .send({ customQuestion: 'Where am I losing time?' })
        .expect(201);
      expect(open.body.data.locked).toBeUndefined();
      expectCoach(open.body);
    });

    it("answers from the user's own numbers when all 3 AI keys fail", async () => {
      const fresh = await signupAndLogin(ctx, 'Offline CEO');
      await checkIn(fresh, today, 3);
      ctx.ai.down = true;
      try {
        const res = await ctx
          .http()
          .post(api('/ai/morning'))
          .set(fresh.auth)
          .send({ date: today })
          .expect(201);
        expect(res.body.data.metadata.fallbackUsed).toBe(true);
        expect(res.body.data.summary).toContain('Energy is 3/10');
      } finally {
        ctx.ai.down = false;
      }
    });

    it('counts successful AI requests against the daily limit', async () => {
      const usage = await ctx
        .http()
        .get(api('/ai/usage'))
        .set(user.auth)
        .expect(200);
      expect(usage.body.data.limit).toBe(20);
      expect(usage.body.data.count).toBeGreaterThanOrEqual(8);
      const sub = await ctx
        .http()
        .get(api('/subscriptions/me'))
        .set(user.auth)
        .expect(200);
      expect(sub.body.data.usage).toMatchObject({
        aiRequests: usage.body.data.count,
        aiRequestLimit: 20,
      });
    });
  });
});

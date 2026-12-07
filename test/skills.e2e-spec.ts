import {
  api,
  createE2EApp,
  E2EContext,
  localDate,
  signupAndLogin,
  TestUser,
} from './e2e/app';

const dims = (v: Partial<Record<string, number>> = {}) => ({
  speed: 5,
  quality: 5,
  consistency: 5,
  depth: 5,
  retention: 5,
  application: 5,
  confidence: 5,
  ...v,
});
// speed .15, quality .25, consistency .25, retention .15, application .2 -> 7.3 (depth/confidence not weighted)
const STRONG = dims({
  speed: 7,
  quality: 8,
  consistency: 6,
  depth: 2,
  retention: 9,
  application: 7,
  confidence: 3,
});

describe('Skills (e2e)', () => {
  let ctx: E2EContext;
  let user: TestUser;
  let skillId: string;

  const addEntry = (daysAgo: number, scores: Record<string, number>) =>
    ctx
      .http()
      .post(api(`/skills/${skillId}/entries`))
      .set(user.auth)
      .send({ skillId, date: localDate(-daysAgo), ...scores });
  const getSkill = () =>
    ctx
      .http()
      .get(api(`/skills/${skillId}`))
      .set(user.auth)
      .expect(200);

  beforeAll(async () => {
    ctx = await createE2EApp();
    user = await signupAndLogin(ctx);
  });
  afterAll(() => ctx.close());

  it('creates a skill at its baseline', async () => {
    const res = await ctx
      .http()
      .post(api('/skills'))
      .set(user.auth)
      .send({ name: 'Negotiation', baselineScore: 5 })
      .expect(201);
    expect(res.body.data).toMatchObject({
      name: 'Negotiation',
      baselineScore: 5,
      currentScore: 5,
      archived: false,
    });
    skillId = res.body.data.id;
  });

  it('requires all 7 dimensions on a 0-10 scale', async () => {
    const { confidence: _missing, ...six } = dims();
    void _missing;
    await addEntry(0, six).expect(400);
    await addEntry(0, dims({ quality: 11 })).expect(400);
    await addEntry(0, dims({ speed: -1 })).expect(400);
  });

  it('stores a 7-dimension entry', async () => {
    // previous 7-day window first: capability 5.0, so the score stays at the baseline
    const res = await addEntry(9, dims()).expect(201);
    expect(res.body.data).toMatchObject(dims());
    await addEntry(10, dims()).expect(201);
    expect((await getSkill()).body.data.currentScore).toBe(5);
  });

  it('moves the Capability Score toward each entry by at most 1 point', async () => {
    await addEntry(2, STRONG).expect(201);
    expect((await getSkill()).body.data.currentScore).toBe(6); // 5 -> 7.3, capped at +1
    await addEntry(1, STRONG).expect(201);
    expect((await getSkill()).body.data.currentScore).toBe(7);
    await addEntry(0, STRONG).expect(201);
    const skill = (await getSkill()).body.data;
    expect(skill.currentScore).toBe(7.3); // within 1 point: lands on the weighted score
    expect(skill.currentCapability).toBe(7.3);
  });

  it('lists entries with all 7 dimensions', async () => {
    const res = await ctx
      .http()
      .get(api(`/skills/${skillId}/entries?limit=10`))
      .set(user.auth)
      .expect(200);
    expect(res.body.data.data).toHaveLength(5);
    expect(Object.keys(res.body.data.data[0])).toEqual(
      expect.arrayContaining([
        'speed',
        'quality',
        'consistency',
        'depth',
        'retention',
        'application',
        'confidence',
      ]),
    );
  });

  it('computes the Compound Index: current 7-day average vs the previous 7 days', async () => {
    const res = await ctx
      .http()
      .get(api(`/skills/summary?from=${localDate(-13)}&to=${localDate()}`))
      .set(user.auth)
      .expect(200);
    expect(res.body.data.compoundIndex).toMatchObject({
      current7DayAvg: 7.3,
      previous7DayAvg: 5,
      delta: 2.3,
      percentageDelta: 46,
      compoundingStatus: 'Compounding',
      comparisonSource: 'previous',
    });
    const dash = await ctx
      .http()
      .get(api('/dashboard'))
      .set(user.auth)
      .expect(200);
    expect(dash.body.data.compoundIndex).toMatchObject({
      value: 46,
      compoundingStatus: 'Compounding',
    });
  });

  it("offers no access to another user's skill", async () => {
    const other = await signupAndLogin(ctx, 'Other CEO');
    const res = await ctx
      .http()
      .get(api(`/skills/${skillId}`))
      .set(other.auth);
    expect([403, 404]).toContain(res.status);
  });
});

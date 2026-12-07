import { randomUUID } from 'crypto';
import { api, createE2EApp, E2EContext } from './e2e/app';

const REFRESH_COOKIE = /refresh_token=([^;]+)/;
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const refreshCookie = (res: { headers: Record<string, unknown> }) => {
  const cookies = ([] as string[]).concat(
    (res.headers['set-cookie'] as string[]) ?? [],
  );
  const match = cookies.map((c) => REFRESH_COOKIE.exec(c)).find(Boolean);
  return match ? match[1] : null;
};

describe('Auth (e2e)', () => {
  let ctx: E2EContext;
  const email = `e2e-auth-${randomUUID()}@example.test`;
  const password = 'Str0ng!Passw0rd';

  beforeAll(async () => {
    ctx = await createE2EApp();
  });
  afterAll(() => ctx.close());

  it('signs up a new user without returning the password', async () => {
    const res = await ctx
      .http()
      .post(api('/auth/signup'))
      .send({ name: 'Auth CEO', email, password, timezone })
      .expect(201);
    expect(res.body).toMatchObject({
      success: true,
      data: { email, name: 'Auth CEO' },
    });
    expect(JSON.stringify(res.body)).not.toContain(password);
  });

  it('rejects a duplicate signup and an invalid payload', async () => {
    await ctx
      .http()
      .post(api('/auth/signup'))
      .send({ name: 'Again', email, password, timezone })
      .expect(409);
    await ctx
      .http()
      .post(api('/auth/signup'))
      .send({ name: 'Bad', email: 'not-an-email', password: 'short', timezone })
      .expect(400);
  });

  it('rejects a wrong password and protects private routes', async () => {
    await ctx
      .http()
      .post(api('/auth/login'))
      .send({ email, password: 'Wr0ng!Passw0rd' })
      .expect(401);
    await ctx.http().get(api('/users/me')).expect(401);
  });

  it('logs in, rotates the refresh token twice in the same second, then logs out', async () => {
    const login = await ctx
      .http()
      .post(api('/auth/login'))
      .send({ email, password })
      .expect(200);
    expect(login.body.data.accessToken).toEqual(expect.any(String));
    const first = refreshCookie(login);
    expect(first).toBeTruthy();

    await ctx
      .http()
      .get(api('/users/me'))
      .set('Authorization', `Bearer ${login.body.data.accessToken}`)
      .expect(200);

    // Two refreshes back to back (same second): each must issue a new, unique token
    const r1 = await ctx
      .http()
      .post(api('/auth/refresh'))
      .send({ refreshToken: first })
      .expect(200);
    const second = refreshCookie(r1);
    const r2 = await ctx
      .http()
      .post(api('/auth/refresh'))
      .send({ refreshToken: second })
      .expect(200);
    const third = refreshCookie(r2);
    expect(new Set([first, second, third]).size).toBe(3);
    expect(r2.body.data.accessToken).not.toBe(r1.body.data.accessToken);

    // A rotated token cannot be replayed
    await ctx
      .http()
      .post(api('/auth/refresh'))
      .send({ refreshToken: first })
      .expect(401);

    // The refresh cookie alone also works
    const viaCookie = await ctx
      .http()
      .post(api('/auth/refresh'))
      .set('Cookie', `refresh_token=${third}`)
      .expect(200);
    const fourth = refreshCookie(viaCookie);

    const logout = await ctx
      .http()
      .post(api('/auth/logout'))
      .send({ refreshToken: fourth })
      .expect(200);
    expect(logout.body.data).toEqual({ message: 'Logged out successfully' });
    await ctx
      .http()
      .post(api('/auth/refresh'))
      .send({ refreshToken: fourth })
      .expect(401);
  });

  it('accepts concurrent refreshes of one token only once', async () => {
    const login = await ctx
      .http()
      .post(api('/auth/login'))
      .send({ email, password })
      .expect(200);
    const token = refreshCookie(login);
    const results = await Promise.all([
      ctx.http().post(api('/auth/refresh')).send({ refreshToken: token }),
      ctx.http().post(api('/auth/refresh')).send({ refreshToken: token }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  });
});

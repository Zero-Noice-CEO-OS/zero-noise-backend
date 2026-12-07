import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Prisma, RefreshToken } from '@prisma/client';
import type { PrismaService } from '../../../prisma/prisma.service';
import type { EmailNotificationService } from '../../notifications/service/email-notification.service';
import { AuthService } from './auth.service';

jest.mock('bcrypt', () => ({
  compare: jest.fn().mockResolvedValue(true),
}));

type StoredToken = Pick<RefreshToken, 'userId' | 'token' | 'expiresAt' | 'revoked'>;

const user = {
  id: 'user-1',
  name: 'Refresh Test',
  email: 'refresh@example.test',
  password: 'hashed-password',
  timezone: 'UTC',
  role: 'Founder',
  passwordVersion: 2,
};
const credentials = { email: user.email, password: 'test-password' };

function setup() {
  const jwt = new JwtService();
  const config = new ConfigService({ JWT_ACCESS_SECRET: 'test-access', JWT_REFRESH_SECRET: 'test-refresh' });
  const beforeCreate = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
  let records = new Map<string, StoredToken>();
  let pending = Promise.resolve();

  const client = (tokens: Map<string, StoredToken>) => ({
    user: {
      findFirst: jest.fn().mockResolvedValue(user),
      findUnique: jest.fn().mockResolvedValue(user),
    },
    refreshToken: {
      async create({ data }: { data: Omit<StoredToken, 'revoked'> }) {
        await beforeCreate();
        if (tokens.has(data.token)) throw new Error('Unique constraint failed on refresh token');
        const created = { ...data, revoked: false };
        tokens.set(data.token, created);
        return created;
      },
      async updateMany({ where, data }: { where: Prisma.RefreshTokenWhereInput; data: { revoked: boolean } }) {
        const expiresAt = where.expiresAt as { gt: Date };
        const current = typeof where.token === 'string' ? tokens.get(where.token) : undefined;
        if (!current || current.userId !== where.userId || current.revoked !== where.revoked ||
          current.expiresAt <= expiresAt.gt) {
          return { count: 0 };
        }
        tokens.set(current.token, { ...current, ...data });
        return { count: 1 };
      },
    },
  });

  const prisma = {
    get user() { return client(records).user; },
    get refreshToken() { return client(records).refreshToken; },
    $transaction<T>(callback: (tx: ReturnType<typeof client>) => Promise<T>) {
      const run = pending.then(async () => {
        const draft = new Map(records);
        const result = await callback(client(draft));
        records = draft;
        return result;
      });
      pending = run.then(() => undefined, () => undefined);
      return run;
    },
  };
  const auth = new AuthService(prisma as unknown as PrismaService, jwt, {} as EmailNotificationService, config);
  return { auth, jwt, beforeCreate, records: () => records };
}

describe('refresh token rotation', () => {
  beforeEach(() => jest.useFakeTimers({ now: new Date('2026-07-02T12:00:00Z') }));
  afterEach(() => jest.useRealTimers());

  it('issues unique access and refresh tokens across login and repeated same-second rotations', async () => {
    const { auth, jwt, records } = setup();
    const login = await auth.login(credentials);
    const first = await auth.refresh(login.refreshToken);
    const second = await auth.refresh(first.refreshToken);
    const third = await auth.refresh(second.refreshToken);
    const pairs = [login, first, second, third];

    expect(new Set(pairs.flatMap(({ accessToken, refreshToken }) => [accessToken, refreshToken])).size).toBe(8);
    for (const { accessToken, refreshToken } of pairs) {
      expect(jwt.decode(accessToken)).toMatchObject({ iat: Date.now() / 1000, passwordVersion: 2 });
      expect(jwt.decode(refreshToken)).toMatchObject({ iat: Date.now() / 1000, passwordVersion: 2 });
    }
    expect(Array.from(records().values()).map(({ revoked }) => revoked)).toEqual([true, true, true, false]);
  });

  it('returns 401 when a revoked token is reused', async () => {
    const { auth } = setup();
    const login = await auth.login(credentials);
    await auth.refresh(login.refreshToken);

    await expect(auth.refresh(login.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('returns 401 when the stored refresh token has expired', async () => {
    const { auth, records } = setup();
    const { refreshToken } = await auth.login(credentials);
    records().get(auth.hashToken(refreshToken))!.expiresAt = new Date();

    await expect(auth.refresh(refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('returns 401 when the JWT has expired', async () => {
    const { auth } = setup();
    const { refreshToken } = await auth.login(credentials);
    jest.setSystemTime(new Date('2026-07-09T12:00:00Z'));

    await expect(auth.refresh(refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('allows only one concurrent refresh with the same token', async () => {
    const { auth, records } = setup();
    const { refreshToken } = await auth.login(credentials);
    const results = await Promise.allSettled([auth.refresh(refreshToken), auth.refresh(refreshToken)]);

    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({
      reason: expect.any(UnauthorizedException),
    });
    expect(records().size).toBe(2);
  });

  it('keeps the previous token usable if storing its replacement fails', async () => {
    const { auth, beforeCreate, records } = setup();
    const { refreshToken } = await auth.login(credentials);
    beforeCreate.mockRejectedValueOnce(new Error('Could not store replacement'));

    await expect(auth.refresh(refreshToken)).rejects.toThrow('Could not store replacement');
    expect(records().get(auth.hashToken(refreshToken))?.revoked).toBe(false);
    await expect(auth.refresh(refreshToken)).resolves.toHaveProperty('refreshToken');
  });
});

import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../../prisma/prisma.service';
import { EmailNotificationService } from '../../notifications/service/email-notification.service';
import { SignupDto } from '../dto/signup.dto';
import { AuthService } from './auth.service';

jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('hashed-password'),
}));

describe('Signup', () => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
  const create = jest.fn(async ({ data }) => ({ ...data, id: 'new-user', createdAt: new Date() }));
  const tx = {
    user: { create },
    userPreference: { create: jest.fn() },
    subscription: { create: jest.fn() },
  };
  const prisma = {
    user: { findFirst: jest.fn().mockResolvedValue(null) },
    $transaction: (callback: (client: typeof tx) => unknown) => callback(tx),
  };
  const auth = new AuthService(
    prisma as unknown as PrismaService,
    new JwtService(),
    { sendWelcome: jest.fn().mockResolvedValue(true) } as unknown as EmailNotificationService,
    new ConfigService(),
  );

  it.each([
    ['keeps the provided role and custom timezone', { role: 'CEO', timezone: 'Asia/Kolkata' }, 'CEO'],
    ['defaults the omitted role and keeps the custom timezone', { timezone: 'America/New_York' }, 'Founder'],
    ['accepts the default timezone without a role', { timezone: 'UTC' }, 'Founder'],
  ])('%s', async (_description, profile, expectedRole) => {
    const dto = await pipe.transform({
      name: 'Signup Test',
      email: 'signup@example.test',
      password: 'TestSignup!7Beta',
      ...profile,
    }, { type: 'body', metatype: SignupDto });

    await expect(auth.signup(dto)).resolves.toMatchObject({
      role: expectedRole,
      timezone: profile.timezone,
    });
    expect(create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ role: expectedRole, timezone: profile.timezone }),
    });
  });
});

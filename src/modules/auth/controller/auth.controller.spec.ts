import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import type { EmailNotificationService } from '../../notifications/service/email-notification.service';
import type { AuthService } from '../service/auth.service';
import { AuthController } from './auth.controller';

describe('AuthController native sessions', () => {
  const credentials = { email: 'founder@example.com', password: 'Password!123' };
  const loginResult = { user: { id: 'user-id' }, accessToken: 'access', refreshToken: 'refresh' };
  const rotated = { accessToken: 'next-access', refreshToken: 'next-refresh' };
  const auth = { login: jest.fn(), refresh: jest.fn() };
  const controller = new AuthController(auth as unknown as AuthService, {} as EmailNotificationService, new ConfigService({ NODE_ENV: 'production' }));
  const request = (headers: Record<string, string> = {}) => ({ get: (name: string) => headers[name], headers }) as Request;

  beforeEach(() => {
    jest.clearAllMocks();
    auth.login.mockResolvedValue(loginResult);
    auth.refresh.mockResolvedValue(rotated);
  });

  it('uses the same account service and provides the native refresh token', async () => {
    await expect(controller.nativeLogin(credentials, request({ 'user-agent': 'ZERO NOISE' }))).resolves.toEqual(loginResult);
    expect(auth.login).toHaveBeenCalledWith(credentials, 'ZERO NOISE');
    await expect(controller.nativeRefresh({ refreshToken: 'refresh' }, request())).resolves.toEqual(rotated);
    expect(auth.refresh).toHaveBeenCalledWith('refresh');
  });

  it('rejects browser requests and missing refresh tokens', async () => {
    await expect(controller.nativeLogin(credentials, request({ origin: 'https://example.com' }))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.nativeRefresh({ refreshToken: 'refresh' }, request({ 'sec-fetch-site': 'same-origin' }))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.nativeRefresh({}, request())).rejects.toBeInstanceOf(BadRequestException);
    expect(auth.login).not.toHaveBeenCalled();
    expect(auth.refresh).not.toHaveBeenCalled();
  });

  it('keeps tokens out of the browser response body', async () => {
    const cookie = jest.fn();
    const response = { cookie } as unknown as Response;
    await expect(controller.login(credentials, request(), response)).resolves.toEqual({ user: loginResult.user, accessToken: loginResult.accessToken });
    expect(cookie).toHaveBeenCalledWith(expect.any(String), 'refresh', expect.objectContaining({ httpOnly: true, secure: true }));
  });
});

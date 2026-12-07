import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { AllAIProvidersFailedError } from '../../src/modules/ai/service/ai-failover';
import { GeminiService } from '../../src/modules/ai/service/gemini.service';
import { EmailNotificationService } from '../../src/modules/notifications/service/email-notification.service';
import { PrismaService } from '../../src/prisma/prisma.service';

/** Stands in for the Gemini -> Gemini -> Groq chain: answers instantly, or fails like all 3 keys down. */
export class FakeAI {
  down = false;
  prompts: string[] = [];

  get available() {
    return true;
  }

  async generate(prompt: string) {
    this.prompts.push(prompt);
    if (this.down) {
      throw new AllAIProvidersFailedError([
        'gemini-primary: quota',
        'gemini-secondary: quota',
        'groq: timeout',
      ]);
    }
    return {
      text: JSON.stringify({
        summary: 'E2E coach: energy and goals reviewed.',
        strengths: ['Logged deep work'],
        weaknesses: ['Noise above 20%'],
        recommendations: ['Cut one Waste activity'],
        priorityActions: ['Protect a 90-minute block'],
        motivationalMessage: 'Keep compounding.',
      }),
      providerId: 'gemini-primary',
      model: 'e2e-fake',
      durationMs: 1,
    };
  }

  async generateText(prompt: string) {
    return (await this.generate(prompt)).text;
  }

  async callGemini(prompt: string) {
    return this.generateText(prompt);
  }
}

export interface E2EContext {
  app: NestExpressApplication;
  prisma: PrismaService;
  ai: FakeAI;
  http: () => ReturnType<typeof request>;
  close: () => Promise<void>;
}

/** Boots the real AppModule (real DB, guards, validation, envelopes) with AI and email faked. */
export async function createE2EApp(): Promise<E2EContext> {
  // Rate limiting is per IP and every request here comes from 127.0.0.1
  jest.spyOn(ThrottlerGuard.prototype, 'canActivate').mockResolvedValue(true);

  const ai = new FakeAI();
  const emailMock = Object.fromEntries(
    Object.getOwnPropertyNames(EmailNotificationService.prototype)
      .filter((name) => name !== 'constructor')
      .map((name) => [name, jest.fn().mockResolvedValue(true)]),
  );

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(GeminiService)
    .useValue(ai)
    .overrideProvider(EmailNotificationService)
    .useValue(emailMock)
    .compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>({
    rawBody: true,
    logger: ['error'],
  });
  configureApp(app);
  await app.init();

  return {
    app,
    prisma: app.get(PrismaService),
    ai,
    http: () => request(app.getHttpServer()),
    close: () => app.close(),
  };
}

export const api = (path: string) => `/api/v1${path}`;

/** YYYY-MM-DD of the local calendar day, offset by `days`. */
export function localDate(days = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface TestUser {
  id: string;
  email: string;
  password: string;
  token: string;
  auth: { Authorization: string };
}

/** Signs up a fresh user (unique email) and logs in. */
export async function signupAndLogin(
  ctx: E2EContext,
  name = 'E2E CEO',
): Promise<TestUser> {
  const email = `e2e-${randomUUID()}@example.test`;
  const password = 'Str0ng!Passw0rd';
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const signup = await ctx
    .http()
    .post(api('/auth/signup'))
    .send({ name, email, password, timezone });
  if (signup.status !== 201) {
    throw new Error(
      `signup failed: ${signup.status} ${JSON.stringify(signup.body)}`,
    );
  }
  const login = await ctx
    .http()
    .post(api('/auth/login'))
    .send({ email, password });
  if (login.status !== 200) {
    throw new Error(
      `login failed: ${login.status} ${JSON.stringify(login.body)}`,
    );
  }
  const token = login.body.data.accessToken as string;
  return {
    id: login.body.data.user.id,
    email,
    password,
    token,
    auth: { Authorization: `Bearer ${token}` },
  };
}

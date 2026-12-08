import { ValidationPipe } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import type { AuthService } from '../../auth/service/auth.service';
import { UsersService } from '../../users/service/users.service';
import { NotificationsController } from '../controller/notifications.controller';
import { SendTestNotificationDto } from '../dto/send-test-notification.dto';
import type { EmailProvider } from '../providers/email.provider';
import type { InAppProvider } from '../providers/in-app.provider';
import { PushProvider } from '../providers/push.provider';
import type { NativePushProvider } from '../providers/native-push.provider';
import type { EmailNotificationService } from './email-notification.service';
import { NotificationDispatcherService } from './notification-dispatcher.service';

describe('notification test endpoint', () => {
  it.each([undefined, {}])('saves a default bell notification for the authenticated user with body %p', async (body) => {
    const store = { deliver: jest.fn().mockResolvedValue(true) };
    const email = { deliver: jest.fn() };
    const push = { deliver: jest.fn().mockResolvedValue(undefined) } as unknown as PushProvider;
    const dispatcher = new NotificationDispatcherService(
      {} as PrismaService, store as unknown as InAppProvider, email as unknown as EmailProvider, push,
    );
    const controller = new NotificationsController(dispatcher, push, {} as NativePushProvider);
    const validated = await new ValidationPipe({ transform: true, whitelist: true }).transform(body, {
      type: 'body',
      metatype: SendTestNotificationDto,
    });

    await expect(controller.sendTestNotification('user-1', validated)).resolves.toEqual({ success: true });
    expect(store.deliver).toHaveBeenCalledWith('user-1', 'System', 'Test notification', 'Your notification bell is working.');
    expect(email.deliver).not.toHaveBeenCalled();
  });
});

describe('notification preference persistence', () => {
  it('returns saved settings after a fresh read, including false values', async () => {
    let saved = {
      theme: 'dark', dayStart: '09:00', dayEnd: '17:00',
      reminderEnabled: true, notificationEnabled: true, aiEnabled: true,
    };
    const prisma = {
      userPreference: {
        findUnique: jest.fn(async () => saved),
        update: jest.fn(async ({ data }) => (saved = { ...saved, ...data })),
      },
      user: {
        findUnique: jest.fn(async () => ({ timezone: 'Asia/Kolkata', userPreference: saved })),
      },
      $transaction: async (task: (db: unknown) => unknown) => task(prisma),
    };
    const users = new UsersService(prisma as unknown as PrismaService, {} as AuthService, {} as EmailNotificationService);
    const disabled = { reminderEnabled: false, notificationEnabled: false, aiEnabled: false };
    await expect(users.updatePreferences('user-1', disabled)).resolves.toMatchObject(disabled);
    await expect(users.getPreferences('user-1')).resolves.toMatchObject({ ...disabled, theme: 'dark' });
    await users.updatePreferences('user-1', { reminderEnabled: true });
    await expect(users.getPreferences('user-1')).resolves.toMatchObject({ ...disabled, reminderEnabled: true });
  });

  it('stores browser push opt-in and removes only the requesting user’s subscription', async () => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      WEB_PUSH_PUBLIC_KEY: 'test-public',
      WEB_PUSH_PRIVATE_KEY: 'test-private',
      WEB_PUSH_SUBJECT: 'mailto:push@example.com',
    });
    try {
      const records = new Map<string, { userId: string; endpoint: string }>();
      const repository = {
        findFirst: jest.fn(async ({ where }) => records.get(where.endpoint)?.userId === where.userId
          ? records.get(where.endpoint) : null),
        upsert: jest.fn(async ({ create }) => records.set(create.endpoint, create)),
        deleteMany: jest.fn(async ({ where }) => {
          if (records.get(where.endpoint)?.userId === where.userId) records.delete(where.endpoint);
        }),
      };
      const push = new PushProvider({ browserPushSubscription: repository } as unknown as PrismaService);
      const endpoint = 'https://fcm.googleapis.com/fcm/send/example';
      await push.subscribe('user-1', { endpoint, auth: 'auth', p256dh: 'key' });
      await expect(push.status('user-1', endpoint)).resolves.toMatchObject({ enabled: true });
      await push.unsubscribe('user-2', endpoint);
      await expect(push.status('user-1', endpoint)).resolves.toMatchObject({ enabled: true });
      await push.unsubscribe('user-1', endpoint);
      await expect(push.status('user-1', endpoint)).resolves.toMatchObject({ enabled: false });
      await expect(push.subscribe('user-1', { endpoint: 'https://localhost/push', auth: 'auth', p256dh: 'key' }))
        .rejects.toThrow('Unsupported browser push endpoint');
    } finally {
      jest.restoreAllMocks();
    }
  });
});

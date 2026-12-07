import { ServiceUnavailableException } from '@nestjs/common';
import type { PrismaService } from '../../../prisma/prisma.service';
import { InAppProvider } from '../providers/in-app.provider';
import type { EmailProvider } from '../providers/email.provider';
import type { PushProvider } from '../providers/push.provider';
import { NotificationDispatcherService } from './notification-dispatcher.service';

describe('Settings test notification', () => {
  const payload = { title: 'Test notification', body: 'Your notification bell is working.' };

  function setup() {
    const create = jest.fn().mockResolvedValue({ id: 'notification-1' });
    const deliver = jest.fn().mockRejectedValue(new Error('Push unavailable'));
    const prisma = { notification: { create } } as unknown as PrismaService;
    const dispatcher = new NotificationDispatcherService(
      prisma, new InAppProvider(prisma), {} as EmailProvider, { deliver } as unknown as PushProvider,
    );
    return { dispatcher, create, deliver };
  }

  it('persists the notification and refreshes the bell even if browser push fails', async () => {
    const { dispatcher, create } = setup();
    const notify = jest.fn();
    const subscription = dispatcher.eventsForUser('user-1').subscribe(notify);
    try {
      await expect(dispatcher.sendTest('user-1', 'Generic', payload)).resolves.toEqual({ success: true });
      expect(create).toHaveBeenCalledWith({ data: expect.objectContaining({
        userId: 'user-1', title: payload.title, message: payload.body, type: 'REMINDER',
      }) });
      expect(notify).toHaveBeenCalledWith({ data: 'refresh' });
    } finally {
      subscription.unsubscribe();
    }
  });

  it('reports a failed in-app write and does not attempt browser push', async () => {
    const { dispatcher, create, deliver } = setup();
    create.mockRejectedValue(new Error('Database unavailable'));
    await expect(dispatcher.sendTest('user-1', 'Generic', payload)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(deliver).not.toHaveBeenCalled();
  });
});

import type { PrismaService } from '../../../prisma/prisma.service';
import { NativePushProvider } from './native-push.provider';

describe('NativePushProvider', () => {
  const updatedAt = new Date('2026-12-08T00:00:00Z');
  const device = { token: 'ExpoPushToken[test-device]', updatedAt };
  const prisma = {
    nativePushDevice: { findMany: jest.fn(), upsert: jest.fn(), deleteMany: jest.fn() },
    nativePushReceipt: { findMany: jest.fn(), create: jest.fn(), deleteMany: jest.fn() },
  };
  const provider = new NativePushProvider(prisma as unknown as PrismaService);
  const previous = process.env.EXPO_NATIVE_PUSH_ENABLED;
  const network = jest.spyOn(global, 'fetch');

  beforeEach(() => { jest.clearAllMocks(); process.env.EXPO_NATIVE_PUSH_ENABLED = 'true'; });
  afterAll(() => {
    if (previous === undefined) delete process.env.EXPO_NATIVE_PUSH_ENABLED;
    else process.env.EXPO_NATIVE_PUSH_ENABLED = previous;
    network.mockRestore();
  });

  it('registers a token to a user and unregisters only that user’s record', async () => {
    await provider.subscribe('user-1', device.token);
    expect(prisma.nativePushDevice.upsert).toHaveBeenCalledWith({ where: { token: device.token }, create: { token: device.token, userId: 'user-1' }, update: { userId: 'user-1' } });
    await provider.unsubscribe('user-1', device.token);
    expect(prisma.nativePushDevice.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1', token: device.token } });
  });

  it('sends generic workspace alerts and queues the receipt', async () => {
    prisma.nativePushDevice.findMany.mockResolvedValue([device]);
    network.mockResolvedValue(Response.json({ data: [{ status: 'ok', id: 'ticket-1' }] }));
    await provider.deliver('user-1');
    const payload = JSON.parse(network.mock.calls[0][1]?.body as string);
    expect(payload).toEqual([expect.objectContaining({ to: device.token, body: 'A notification is waiting in your workspace.', data: { screen: 'notifications' } })]);
    expect(prisma.nativePushReceipt.create).toHaveBeenCalledWith({ data: { id: 'ticket-1', token: device.token, deviceUpdatedAt: updatedAt } });
  });

  it('removes only the original registration for an invalid receipt', async () => {
    prisma.nativePushReceipt.findMany.mockResolvedValue([{ id: 'ticket-1', token: device.token, deviceUpdatedAt: updatedAt }]);
    network.mockResolvedValue(Response.json({ data: { 'ticket-1': { status: 'error', details: { error: 'DeviceNotRegistered' } } } }));
    await provider.processReceipts();
    expect(prisma.nativePushDevice.deleteMany).toHaveBeenCalledWith({ where: { token: device.token, updatedAt } });
    expect(prisma.nativePushReceipt.deleteMany).toHaveBeenCalledWith({ where: { id: 'ticket-1' } });
  });
});

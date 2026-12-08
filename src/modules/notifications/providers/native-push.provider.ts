import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../../prisma/prisma.service';

type Ticket = { status: 'ok' | 'error'; id?: string; details?: { error?: string } };
const endpoint = 'https://exp.host/--/api/v2/push/';

@Injectable()
export class NativePushProvider {
  private readonly logger = new Logger(NativePushProvider.name);

  constructor(private readonly prisma: PrismaService) {}

  async subscribe(userId: string, token: string) {
    if (process.env.EXPO_NATIVE_PUSH_ENABLED !== 'true') throw new ServiceUnavailableException('Device push is unavailable.');
    await this.prisma.nativePushDevice.upsert({ where: { token }, create: { token, userId }, update: { userId } });
    return { enabled: true };
  }

  async unsubscribe(userId: string, token: string) {
    if (process.env.EXPO_NATIVE_PUSH_ENABLED !== 'true') return { enabled: false };
    await this.prisma.nativePushDevice.deleteMany({ where: { userId, token } });
    return { enabled: false };
  }

  private async request<T>(path: 'send' | 'getReceipts', payload: unknown): Promise<T> {
    const secret = process.env.EXPO_PUSH_ACCESS_TOKEN;
    const response = await fetch(endpoint + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(secret ? { Authorization: `Bearer ${secret}` } : {}) },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw new Error(`Expo push returned HTTP ${response.status}`);
    const envelope = await response.json() as { data?: T };
    if (!envelope.data) throw new Error('Invalid Expo push response');
    return envelope.data;
  }

  async deliver(userId: string, payload?: { title?: string; body?: string; screen?: string }) {
    if (process.env.EXPO_NATIVE_PUSH_ENABLED !== 'true') return;
    try {
      const devices = await this.prisma.nativePushDevice.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' }, take: 100 });
      if (!devices.length) return;
      const tickets = await this.request<Ticket[]>('send', devices.map(({ token }) => ({
        to: token,
        title: payload?.title || 'ZERO NOISE',
        body: payload?.body || 'A notification is waiting in your workspace.',
        sound: 'default',
        priority: 'high',
        channelId: 'workspace',
        ttl: 3600,
        data: { screen: payload?.screen || 'notifications' },
      })));
      await Promise.all(devices.map(async ({ token, updatedAt }, index) => {
        const ticket = tickets[index];
        if (ticket?.details?.error === 'DeviceNotRegistered') {
          await this.prisma.nativePushDevice.deleteMany({ where: { token, userId, updatedAt } });
        } else if (ticket?.status === 'ok' && ticket.id) {
          await this.prisma.nativePushReceipt.create({ data: { id: ticket.id, token, deviceUpdatedAt: updatedAt } });
        }
      }));
    } catch {
      this.logger.warn('Native push delivery could not be processed.');
    }
  }

  @Cron('*/15 * * * *', { name: 'native-push-receipts', waitForCompletion: true })
  async processReceipts() {
    if (process.env.EXPO_NATIVE_PUSH_ENABLED !== 'true') return;
    try {
      const now = Date.now();
      await this.prisma.nativePushReceipt.deleteMany({ where: { createdAt: { lt: new Date(now - 86400000) } } });
      const pending = await this.prisma.nativePushReceipt.findMany({
        where: { createdAt: { lte: new Date(now - 15 * 60000) } }, orderBy: { createdAt: 'asc' }, take: 300,
      });
      if (!pending.length) return;
      const receipts = await this.request<Record<string, Ticket>>('getReceipts', { ids: pending.map(({ id }) => id) });
      for (const { id, token, deviceUpdatedAt } of pending) {
        const result = receipts[id];
        if (!result) continue;
        if (result.details?.error === 'DeviceNotRegistered') {
          await this.prisma.nativePushDevice.deleteMany({ where: { token, updatedAt: deviceUpdatedAt } });
        }
        await this.prisma.nativePushReceipt.deleteMany({ where: { id } });
      }
    } catch {
      this.logger.warn('Native push receipts could not be processed.');
    }
  }
}

import { ForbiddenException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service';
import { ActivityAutoCategorizationService } from '../activities/service/activity-auto-categorization.service';
import { CeoScoreCalculator } from '../../shared/calculators/ceo-score/ceo-score.calculator';
import { dateInTimezone, utcDate } from './v2-validation';

const instructions = [
  'Morning: MORNING 7 Ship the demo',
  'Activity: ACTIVITY 30 Write API tests',
  'Evening: EVENING The demo went live',
].join('\n');

const payloadSchema = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z.array(z.object({
    changes: z.array(z.object({
      field: z.string(),
      value: z.object({
        metadata: z.object({ phone_number_id: z.string() }).optional(),
        messages: z.array(z.unknown()).optional(),
      }),
    })),
  })),
});
const textMessage = z.object({
  id: z.string().min(1).max(200),
  from: z.string().regex(/^\d{7,15}$/),
  type: z.literal('text'),
  text: z.object({ body: z.string().trim().min(1).max(4000) }),
});

export function verifyWhatsAppSignature(body: Buffer, signature: string, secret: string) {
  if (!secret || !/^sha256=[a-fA-F0-9]{64}$/.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'));
}

export function extractWhatsAppMessages(body: unknown, phoneId: string) {
  const result = payloadSchema.safeParse(body);
  if (!result.success || !phoneId) return [];
  return result.data.entry.flatMap((entry) => entry.changes.flatMap(({ field, value }) => {
    if (field !== 'messages' || value.metadata?.phone_number_id !== phoneId) return [];
    return (value.messages ?? []).flatMap((raw) => {
      const message = textMessage.safeParse(raw);
      return message.success ? [message.data] : [];
    });
  })).slice(0, 50);
}

export function parseWhatsAppCommand(text: string) {
  const value = text.trim();
  const daily = /^morning\s+(10|[1-9])\s+([\s\S]{1,300})$/i.exec(value);
  if (daily) return { kind: 'morning' as const, energy: Number(daily[1]), priority: daily[2] };
  const activity = /^activity\s+(\d{1,3})\s+([\s\S]{1,160})$/i.exec(value);
  if (activity && Number(activity[1]) >= 1 && Number(activity[1]) <= 480) {
    return { kind: 'activity' as const, minutes: Number(activity[1]), title: activity[2] };
  }
  const review = /^evening\s+([\s\S]{1,2000})$/i.exec(value);
  if (review) return { kind: 'evening' as const, wins: review[1] };
  return { kind: 'help' as const };
}

const hash = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly classifier: ActivityAutoCategorizationService,
    private readonly score: CeoScoreCalculator,
  ) {}

  private get live() {
    return ['WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_PHONE_ID', 'WHATSAPP_ACCESS_TOKEN']
      .every((key) => !!this.config.get<string>(key));
  }

  async status(userId: string) {
    const link = await this.prisma.whatsAppLink.findUnique({ where: { userId }, select: { phone: true } });
    return {
      phone: link?.phone ?? null,
      mode: this.live ? 'live' : 'test',
      businessNumber: this.config.get<string>('WHATSAPP_BUSINESS_NUMBER') ?? null,
    };
  }

  async startLink(userId: string) {
    if (!this.live) throw new ServiceUnavailableException('WhatsApp is in test mode.');
    const code = randomBytes(8).toString('hex');
    const data = { codeHash: hash(code), codeExpiresAt: new Date(Date.now() + 10 * 60000) };
    await this.prisma.whatsAppLink.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    return { code };
  }

  async unlink(userId: string) {
    await this.prisma.whatsAppLink.deleteMany({ where: { userId } });
    return { unlinked: true };
  }

  verify(mode: unknown, token: unknown, challenge: unknown) {
    const expected = this.config.get<string>('WHATSAPP_VERIFY_TOKEN');
    if (!this.live || !expected || mode !== 'subscribe' || token !== expected ||
      typeof challenge !== 'string' || !/^\d{1,30}$/.test(challenge)) throw new ForbiddenException();
    return challenge;
  }

  async webhook(rawBody: Buffer | undefined, signature: string, body: unknown) {
    const secret = this.config.get<string>('WHATSAPP_APP_SECRET') ?? '';
    if (!this.live || !rawBody || !verifyWhatsAppSignature(rawBody, signature, secret)) {
      throw new ForbiddenException('Invalid WhatsApp signature.');
    }
    const phoneId = this.config.get<string>('WHATSAPP_PHONE_ID') ?? '';
    for (const message of extractWhatsAppMessages(body, phoneId)) {
      const linkMatch = /^link\s+([a-f0-9]{16})$/i.exec(message.text.body);
      if (linkMatch) {
        const linked = await this.linkNumber(message.from, linkMatch[1].toLowerCase());
        await this.send(phoneId, message.from, linked ? 'WhatsApp linked.\n' + instructions : 'Link code invalid or expired.');
        continue;
      }
      const user = await this.prisma.whatsAppLink.findUnique({ where: { phone: message.from }, select: { userId: true } });
      if (!user) {
        await this.send(phoneId, message.from, 'Generate a LINK code in Zero Noise settings first.');
        continue;
      }
      const id = 'wa:' + message.id;
      const reply = await this.applyCommand(user.userId, id, message.text.body);
      const pending = await this.prisma.whatsAppMessage.findUnique({ where: { id }, select: { deliveredAt: true } });
      if (!pending?.deliveredAt) {
        await this.send(phoneId, message.from, reply);
        await this.prisma.whatsAppMessage.update({ where: { id }, data: { deliveredAt: new Date() } });
      }
    }
    return { received: true };
  }

  async simulate(userId: string, text: string) {
    if (this.live) throw new ForbiddenException('The simulator is available in test mode only.');
    await this.prisma.whatsAppLink.upsert({ where: { userId }, create: { userId }, update: {} });
    return { reply: await this.applyCommand(userId, 'test:' + randomUUID(), text) };
  }

  private async linkNumber(phone: string, code: string) {
    try {
      const result = await this.prisma.whatsAppLink.updateMany({
        where: { codeHash: hash(code), codeExpiresAt: { gt: new Date() } },
        data: { phone, codeHash: null, codeExpiresAt: null },
      });
      return result.count === 1;
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') return false;
      throw error;
    }
  }

  private async applyCommand(userId: string, id: string, text: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const claim = await tx.whatsAppMessage.createMany({ data: [{ id, userId }], skipDuplicates: true });
      if (!claim.count) {
        const previous = await tx.whatsAppMessage.findUniqueOrThrow({ where: { id } });
        if (previous.userId !== userId) throw new ForbiddenException();
        return { reply: previous.reply };
      }
      const command = parseWhatsAppCommand(text);
      const now = new Date();
      const { timezone } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
      const date = utcDate(dateInTimezone(now, timezone));
      let reply = instructions;
      let scoreDate: Date | undefined;

      if (command.kind === 'morning') {
        const data = { energy: command.energy, topPriorities: [command.priority] };
        await tx.dailyLog.upsert({ where: { userId_date: { userId, date } }, create: { userId, date, ...data }, update: data });
        reply = 'Morning check-in saved.';
        scoreDate = date;
      } else if (command.kind === 'evening') {
        const updated = await tx.dailyLog.updateMany({
          where: { userId, date }, data: { wins: command.wins },
        });
        reply = updated.count ? 'Evening review saved.' : 'Send a MORNING check-in before your evening review.';
        if (updated.count) scoreDate = date;
      } else if (command.kind === 'activity') {
        const { category } = this.classifier.autoCategorize(command);
        await tx.activity.create({ data: {
          userId, title: command.title, category, valueScore: 3, durationMinutes: command.minutes,
          startedAt: new Date(now.getTime() - command.minutes * 60000), endedAt: now,
        } });
        reply = 'Activity saved as ' + category + '.';
        scoreDate = date;
      }

      await tx.whatsAppMessage.update({ where: { id }, data: { reply } });
      return { reply, scoreDate };
    });
    if (result.scoreDate) {
      await this.score.recalculateDailyScore(userId, result.scoreDate).catch(() => {
        this.logger.warn('Could not refresh the daily score after a WhatsApp command.');
      });
    }
    return result.reply;
  }

  private async send(phoneId: string, to: string, body: string) {
    if (!/^\d+$/.test(phoneId)) throw new ServiceUnavailableException('Invalid WhatsApp configuration.');
    const version = this.config.get<string>('WHATSAPP_GRAPH_VERSION') ?? 'v23.0';
    if (!/^v\d+\.\d+$/.test(version)) throw new ServiceUnavailableException('Invalid WhatsApp API version.');
    const result = await fetch('https://graph.facebook.com/' + version + '/' + phoneId + '/messages', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + this.config.get<string>('WHATSAPP_ACCESS_TOKEN'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body } }),
      signal: AbortSignal.timeout(8000),
    });
    if (!result.ok) throw new ServiceUnavailableException('WhatsApp could not deliver the reply.');
  }
}

import { createHmac } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ActivityAutoCategorizationService } from '../activities/service/activity-auto-categorization.service';
import { CeoScoreCalculator } from '../../shared/calculators/ceo-score/ceo-score.calculator';
import { extractWhatsAppMessages, parseWhatsAppCommand, verifyWhatsAppSignature, WhatsAppService } from './whatsapp.service';

describe('WhatsApp webhook handling', () => {
  const message = { id: 'wa-id', type: 'text', from: '15551234567', text: { body: 'ACTIVITY 30 Code a feature' } };
  const payload = {
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: {
      metadata: { phone_number_id: '12345' },
      messages: [message, { ...message, type: 'image' }],
    } }] }],
  };

  it('authenticates exact raw bytes and rejects invalid signatures', () => {
    const raw = Buffer.from(JSON.stringify(payload));
    const signature = 'sha256=' + createHmac('sha256', 'secret').update(raw).digest('hex');
    expect(verifyWhatsAppSignature(raw, signature, 'secret')).toBe(true);
    expect(verifyWhatsAppSignature(Buffer.concat([raw, Buffer.from(' ')]), signature, 'secret')).toBe(false);
    expect(verifyWhatsAppSignature(raw, 'sha256=fake', 'secret')).toBe(false);
  });

  it('parses text only for the configured number', () => {
    expect(extractWhatsAppMessages(payload, '12345')).toEqual([message]);
    expect(extractWhatsAppMessages(payload, '54321')).toEqual([]);
    expect(extractWhatsAppMessages(null, '12345')).toEqual([]);
  });

  it('supports all three logged commands and validates values', () => {
    expect(parseWhatsAppCommand('MORNING 10 Ship the demo')).toMatchObject({ kind: 'morning', energy: 10 });
    expect(parseWhatsAppCommand(message.text.body)).toMatchObject({ kind: 'activity', minutes: 30 });
    expect(parseWhatsAppCommand('EVENING I shipped the demo')).toMatchObject({ kind: 'evening', wins: 'I shipped the demo' });
    expect(parseWhatsAppCommand('ACTIVITY 0 Code a feature')).toEqual({ kind: 'help' });
  });

  it('does not let unsigned webhook events use the local simulator', async () => {
    const service = new WhatsAppService(
      {} as PrismaService, new ConfigService({}), new ActivityAutoCategorizationService(), {} as CeoScoreCalculator,
    );
    await expect(service.webhook(Buffer.from('{}'), '', {})).rejects.toBeInstanceOf(ForbiddenException);
  });
});

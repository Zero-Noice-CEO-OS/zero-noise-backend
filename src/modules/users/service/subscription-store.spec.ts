import type { PrismaService } from '../../../prisma/prisma.service';
import type { EmailNotificationService } from '../../notifications/service/email-notification.service';
import { SubscriptionService } from './subscription.service';

describe('SubscriptionService native store verification', () => {
  const prisma = {
    user: { findUnique: jest.fn() },
    subscription: { findUnique: jest.fn(), upsert: jest.fn() },
    invoice: { findUnique: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(),
  };
  const email = { sendSubscriptionSuccess: jest.fn(), sendSubscriptionUpgrade: jest.fn(), sendSubscriptionCancelled: jest.fn() };
  const service = new SubscriptionService(prisma as unknown as PrismaService, email as unknown as EmailNotificationService);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', email: 'founder@zeronoise.co', name: 'Founder' });
    prisma.$transaction.mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma));
  });

  it('rejects unknown or mismatched store product IDs', async () => {
    await expect(
      service.verifyStoreReceipt('u1', {
        platform: 'android',
        productId: 'com.unknown.sku',
        planName: 'Founder Pro',
        billingCycle: 'yearly',
        transactionId: 'tx-1',
        receiptData: 'tok-1',
      }),
    ).rejects.toThrow('Unknown or mismatched store product.');
  });

  it('returns existing entitlement idempotently when transactionId was already verified', async () => {
    const existingInvoice = { id: 'inv-1', razorpayId: 'android:tx-dup' };
    const existingSub = { userId: 'u1', plan: 'Founder Pro', status: 'active' };
    prisma.invoice.findUnique.mockResolvedValue(existingInvoice);
    prisma.subscription.findUnique.mockResolvedValue(existingSub);

    const result = await service.verifyStoreReceipt('u1', {
      platform: 'android',
      productId: 'com.zeronoise.ceoos.founder_pro.yearly',
      planName: 'Founder Pro',
      billingCycle: 'yearly',
      transactionId: 'tx-dup',
      receiptData: 'tok-dup',
    });

    expect(result).toEqual({ subscription: existingSub, invoice: existingInvoice, idempotent: true });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects unverified receipts when store credentials are missing', async () => {
    const prevTest = process.env.ALLOW_UNVERIFIED_STORE_RECEIPT_TEST;
    const prevApple = process.env.APPLE_IAP_SHARED_SECRET;
    delete process.env.ALLOW_UNVERIFIED_STORE_RECEIPT_TEST;
    delete process.env.APPLE_IAP_SHARED_SECRET;
    prisma.invoice.findUnique.mockResolvedValue(null);

    try {
      await expect(
        service.verifyStoreReceipt('u1', {
          platform: 'ios',
          productId: 'com.zeronoise.ceoos.starter.monthly',
          planName: 'Starter',
          billingCycle: 'monthly',
          transactionId: 'tx-ios-1',
          receiptData: 'base64-receipt',
        }),
      ).rejects.toThrow('Apple App Store receipt verification is not configured on this server.');
    } finally {
      if (prevTest !== undefined) process.env.ALLOW_UNVERIFIED_STORE_RECEIPT_TEST = prevTest;
      if (prevApple !== undefined) process.env.APPLE_IAP_SHARED_SECRET = prevApple;
    }
  });
});

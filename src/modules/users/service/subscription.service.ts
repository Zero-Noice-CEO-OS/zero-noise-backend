import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { EmailNotificationService } from '../../notifications/service/email-notification.service';
import { PurchaseSubscriptionDto, RestoreStorePurchasesDto, VerifyStoreReceiptDto } from '../dto/subscription.dto';
import * as crypto from 'crypto';
import { isTeamPlan } from '../billing/team-pricing';
import { GoalStatus } from '@prisma/client';
import { getDailyAiUsage } from '../../ai/service/ai-usage';

@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);

  // Pricing plans config
  private readonly PLANS = {
    'Free': {
      priceMonthly: 0,
      priceYearly: 0,
    },
    'Starter': {
      priceMonthly: 499,
      priceYearly: 0,
    },
    'Founder Pro': {
      priceMonthly: 0,
      priceYearly: 4899,
    },
    'Founder Elite': {
      price6Years: 18999,
    },
    'Lifetime Founder': {
      priceLifetime: 32999,
    },
  };

  constructor(
    private prisma: PrismaService,
    private emailService: EmailNotificationService,
  ) {}

  async getSubscriptionDetails(userId: string) {
    const sub = await this.prisma.subscription.findUnique({
      where: { userId },
    });

    const invoices = await this.prisma.invoice.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    const [aiUsage, activeGoals, deepWorkSessionsCount] = await Promise.all([
      getDailyAiUsage(this.prisma, userId),
      this.prisma.goal.count({ where: { userId, status: GoalStatus.Active } }),
      this.prisma.deepWorkSession.count({ where: { userId } }),
    ]);

    return {
      subscription: sub || {
        plan: 'Free Tier',
        billingCycle: 'none',
        status: 'expired',
        startedAt: null,
        expiresAt: null,
        nextRenewalAt: null,
        autoRenew: false,
      },
      invoices,
      usage: {
        aiRequests: aiUsage.count,
        aiRequestLimit: aiUsage.limit,
        activeGoals,
        deepWorkHours: deepWorkSessionsCount, // Simplified usage indicators
        reportsGenerated: 0,
      },
    };
  }

  private verifyRazorpaySignature(params: {
    razorpayPaymentId?: string;
    razorpayOrderId?: string;
    razorpaySubscriptionId?: string;
    razorpaySignature?: string;
  }) {
    if (!params.razorpayPaymentId || !params.razorpaySignature) {
      throw new BadRequestException('Payment confirmation parameters missing');
    }

    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) {
      throw new InternalServerErrorException('Payment gateway secret is not configured');
    }

    let payload = '';
    if (params.razorpaySubscriptionId) {
      payload = `${params.razorpayPaymentId}|${params.razorpaySubscriptionId}`;
    } else if (params.razorpayOrderId) {
      payload = `${params.razorpayOrderId}|${params.razorpayPaymentId}`;
    } else {
      throw new BadRequestException('Razorpay orderId or subscriptionId is required for signature verification');
    }

    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(payload)
      .digest('hex');

    const expectedBuf = Buffer.from(expectedSignature, 'utf8');
    const providedBuf = Buffer.from(params.razorpaySignature, 'utf8');
    if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
      throw new BadRequestException('Invalid payment signature');
    }
  }

  async purchaseSubscription(userId: string, dto: PurchaseSubscriptionDto) {
    if (isTeamPlan(dto.planName)) throw new BadRequestException('Use team billing for organization plans.');
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const isFreePlan = dto.planName === 'Free' || dto.planName === 'Free Tier';

    if (!isFreePlan) {
      if (dto.method === 'cod') {
        if (process.env.NODE_ENV === 'production') {
          throw new BadRequestException('Cash on Delivery bypass is disabled in production');
        }
      } else {
        this.verifyRazorpaySignature({
          razorpayPaymentId: dto.razorpayPaymentId,
          razorpayOrderId: dto.razorpayOrderId,
          razorpaySubscriptionId: dto.razorpaySubscriptionId,
          razorpaySignature: dto.razorpaySignature,
        });
        this.logger.log(`Verified payment signature: ${dto.razorpayPaymentId}`);
      }
    }

    // Determine pricing plan amount
    const planName = dto.planName;
    const cycle = dto.billingCycle;
    let price = 0;

    if (planName === 'Starter') price = 499;
    else if (planName === 'Founder Pro') price = 4899;
    else if (planName === 'Founder Elite') price = 18999;
    else if (planName === 'Lifetime Founder') price = 32999;

    const tax = Math.round(price * 0.18);
    const totalAmount = price + tax;

    let expiresAt: Date | null = new Date();
    if (planName === 'Lifetime Founder' || planName === 'Free' || planName === 'Free Tier') {
      expiresAt = null;
    } else if (planName === 'Founder Elite') {
      expiresAt.setFullYear(expiresAt.getFullYear() + 6);
    } else if (cycle === 'yearly' || planName === 'Founder Pro') {
      expiresAt.setFullYear(expiresAt.getFullYear() + 1);
    } else {
      expiresAt.setMonth(expiresAt.getMonth() + 1);
    }

    const invoiceNumber = `INV-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const result = await this.prisma.$transaction(async (tx) => {
      // Update Mobile Number
      await tx.user.update({
        where: { id: userId },
        data: { mobileNumber: dto.mobileNumber },
      });

      const subscription = await tx.subscription.upsert({
        where: { userId },
        update: {
          plan: planName,
          billingCycle: isFreePlan ? 'lifetime' : cycle,
          status: 'active',
          startedAt: new Date(),
          expiresAt: isFreePlan ? null : expiresAt,
          nextRenewalAt: (!isFreePlan && dto.autoRenew) ? expiresAt : null,
          autoRenew: isFreePlan ? false : dto.autoRenew,
          razorpaySubId: dto.razorpaySubscriptionId || null,
        },
        create: {
          userId,
          plan: planName,
          billingCycle: isFreePlan ? 'lifetime' : cycle,
          status: 'active',
          startedAt: new Date(),
          expiresAt: isFreePlan ? null : expiresAt,
          nextRenewalAt: (!isFreePlan && dto.autoRenew) ? expiresAt : null,
          autoRenew: isFreePlan ? false : dto.autoRenew,
          razorpaySubId: dto.razorpaySubscriptionId || null,
        },
      });

      let invoice: any = null;
      if (!isFreePlan) {
        invoice = await tx.invoice.create({
          data: {
            userId,
            invoiceNumber,
            planName,
            amountPaid: totalAmount * 100, // stored in paise
            taxAmount: tax * 100,
            status: 'paid',
            razorpayId: dto.razorpayPaymentId || 'cod_dummy_payment_id',
          },
        });
      }

      return { subscription, invoice };
    });

    if (!isFreePlan && result.invoice) {
      await this.emailService.sendSubscriptionSuccess(
        user.email,
        user.name,
        planName,
        cycle,
        `₹${totalAmount}`,
        `${process.env.FRONTEND_URL || 'http://localhost:3000'}/invoices/${result.invoice.id}`
      );
    }

    return result;
  }

  async calculateProratedDiff(userId: string, targetPlan: string, cycle: string) {
    if (isTeamPlan(targetPlan)) throw new BadRequestException('Use team billing for organization plans.');
    const sub = await this.prisma.subscription.findUnique({ where: { userId } });
    if (!sub || sub.status !== 'active') {
      return { diff: 0, msg: 'No active plan. Shifting straight to full charge.' };
    }

    let oldPrice = 0;
    if (sub.plan === 'Starter') oldPrice = 499;
    else if (sub.plan === 'Founder Pro') oldPrice = 4899;
    else if (sub.plan === 'Founder Elite') oldPrice = 18999;

    let targetPrice = 0;
    if (targetPlan === 'Founder Pro') targetPrice = 4899;
    else if (targetPlan === 'Founder Elite') targetPrice = 18999;
    else if (targetPlan === 'Lifetime Founder') targetPrice = 32999;

    const remainingDays = sub.expiresAt 
      ? Math.max(0, Math.ceil((sub.expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
      : 0;

    const totalDays = sub.plan === 'Founder Elite' ? 2190 : (sub.plan === 'Founder Pro' ? 365 : 30);
    const credit = Math.round((oldPrice / totalDays) * remainingDays);
    const diff = Math.max(0, targetPrice - credit);

    return {
      diff,
      creditApplied: credit,
      remainingDays,
    };
  }

  async upgradeSubscription(
    userId: string,
    targetPlan: string,
    cycle: string,
    paymentParams?: {
      razorpayPaymentId?: string;
      razorpayOrderId?: string;
      razorpaySubscriptionId?: string;
      razorpaySignature?: string;
    },
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const sub = await this.prisma.subscription.findUnique({ where: { userId } });
    if (!sub) throw new BadRequestException('No active subscription found to upgrade.');

    const proration = await this.calculateProratedDiff(userId, targetPlan, cycle);
    if (proration.diff > 0) {
      this.verifyRazorpaySignature(paymentParams || {});
    }
    const oldPlanName = sub.plan;

    const expiresAt = new Date();
    if (targetPlan === 'Lifetime Founder') {
      expiresAt.setTime(0); // Lifetime does not expire
    } else if (targetPlan === 'Founder Elite') {
      expiresAt.setFullYear(expiresAt.getFullYear() + 6);
    } else if (targetPlan === 'Founder Pro' || cycle === 'yearly') {
      expiresAt.setFullYear(expiresAt.getFullYear() + 1);
    } else {
      expiresAt.setMonth(expiresAt.getMonth() + 1);
    }

    const updatedSub = await this.prisma.subscription.update({
      where: { userId },
      data: {
        plan: targetPlan,
        billingCycle: cycle,
        status: 'active',
        startedAt: new Date(),
        expiresAt: targetPlan === 'Lifetime Founder' ? null : expiresAt,
        nextRenewalAt: sub.autoRenew && targetPlan !== 'Lifetime Founder' ? expiresAt : null,
      },
    });

    const tax = Math.round(proration.diff * 0.18);
    const invoiceNumber = `INV-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    await this.prisma.invoice.create({
      data: {
        userId,
        invoiceNumber,
        planName: targetPlan,
        amountPaid: (proration.diff + tax) * 100,
        taxAmount: tax * 100,
        status: 'paid',
        razorpayId: `upgrade_${Date.now()}`,
      },
    });

    await this.emailService.sendSubscriptionUpgrade(
      user.email,
      user.name,
      oldPlanName,
      targetPlan,
      `₹${proration.diff + tax}`
    );

    return updatedSub;
  }

  async cancelSubscription(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const sub = await this.prisma.subscription.findUnique({ where: { userId } });
    if (!sub) throw new BadRequestException('No active subscription found to cancel.');

    const updated = await this.prisma.subscription.update({
      where: { userId },
      data: {
        autoRenew: false,
        nextRenewalAt: null,
      },
    });

    const expiryLabel = sub.expiresAt ? sub.expiresAt.toLocaleDateString() : 'N/A';
    await this.emailService.sendSubscriptionCancelled(user.email, user.name, sub.plan, expiryLabel);

    return updated;
  }

  async toggleAutoRenew(userId: string, autoRenew: boolean) {
    const sub = await this.prisma.subscription.findUnique({ where: { userId } });
    if (!sub) throw new BadRequestException('No active subscription found.');

    const expiresAt = sub.expiresAt;

    return this.prisma.subscription.update({
      where: { userId },
      data: {
        autoRenew,
        nextRenewalAt: autoRenew ? expiresAt : null,
      },
    });
  }

  private static readonly STORE_PRODUCT_MAP: Record<string, { planName: string; billingCycle: string; price: number }> = {
    'com.zeronoise.ceoos.starter.monthly': { planName: 'Starter', billingCycle: 'monthly', price: 499 },
    'com.zeronoise.ceoos.founder_pro.yearly': { planName: 'Founder Pro', billingCycle: 'yearly', price: 4899 },
    'com.zeronoise.ceoos.founder_elite.6years': { planName: 'Founder Elite', billingCycle: '6-years', price: 18999 },
    'com.zeronoise.ceoos.lifetime_founder': { planName: 'Lifetime Founder', billingCycle: 'lifetime', price: 32999 },
  };

  private async validateStoreReceiptWithProvider(dto: {
    platform: 'ios' | 'android';
    productId: string;
    transactionId: string;
    receiptData: string;
    purchaseToken?: string;
    packageName?: string;
  }): Promise<{ valid: boolean; expiresAt: Date | null; autoRenew: boolean }> {
    if (process.env.NODE_ENV !== 'production' && process.env.ALLOW_UNVERIFIED_STORE_RECEIPT_TEST === 'true') {
      return { valid: true, expiresAt: null, autoRenew: dto.productId.includes('starter') || dto.productId.includes('founder_pro') };
    }

    if (dto.platform === 'ios') {
      const secret = process.env.APPLE_IAP_SHARED_SECRET;
      if (!secret) {
        throw new BadRequestException('Apple App Store receipt verification is not configured on this server.');
      }
      const verifyUrl = process.env.APPLE_IAP_USE_SANDBOX === 'true'
        ? 'https://sandbox.itunes.apple.com/verifyReceipt'
        : 'https://buy.itunes.apple.com/verifyReceipt';
      let response = await fetch(verifyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 'receipt-data': dto.receiptData, password: secret, 'exclude-old-transactions': true }),
      });
      let body = await response.json() as { status?: number; latest_receipt_info?: Array<{ product_id?: string; transaction_id?: string; expires_date_ms?: string }> };
      if (body.status === 21007 && verifyUrl !== 'https://sandbox.itunes.apple.com/verifyReceipt') {
        response = await fetch('https://sandbox.itunes.apple.com/verifyReceipt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 'receipt-data': dto.receiptData, password: secret, 'exclude-old-transactions': true }),
        });
        body = await response.json() as typeof body;
      }
      if (body.status !== 0) {
        throw new BadRequestException(`Apple receipt verification failed (status ${body.status ?? 'unknown'}).`);
      }
      const matched = (body.latest_receipt_info ?? []).find(
        (item) => item.product_id === dto.productId || item.transaction_id === dto.transactionId,
      );
      if (!matched) {
        throw new BadRequestException('Apple receipt does not match the requested product.');
      }
      const expiresMs = matched.expires_date_ms ? Number(matched.expires_date_ms) : 0;
      return {
        valid: true,
        expiresAt: expiresMs > 0 ? new Date(expiresMs) : null,
        autoRenew: expiresMs > Date.now(),
      };
    }

    const token = process.env.GOOGLE_PLAY_ACCESS_TOKEN;
    if (!token) {
      throw new BadRequestException('Google Play receipt verification is not configured on this server.');
    }
    const pkg = dto.packageName || process.env.ANDROID_PACKAGE_NAME || 'com.zeronoise.ceoos';
    const purchaseToken = dto.purchaseToken || dto.receiptData;
    const isSub = dto.productId.includes('starter') || dto.productId.includes('founder_pro');
    const url = isSub
      ? `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(pkg)}/purchases/subscriptions/${encodeURIComponent(dto.productId)}/tokens/${encodeURIComponent(purchaseToken)}`
      : `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(pkg)}/purchases/products/${encodeURIComponent(dto.productId)}/tokens/${encodeURIComponent(purchaseToken)}`;
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) {
      throw new BadRequestException('Google Play purchase verification failed.');
    }
    const data = await response.json() as { expiryTimeMillis?: string; autoRenewing?: boolean; purchaseState?: number };
    if (!isSub && data.purchaseState !== 0) {
      throw new BadRequestException('Google Play purchase is not in purchased state.');
    }
    const expiresMs = data.expiryTimeMillis ? Number(data.expiryTimeMillis) : 0;
    return {
      valid: true,
      expiresAt: expiresMs > 0 ? new Date(expiresMs) : null,
      autoRenew: Boolean(data.autoRenewing),
    };
  }

  async verifyStoreReceipt(userId: string, dto: VerifyStoreReceiptDto) {
    if (isTeamPlan(dto.planName)) throw new BadRequestException('Use team billing for organization plans.');
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const mapped = SubscriptionService.STORE_PRODUCT_MAP[dto.productId];
    if (!mapped || mapped.planName !== dto.planName) {
      throw new BadRequestException('Unknown or mismatched store product.');
    }

    const storeRef = `${dto.platform}:${dto.transactionId}`;
    const existingInvoice = await this.prisma.invoice.findUnique({ where: { razorpayId: storeRef } });
    if (existingInvoice) {
      const existingSub = await this.prisma.subscription.findUnique({ where: { userId } });
      return { subscription: existingSub, invoice: existingInvoice, idempotent: true };
    }

    const verified = await this.validateStoreReceiptWithProvider(dto);
    const expiresAt = verified.expiresAt ?? (() => {
      if (mapped.planName === 'Lifetime Founder') return null;
      const d = new Date();
      if (mapped.planName === 'Founder Elite') d.setFullYear(d.getFullYear() + 6);
      else if (mapped.billingCycle === 'yearly' || mapped.planName === 'Founder Pro') d.setFullYear(d.getFullYear() + 1);
      else d.setMonth(d.getMonth() + 1);
      return d;
    })();

    const tax = Math.round(mapped.price * 0.18);
    const totalAmount = mapped.price + tax;
    const invoiceNumber = `INV-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    return this.prisma.$transaction(async (tx) => {
      const subscription = await tx.subscription.upsert({
        where: { userId },
        update: {
          plan: mapped.planName,
          billingCycle: mapped.billingCycle,
          status: 'active',
          startedAt: new Date(),
          expiresAt,
          nextRenewalAt: verified.autoRenew && expiresAt ? expiresAt : null,
          autoRenew: verified.autoRenew,
          razorpaySubId: storeRef,
        },
        create: {
          userId,
          plan: mapped.planName,
          billingCycle: mapped.billingCycle,
          status: 'active',
          startedAt: new Date(),
          expiresAt,
          nextRenewalAt: verified.autoRenew && expiresAt ? expiresAt : null,
          autoRenew: verified.autoRenew,
          razorpaySubId: storeRef,
        },
      });
      const invoice = await tx.invoice.create({
        data: {
          userId,
          invoiceNumber,
          planName: mapped.planName,
          amountPaid: totalAmount * 100,
          taxAmount: tax * 100,
          status: 'paid',
          billingCycle: mapped.billingCycle,
          razorpayId: storeRef,
        },
      });
      return { subscription, invoice };
    });
  }

  async restoreStorePurchases(userId: string, dto: RestoreStorePurchasesDto) {
    if (!dto.purchases.length) {
      throw new BadRequestException('No store purchases were found to restore.');
    }
    const order = ['Starter', 'Founder Pro', 'Founder Elite', 'Lifetime Founder'];
    let restored: any = null;
    for (const item of dto.purchases) {
      const mapped = SubscriptionService.STORE_PRODUCT_MAP[item.productId];
      if (!mapped) continue;
      const result = await this.verifyStoreReceipt(userId, {
        platform: dto.platform,
        productId: item.productId,
        planName: mapped.planName,
        billingCycle: mapped.billingCycle,
        transactionId: item.transactionId,
        receiptData: item.receiptData,
        purchaseToken: item.purchaseToken,
      });
      if (!restored || order.indexOf(mapped.planName) >= order.indexOf(restored.subscription?.plan)) {
        restored = result;
      }
    }
    if (!restored) {
      throw new BadRequestException('No matching ZERO NOISE purchases could be restored.');
    }
    return restored;
  }
}

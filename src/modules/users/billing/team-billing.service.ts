import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TeamBillingOrder, TeamRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { lockTeam } from '../../v2/team-seats';
import { RazorpayOrders } from './razorpay-orders';
import { TeamSelection, organizationUnitPrice, teamQuote } from './team-pricing';

const QUOTE_MS = 15 * 60000;

async function owner(db: Prisma.TransactionClient, userId: string, teamId: string) {
  const member = await db.teamMember.findUnique({
    where: { teamId_userId: { teamId, userId } },
    select: { role: true, team: { select: { name: true } } },
  });
  if (member?.role !== TeamRole.Owner) throw new ForbiddenException('Only the team owner can manage billing.');
  return member.team.name;
}

const orderTotal = (order: TeamBillingOrder) => order.subtotal - order.credit + order.tax;
const invoiceSelect = {
  id: true, invoiceNumber: true, planName: true, amountPaid: true, taxAmount: true, status: true,
  createdAt: true, teamId: true, teamName: true, billingCycle: true, seatCount: true,
  creditAmount: true, periodStart: true, periodEnd: true,
} satisfies Prisma.InvoiceSelect;

@Injectable()
export class TeamBillingService {
  constructor(private readonly prisma: PrismaService, private readonly gateway: RazorpayOrders) {}

  async details(userId: string, teamId: string) {
    const name = await owner(this.prisma, userId, teamId);
    const [subscription, members] = await Promise.all([
      this.prisma.teamSubscription.findUnique({ where: { teamId } }),
      this.prisma.teamMember.count({ where: { teamId } }),
    ]);
    return { name, subscription, members, active: !!subscription && subscription.expiresAt > new Date() };
  }

  async quote(userId: string, teamId: string, selection: TeamSelection) {
    const { subscription, members } = await this.details(userId, teamId);
    return teamQuote(selection, members, subscription, new Date());
  }

  async setRenewalSeats(userId: string, teamId: string, seats: number) {
    return this.prisma.$transaction(async (tx) => {
      await lockTeam(tx, teamId);
      await owner(tx, userId, teamId);
      const current = await tx.teamSubscription.findUnique({ where: { teamId } });
      if (!current || current.expiresAt <= new Date()) throw new BadRequestException('Renew the team plan first.');
      if (seats > current.seats) throw new BadRequestException('Use checkout to add seats.');
      const members = await tx.teamMember.count({ where: { teamId } });
      organizationUnitPrice({ plan: current.plan as TeamSelection['plan'], billingCycle: current.billingCycle as TeamSelection['billingCycle'], seats });
      if (seats < members) throw new BadRequestException('Remove members before scheduling a reduction.');
      const pending = await tx.teamBillingOrder.count({
        where: { teamId, fulfilledAt: null, validUntil: { gt: new Date() } },
      });
      if (pending) throw new ConflictException('Wait for the current checkout to finish before changing renewal seats.');
      return tx.teamSubscription.update({ where: { teamId }, data: { renewalSeats: seats === current.seats ? null : seats } });
    });
  }

  async checkout(userId: string, teamId: string, selection: TeamSelection) {
    const now = new Date();
    const reserved = await this.prisma.$transaction(async (tx) => {
      await lockTeam(tx, teamId);
      const teamName = await owner(tx, userId, teamId);
      const pending = await tx.teamBillingOrder.findFirst({
        where: { teamId, fulfilledAt: null, validUntil: { gt: now } }, orderBy: { createdAt: 'desc' },
      });
      if (pending) {
        if (pending.userId !== userId || pending.plan !== selection.plan ||
            pending.billingCycle !== selection.billingCycle || pending.seats !== selection.seats) {
          throw new ConflictException('A checkout is already open for this team. Finish it or wait for its quote to expire.');
        }
        if (!pending.razorpayOrderId && orderTotal(pending) > 0) {
          throw new ConflictException('The checkout is being prepared. Try again shortly.');
        }
        return { order: pending, created: false };
      }
      const [current, members] = await Promise.all([
        tx.teamSubscription.findUnique({ where: { teamId } }),
        tx.teamMember.count({ where: { teamId } }),
      ]);
      const quote = teamQuote(selection, members, current, now);
      if (quote.amount > 0 && quote.amount < 100) {
        throw new BadRequestException('The remaining term is too short for a Razorpay checkout. Use a new term after expiry.');
      }
      const { amount: _amount, ...details } = quote;
      const validUntil = new Date(Math.min(now.getTime() + QUOTE_MS, quote.periodEnd.getTime()));
      const order = await tx.teamBillingOrder.create({
        data: {
          ...selection, ...details, teamId, teamName, userId,
          subscriptionVersion: current?.version ?? null, validUntil,
        },
      });
      return { order, created: true };
    });
    const { order } = reserved;
    const amount = orderTotal(order);
    const payment = {
      id: order.id, amount, subtotal: order.subtotal, credit: order.credit, tax: order.tax,
      periodStart: order.periodStart, periodEnd: order.periodEnd, validUntil: order.validUntil,
    };
    if (!amount) return { kind: 'credit' as const, ...payment };

    try {
      const key = this.gateway.key;
      const razorpayOrderId = order.razorpayOrderId ?? await this.gateway.create(amount, order.id);
      if (reserved.created) {
        await this.prisma.teamBillingOrder.update({ where: { id: order.id }, data: { razorpayOrderId } });
      }
      return { kind: 'razorpay' as const, key, razorpayOrderId, ...payment };
    } catch (error) {
      if (reserved.created) await this.prisma.teamBillingOrder.deleteMany({ where: { id: order.id, razorpayOrderId: null } });
      throw error;
    }
  }

  async confirm(userId: string, teamId: string, id: string, paymentId?: string, signature?: string) {
    await owner(this.prisma, userId, teamId);
    const order = await this.prisma.teamBillingOrder.findFirst({ where: { id, teamId, userId } });
    if (!order) throw new NotFoundException('Checkout not found.');
    if (!orderTotal(order)) return this.fulfill(userId, teamId, id, null);
    if (!order.razorpayOrderId || !paymentId || !signature) throw new BadRequestException('Captured payment is required.');
    if (order.fulfilledAt && order.paymentId !== paymentId) throw new ConflictException('This checkout is already complete.');
    if (!order.fulfilledAt) await this.gateway.verify(order.razorpayOrderId, paymentId, signature, orderTotal(order));
    return this.fulfill(userId, teamId, id, paymentId);
  }

  async invoice(userId: string, invoiceId: string) {
    const invoice = await this.prisma.invoice.findFirst({ where: { id: invoiceId, userId }, select: invoiceSelect });
    if (!invoice) throw new NotFoundException('Invoice not found.');
    return invoice;
  }

  private async fulfill(userId: string, teamId: string, id: string, paymentId: string | null) {
    return this.prisma.$transaction(async (tx) => {
      await lockTeam(tx, teamId);
      await owner(tx, userId, teamId);
      const order = await tx.teamBillingOrder.findFirst({ where: { id, userId, teamId } });
      if (!order) throw new NotFoundException('Checkout not found.');
      const invoiceNumber = 'TEAM-' + order.id.toUpperCase();
      if (order.fulfilledAt) {
        if (order.paymentId !== paymentId) throw new ConflictException('This checkout is already complete.');
        const invoice = await tx.invoice.findUniqueOrThrow({ where: { invoiceNumber }, select: invoiceSelect });
        return { invoice, active: invoice.status === 'paid' };
      }
      const now = new Date();
      const [current, members] = await Promise.all([
        tx.teamSubscription.findUnique({ where: { teamId } }),
        tx.teamMember.count({ where: { teamId } }),
      ]);
      const amount = orderTotal(order);
      if (amount > 0 && !paymentId) throw new BadRequestException('Captured payment is required.');
      const eligible = (current?.version ?? null) === order.subscriptionVersion &&
        members <= order.seats && order.periodEnd > now;
      if (!eligible && !paymentId) throw new ConflictException('The team changed. Calculate a fresh quote.');
      if (eligible) {
        const term = {
          plan: order.plan, billingCycle: order.billingCycle, seats: order.seats, unitAmount: order.unitAmount,
          renewalSeats: null, startedAt: order.periodStart, expiresAt: order.periodEnd,
        };
        await tx.teamSubscription.upsert({
          where: { teamId }, create: { teamId, ...term }, update: { ...term, version: { increment: 1 } },
        });
      }
      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber, userId, teamId, teamName: order.teamName, planName: order.plan, amountPaid: amount,
          taxAmount: order.tax, creditAmount: order.credit, razorpayId: paymentId, status: eligible ? 'paid' : 'needs_review',
          billingCycle: order.billingCycle, seatCount: order.seats, periodStart: order.periodStart, periodEnd: order.periodEnd,
        },
        select: invoiceSelect,
      });
      await tx.teamBillingOrder.update({ where: { id }, data: { fulfilledAt: now, paymentId } });
      return { invoice, active: eligible };
    });
  }
}

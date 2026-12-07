import { Body, Controller, Get, Param, Patch, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { Public } from '../../auth/decorators/public.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { id, input } from '../../v2/v2-validation';
import { TeamBillingService } from './team-billing.service';
import { TEAM_PLANS } from './team-pricing';

const selection = z.object({
  plan: z.enum(['Team', 'Enterprise']),
  billingCycle: z.enum(['monthly', 'yearly']),
  seats: z.number().int().min(2).max(500),
});

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const escapeHtml = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');

@ApiTags('Organization subscriptions')
@ApiBearerAuth()
@Controller('subscriptions')
export class TeamBillingController {
  constructor(private readonly billing: TeamBillingService) {}

  @Public()
  @Get('organization-plans')
  getPlans() {
    return TEAM_PLANS;
  }

  @Get('teams/:teamId')
  details(@CurrentUser('id') userId: string, @Param('teamId') teamId: string) {
    return this.billing.details(userId, input(id, teamId));
  }

  @Post('teams/:teamId/quote')
  quote(@CurrentUser('id') userId: string, @Param('teamId') teamId: string, @Body() body: unknown) {
    return this.billing.quote(userId, input(id, teamId), input(selection, body));
  }

  @Post('teams/:teamId/checkout')
  checkout(@CurrentUser('id') userId: string, @Param('teamId') teamId: string, @Body() body: unknown) {
    return this.billing.checkout(userId, input(id, teamId), input(selection, body));
  }

  @Post('teams/:teamId/confirm')
  confirm(@CurrentUser('id') userId: string, @Param('teamId') teamId: string, @Body() body: unknown) {
    const data = input(z.object({
      checkoutId: id, paymentId: z.string().max(100).optional(), signature: z.string().length(64).optional(),
    }), body);
    return this.billing.confirm(userId, input(id, teamId), data.checkoutId, data.paymentId, data.signature);
  }

  @Patch('teams/:teamId/renewal-seats')
  renewalSeats(@CurrentUser('id') userId: string, @Param('teamId') teamId: string, @Body() body: unknown) {
    const { seats } = input(z.object({ seats: z.number().int().min(2).max(500) }), body);
    return this.billing.setRenewalSeats(userId, input(id, teamId), seats);
  }

  @Get('invoice/:id')
  async invoice(@CurrentUser('id') userId: string, @Param('id') invoiceId: string, @Res() response: Response) {
    const invoice = await this.billing.invoice(userId, input(id, invoiceId));
    const title = escapeHtml(invoice.invoiceNumber);
    const details = [
      ['Issued', invoice.createdAt.toISOString().slice(0, 10)],
      ['Plan', invoice.planName],
      ['Team', invoice.teamName],
      ['Seats', invoice.seatCount?.toString()],
      ['Billing cycle', invoice.billingCycle],
      ['Period', invoice.periodStart && invoice.periodEnd
        ? invoice.periodStart.toISOString().slice(0, 10) + ' to ' + invoice.periodEnd.toISOString().slice(0, 10) : null],
      ['Subtotal before credit', money.format((invoice.amountPaid - invoice.taxAmount + (invoice.creditAmount ?? 0)) / 100)],
      ['Credit', invoice.creditAmount == null ? null : money.format(invoice.creditAmount / 100)],
      ['Tax', money.format(invoice.taxAmount / 100)],
      ['Total paid', money.format(invoice.amountPaid / 100)],
      ['Status', invoice.status === 'needs_review' ? 'Payment received, activation pending review' : invoice.status],
    ];
    const rows = details.filter(([, value]) => value != null)
      .map(([label, value]) => '<tr><th>' + label + '</th><td>' + escapeHtml(value ?? '') + '</td></tr>').join('');
    const html = '<!doctype html><html lang="en"><meta charset="utf-8"><title>' + title +
      '</title><style>body{font:16px system-ui;margin:3rem auto;padding:1rem;max-width:600px}table{width:100%;border-collapse:collapse}th,td{padding:12px 8px;border-bottom:1px solid #ddd;text-align:left}</style>' +
      '<h1>Zero Noise CEO OS invoice</h1><p>' + title + '</p><table>' + rows + '</table></html>';
    response.setHeader('Cache-Control', 'private, no-store');
    response.attachment(invoice.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '') + '.html').type('html').send(html);
  }
}

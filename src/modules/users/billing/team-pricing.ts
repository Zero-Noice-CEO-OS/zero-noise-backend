import { BadRequestException } from '@nestjs/common';

export const TEAM_PLANS = {
  Team: { minSeats: 2, maxSeats: 100, monthly: 79900, yearly: 799000 },
  Enterprise: { minSeats: 2, maxSeats: 500, monthly: 149900, yearly: 1499000 },
} as const;

export type TeamPlan = keyof typeof TEAM_PLANS;
export type TeamCycle = 'monthly' | 'yearly';

export interface TeamSelection {
  plan: TeamPlan;
  billingCycle: TeamCycle;
  seats: number;
}

interface PaidTerm {
  plan: string;
  billingCycle: string;
  seats: number;
  unitAmount: number;
  startedAt: Date;
  expiresAt: Date;
}

export function isTeamPlan(plan: string): plan is TeamPlan {
  return Object.hasOwn(TEAM_PLANS, plan);
}

export function organizationUnitPrice(selection: TeamSelection): number {
  const { plan, billingCycle, seats } = selection;
  if (!isTeamPlan(plan) || (billingCycle !== 'monthly' && billingCycle !== 'yearly')) {
    throw new BadRequestException('Choose a valid organization plan and billing cycle.');
  }
  const tier = TEAM_PLANS[plan];
  if (!Number.isInteger(seats) || seats < tier.minSeats || seats > tier.maxSeats) {
    throw new BadRequestException('Choose between ' + tier.minSeats + ' and ' + tier.maxSeats + ' seats.');
  }
  return tier[billingCycle];
}

function addMonths(date: Date, count: number) {
  const end = new Date(date);
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + count);
  const maxDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(date.getUTCDate(), maxDay));
  return end;
}

export function teamQuote(selection: TeamSelection, members: number, current: PaidTerm | null, now: Date) {
  let unitAmount = organizationUnitPrice(selection);
  if (selection.seats < members) throw new BadRequestException('Include a seat for every current team member.');
  const active = current && current.expiresAt > now;
  if (active && (selection.seats < current.seats ||
      (current.plan === 'Enterprise' && selection.plan === 'Team') ||
      (current.billingCycle === 'yearly' && selection.billingCycle === 'monthly'))) {
    throw new BadRequestException('Reduce seats for renewal or choose a different plan after this term ends.');
  }

  let periodStart = now;
  let periodEnd = addMonths(now, selection.billingCycle === 'yearly' ? 12 : 1);
  let subtotal = unitAmount * selection.seats;
  let credit = 0;

  if (active) {
    const term = current.expiresAt.getTime() - current.startedAt.getTime();
    const remaining = Math.max(0, Math.min(1, (current.expiresAt.getTime() - now.getTime()) / Math.max(1, term)));
    if (current.billingCycle === selection.billingCycle) {
      if (current.plan === selection.plan) {
        if (current.seats === selection.seats) throw new BadRequestException('This team already has this plan and seat count.');
        unitAmount = current.unitAmount;
      }
      periodStart = current.startedAt;
      periodEnd = current.expiresAt;
      subtotal = Math.round(unitAmount * selection.seats * remaining);
      credit = Math.min(subtotal, Math.round(current.unitAmount * current.seats * remaining));
    } else {
      credit = Math.min(subtotal, Math.round(current.unitAmount * current.seats * remaining));
    }
  }
  const tax = Math.round((subtotal - credit) * 18 / 100);
  return { unitAmount, subtotal, credit, tax, amount: subtotal - credit + tax, periodStart, periodEnd };
}

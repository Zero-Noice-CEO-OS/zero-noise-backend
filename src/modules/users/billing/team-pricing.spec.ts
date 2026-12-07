import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { checkAvailableSeat } from '../../v2/team-seats';
import { organizationUnitPrice, teamQuote } from './team-pricing';

describe('Organization pricing and seats', () => {
  const start = new Date('2026-04-01T00:00:00Z');
  const end = new Date('2026-05-01T00:00:00Z');
  const midpoint = new Date('2026-04-16T00:00:00Z');
  const activeTeam = {
    plan: 'Team', billingCycle: 'monthly', seats: 4, unitAmount: 79900, startedAt: start, expiresAt: end,
  };

  it('charges per seat in paise and computes tax on the subtotal', () => {
    const selection = { plan: 'Team', billingCycle: 'monthly', seats: 4 } as const;
    expect(organizationUnitPrice(selection)).toBe(79900);
    expect(teamQuote(selection, 2, null, start)).toMatchObject({
      subtotal: 319600, credit: 0, tax: 57528, amount: 377128, periodEnd: end,
    });
    expect(() => organizationUnitPrice({ ...selection, seats: 1 })).toThrow(BadRequestException);
    expect(() => teamQuote(selection, 5, null, start)).toThrow(BadRequestException);
  });

  it('charges only the unused-time difference when adding seats', () => {
    expect(teamQuote({ plan: 'Team', billingCycle: 'monthly', seats: 6 }, 4, activeTeam, midpoint)).toMatchObject({
      subtotal: 239700, credit: 159800, tax: 14382, amount: 94282, periodStart: start, periodEnd: end,
    });
  });

  it('prorates a same-cycle Enterprise upgrade without resetting the end date', () => {
    expect(teamQuote({ plan: 'Enterprise', billingCycle: 'monthly', seats: 4 }, 4, activeTeam, midpoint)).toMatchObject({
      subtotal: 299800, credit: 159800, tax: 25200, amount: 165200, periodEnd: end,
    });
  });

  it('subtracts the remaining old term when switching to annual billing and skips expired credit', () => {
    const selection = { plan: 'Enterprise', billingCycle: 'yearly', seats: 4 } as const;
    expect(teamQuote(selection, 4, activeTeam, midpoint)).toMatchObject({
      subtotal: 5996000, credit: 159800, periodStart: midpoint, periodEnd: new Date('2027-04-16T00:00:00Z'),
    });
    expect(teamQuote(selection, 4, activeTeam, end).credit).toBe(0);
  });

  it('blocks excess joins, including scheduled renewal capacity and expired plans', () => {
    expect(() => checkAvailableSeat({ ...activeTeam, renewalSeats: 3 }, 3, midpoint)).toThrow(ForbiddenException);
    expect(() => checkAvailableSeat({ ...activeTeam, renewalSeats: null }, 3, midpoint)).not.toThrow();
    expect(() => checkAvailableSeat({ ...activeTeam, renewalSeats: null }, 1, end)).toThrow(ForbiddenException);
  });
});

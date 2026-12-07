import { ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CapabilityScoreCalculator } from '../../../shared/calculators/capability/capability-score.calculator';
import { capabilityGrowth, EnterpriseAnalyticsService, requireEnterprise } from './enterprise-analytics.service';

describe('Enterprise analytics entitlement', () => {
  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  const future = new Date(now.getTime() + 86400000);
  const past = new Date(now.getTime() - 86400000);

  it('requires both current membership and an unexpired Enterprise plan', () => {
    expect(() => requireEnterprise(true, { plan: 'Enterprise', expiresAt: future }, now)).not.toThrow();
    expect(() => requireEnterprise(false, { plan: 'Enterprise', expiresAt: future }, now)).toThrow(ForbiddenException);
    expect(() => requireEnterprise(true, { plan: 'Team', expiresAt: future }, now)).toThrow(ForbiddenException);
    expect(() => requireEnterprise(true, { plan: 'Enterprise', expiresAt: past }, now)).toThrow(ForbiddenException);
  });

  it('blocks report and CSV requests before loading metrics for a lower tier', async () => {
    const prisma = {
      teamMember: {
        findUnique: jest.fn().mockResolvedValue({ team: { subscription: { plan: 'Team', expiresAt: future } } }),
        findMany: jest.fn(),
      },
    };
    const service = new EnterpriseAnalyticsService(prisma as unknown as PrismaService, new CapabilityScoreCalculator());
    await expect(service.get('member', 'team', date, date)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.csv('member', 'team', date, date)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.teamMember.findMany).not.toHaveBeenCalled();
  });

  it('returns aggregate report and CSV for an eligible Enterprise member', async () => {
    const empty = { findMany: jest.fn().mockResolvedValue([]) };
    const prisma = {
      teamMember: {
        findUnique: jest.fn().mockResolvedValue({ team: { subscription: { plan: 'Enterprise', expiresAt: future } } }),
        findMany: jest.fn().mockResolvedValue([{ userId: 'member', joinedAt: past }]),
      },
      dailyLog: empty, deepWorkSession: empty, activity: empty, skillEntry: empty, teamGoal: empty,
    };
    const service = new EnterpriseAnalyticsService(prisma as unknown as PrismaService, new CapabilityScoreCalculator());
    await expect(service.get('member', 'team', date, date)).resolves.toMatchObject({
      members: 1, summary: { ceoScore: null, deepWorkHours: 0 }, days: [{ date }],
    });
    await expect(service.csv('member', 'team', date, date)).resolves.toContain('Shared Goal Completion (%)');
  });

  it('calculates capability growth only for members with scores in both windows', () => {
    expect(capabilityGrowth([
      { userId: 'one', date: '2026-11-30', score: 4 },
      { userId: 'one', date: '2026-12-07', score: 7 },
      { userId: 'two', date: '2026-12-07', score: 10 },
    ], new Date('2026-12-07T00:00:00Z'))).toBe(3);
  });
});

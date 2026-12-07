import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { TeamRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { requireTeamAccess, TeamsService } from './teams.service';

describe('Team permissions', () => {
  it('permits member access and requires an owner to invite', () => {
    expect(() => requireTeamAccess(TeamRole.Member)).not.toThrow();
    expect(() => requireTeamAccess(TeamRole.Owner, true)).not.toThrow();
    expect(() => requireTeamAccess(TeamRole.Member, true)).toThrow(ForbiddenException);
    expect(() => requireTeamAccess(undefined)).toThrow(ForbiddenException);
  });

  it('blocks an outsider before loading the team overview', async () => {
    const prisma = { teamMember: { findUnique: jest.fn().mockResolvedValue(null) }, team: { findUniqueOrThrow: jest.fn() } };
    const service = new TeamsService(prisma as unknown as PrismaService);
    await expect(service.overview('outsider', 'team')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.team.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it('blocks a member from sharing another user’s goal', async () => {
    const tx = {
      teamMember: { findUnique: jest.fn().mockResolvedValue({ role: TeamRole.Member }) },
      goal: { findFirst: jest.fn().mockResolvedValue(null) },
      teamGoal: { upsert: jest.fn() },
    };
    const prisma = { $transaction: (callback: (db: typeof tx) => unknown) => callback(tx) };
    const service = new TeamsService(prisma as unknown as PrismaService);
    await expect(service.shareGoal('member', 'team', 'foreign-goal')).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.goal.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'foreign-goal', userId: 'member' } }));
    expect(tx.teamGoal.upsert).not.toHaveBeenCalled();
  });
});

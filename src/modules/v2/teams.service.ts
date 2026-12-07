import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TeamRole } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';

export function requireTeamAccess(role: TeamRole | undefined, ownerOnly = false) {
  if (!role || (ownerOnly && role !== TeamRole.Owner)) {
    throw new ForbiddenException('You do not have access to this team action.');
  }
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class TeamsService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string) {
    return this.prisma.teamMember.findMany({
      where: { userId },
      select: { role: true, team: { select: { id: true, name: true } } },
      orderBy: { joinedAt: 'asc' },
    });
  }

  create(userId: string, name: string) {
    return this.prisma.team.create({
      data: { name, members: { create: { userId, role: TeamRole.Owner } } },
      select: { id: true, name: true },
    });
  }

  async overview(userId: string, teamId: string) {
    await this.member(this.prisma, userId, teamId);
    const team = await this.prisma.team.findUniqueOrThrow({
      where: { id: teamId },
      select: {
        id: true, name: true,
        members: { select: { role: true, user: { select: { name: true } } } },
        goals: {
          orderBy: { sharedAt: 'desc' },
          select: { goal: { select: {
            id: true, title: true, metric: true, progress: true, status: true, deadline: true,
            _count: { select: { activities: true, deepWorkSessions: { where: { status: 'COMPLETED' } } } },
          } } },
        },
      },
    });
    return {
      id: team.id, name: team.name, members: team.members,
      goals: team.goals.map(({ goal }) => goal),
    };
  }

  async invite(userId: string, teamId: string, email: string) {
    await this.member(this.prisma, userId, teamId, true);
    const token = randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + 7 * 86400000);
    await this.prisma.teamInvite.create({
      data: { teamId, email: email.toLowerCase(), tokenHash: hash(token), expiresAt },
    });
    return { token, expiresAt };
  }

  async join(userId: string, token: string) {
    return this.prisma.$transaction(async (tx) => {
      const [invite, user] = await Promise.all([
        tx.teamInvite.findUnique({ where: { tokenHash: hash(token) } }),
        tx.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } }),
      ]);
      if (!invite || invite.email !== user.email.toLowerCase()) {
        throw new NotFoundException('No invite for this account.');
      }
      const key = { teamId: invite.teamId, userId };
      const existing = await tx.teamMember.findUnique({ where: { teamId_userId: key } });
      if (existing) return { teamId: invite.teamId };
      const now = new Date();
      const claimed = await tx.teamInvite.updateMany({
        where: { tokenHash: invite.tokenHash, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (!claimed.count) throw new NotFoundException('This invite has expired or been used.');
      // An existing owner can also receive an invitation without changing their role.
      await tx.teamMember.upsert({ where: { teamId_userId: key }, create: key, update: {} });
      return { teamId: invite.teamId };
    });
  }

  async shareGoal(userId: string, teamId: string, goalId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.member(tx, userId, teamId);
      const goal = await tx.goal.findFirst({ where: { id: goalId, userId }, select: { id: true } });
      if (!goal) throw new NotFoundException('Goal not found.');
      const key = { teamId, goalId };
      return tx.teamGoal.upsert({ where: { teamId_goalId: key }, create: key, update: {} });
    });
  }

  private async member(tx: Prisma.TransactionClient, userId: string, teamId: string, ownerOnly = false) {
    const member = await tx.teamMember.findUnique({
      where: { teamId_userId: { teamId, userId } },
      select: { role: true },
    });
    requireTeamAccess(member?.role, ownerOnly);
  }
}

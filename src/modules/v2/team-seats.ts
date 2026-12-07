import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export async function lockTeam(tx: Prisma.TransactionClient, teamId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Team" WHERE id = ${teamId}::uuid FOR UPDATE`;
  if (!rows.length) throw new NotFoundException('Team not found.');
}

export function checkAvailableSeat(
  subscription: { seats: number; renewalSeats: number | null; expiresAt: Date } | null,
  memberCount: number,
  now: Date,
) {
  if (!subscription) return;
  if (subscription.expiresAt <= now) throw new ForbiddenException('The team owner must renew the plan before adding members.');
  const limit = subscription.renewalSeats ?? subscription.seats;
  if (memberCount >= limit) throw new ForbiddenException('The team has no available seats. Ask its owner to add seats.');
}

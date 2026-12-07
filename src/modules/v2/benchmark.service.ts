import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const MINIMUM_PEERS = 5;

export function anonymousPercentile(value: number | undefined, peers: number[]) {
  if (value === undefined || peers.length < MINIMUM_PEERS) return null;
  const rank = peers.reduce((score, peer) => score + (peer < value ? 1 : peer === value ? 0.5 : 0), 0);
  return Math.round((rank / peers.length) * 20) * 5;
}

@Injectable()
export class BenchmarkService {
  constructor(private readonly prisma: PrismaService) {}

  async setParticipation(userId: string, enabled: boolean) {
    if (enabled) {
      await this.prisma.benchmarkOptIn.upsert({ where: { userId }, create: { userId }, update: {} });
    } else {
      await this.prisma.benchmarkOptIn.deleteMany({ where: { userId } });
    }
    return { enabled };
  }

  async get(userId: string) {
    const optIn = await this.prisma.benchmarkOptIn.findUnique({ where: { userId } });
    if (!optIn) return { enabled: false, ceoScore: null, deepWork: null, capability: null };
    const today = new Date();
    const cutoff = new Date(today.toISOString().slice(0, 10) + 'T00:00:00Z');
    cutoff.setUTCDate(cutoff.getUTCDate() - 29);
    const user = { benchmarkOptIn: { isNot: null } };
    const [ceo, deepWork, capability] = await Promise.all([
      this.prisma.dailyLog.groupBy({
        by: ['userId'], where: { user, date: { gte: cutoff, lte: today }, ceoScore: { not: null } }, _avg: { ceoScore: true },
      }),
      this.prisma.deepWorkSession.groupBy({
        by: ['userId'], where: { user, status: 'COMPLETED', startTime: { gte: cutoff, lte: today } }, _sum: { durationMinutes: true },
      }),
      this.prisma.skill.groupBy({
        by: ['userId'], where: { user, archived: false }, _avg: { currentScore: true },
      }),
    ]);
    function compare<T extends { userId: string }>(rows: T[], score: (row: T) => number | null) {
      const own = rows.find((row) => row.userId === userId);
      const peers = rows.flatMap((row) => {
        const value = score(row);
        return row.userId !== userId && value !== null ? [value] : [];
      });
      return anonymousPercentile(own ? score(own) ?? undefined : undefined, peers);
    }
    return {
      enabled: true,
      ceoScore: compare(ceo, (row) => row._avg.ceoScore),
      deepWork: compare(deepWork, (row) => row._sum.durationMinutes),
      capability: compare(capability, (row) => row._avg.currentScore),
    };
  }
}

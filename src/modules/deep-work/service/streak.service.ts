import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class StreakService {
  constructor(private prisma: PrismaService) {}

  async calculateCurrentStreak(userId: string): Promise<number> {
    const today = new Date();
    const checkDate = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
    );

    const hasValidSession = async (date: Date): Promise<boolean> => {
      const nextDay = new Date(date);
      nextDay.setDate(nextDay.getDate() + 1);

      const count = await this.prisma.deepWorkSession.count({
        where: {
          userId,
          startTime: {
            gte: date,
            lt: nextDay,
          },
          status: 'COMPLETED',
          durationMinutes: {
            gte: 25,
          },
        },
      });
      return count > 0;
    };

    const hasToday = await hasValidSession(checkDate);

    let currentStreak = 0;
    const pivotDate = new Date(checkDate);

    if (!hasToday) {
      pivotDate.setDate(pivotDate.getDate() - 1);
      const hasYesterday = await hasValidSession(pivotDate);
      if (!hasYesterday) {
        return 0;
      }
    }

    while (true) {
      const isValid = await hasValidSession(pivotDate);
      if (isValid) {
        currentStreak++;
        pivotDate.setDate(pivotDate.getDate() - 1);
      } else {
        break;
      }
    }

    return currentStreak;
  }
}

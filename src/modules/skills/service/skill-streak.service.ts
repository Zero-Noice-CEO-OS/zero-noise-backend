import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class SkillStreakService {
  constructor(private prisma: PrismaService) {}

  async calculateCurrentStreak(userId: string): Promise<number> {
    const today = new Date();
    const checkDate = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
    );

    const hasValidEntry = async (date: Date): Promise<boolean> => {
      const nextDay = new Date(date);
      nextDay.setDate(nextDay.getDate() + 1);

      const count = await this.prisma.skillEntry.count({
        where: {
          userId,
          date: {
            gte: date,
            lt: nextDay,
          },
        },
      });
      return count > 0;
    };

    const hasToday = await hasValidEntry(checkDate);

    let currentStreak = 0;
    const pivotDate = new Date(checkDate);

    if (!hasToday) {
      pivotDate.setDate(pivotDate.getDate() - 1);
      const hasYesterday = await hasValidEntry(pivotDate);
      if (!hasYesterday) {
        return 0;
      }
    }

    while (true) {
      const isValid = await hasValidEntry(pivotDate);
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

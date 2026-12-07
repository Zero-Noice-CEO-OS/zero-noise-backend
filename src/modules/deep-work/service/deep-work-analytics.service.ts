import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { StreakService } from './streak.service';

@Injectable()
export class DeepWorkAnalyticsService {
  constructor(
    private prisma: PrismaService,
    private streakService: StreakService,
  ) {}

  async getAnalytics(userId: string) {
    const now = new Date();
    const [user, allCompleted, currentStreak] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } }),
      this.prisma.deepWorkSession.findMany({ where: { userId, status: 'COMPLETED' } }),
      this.streakService.calculateCurrentStreak(userId),
    ]);
    let dayFormat: Intl.DateTimeFormat;
    try {
      dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: user?.timezone || 'UTC', dateStyle: 'short' });
    } catch {
      dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', dateStyle: 'short' });
    }
    const today = dayFormat.format(now);

    const startOf7DaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const startOf30DaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const todaySessions = allCompleted.filter((session) => dayFormat.format(session.endTime ?? session.startTime) === today);
    const todayFocusMinutes = todaySessions.reduce((sum, session) => sum + session.durationMinutes, 0);

    const totalSessionsCount = allCompleted.length;
    const averageSessionDuration =
      totalSessionsCount > 0
        ? Math.round(
            (allCompleted.reduce((sum, s) => sum + s.durationMinutes, 0) /
              totalSessionsCount) *
              100,
          ) / 100
        : 0;

    const longestSession =
      totalSessionsCount > 0
        ? Math.max(...allCompleted.map((s) => s.durationMinutes))
        : 0;

    const interruptionAverage =
      totalSessionsCount > 0
        ? Math.round(
            (allCompleted.reduce((sum, s) => sum + s.interruptions, 0) /
              totalSessionsCount) *
              100,
          ) / 100
        : 0;

    const deepWorkScoreAverage =
      totalSessionsCount > 0
        ? Math.round(
            (allCompleted.reduce((sum, s) => sum + (s.deepWorkScore ?? 0), 0) /
              totalSessionsCount) *
              100,
          ) / 100
        : 0;

    const weeklySessions = allCompleted.filter((session) => session.startTime >= startOf7DaysAgo);
    const weeklyFocusTime = weeklySessions.reduce(
      (sum, s) => sum + s.durationMinutes,
      0,
    );

    const monthlySessions = allCompleted.filter((session) => session.startTime >= startOf30DaysAgo);
    const monthlyFocusTime = monthlySessions.reduce(
      (sum, s) => sum + s.durationMinutes,
      0,
    );

    const weeklyHistory: any[] = [];
    const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    
    // Find current Sunday
    const getSunday = (d: Date) => {
      const date = new Date(d);
      const day = date.getDay();
      const diff = date.getDate() - day;
      const sun = new Date(date.setDate(diff));
      sun.setHours(0, 0, 0, 0);
      return sun;
    };
    
    const currentSunday = getSunday(new Date());
    const serverToday = new Date(now);
    serverToday.setHours(0, 0, 0, 0);
    
    for (let j = 0; j < 7; j++) {
      const dayDate = new Date(currentSunday);
      dayDate.setDate(currentSunday.getDate() + j);
      dayDate.setHours(0, 0, 0, 0);
      
      const isFuture = dayDate.getTime() > serverToday.getTime();
      
      const startOfDay = new Date(dayDate);
      const endOfDay = new Date(dayDate);
      endOfDay.setHours(23, 59, 59, 999);
      
      const daySessions = allCompleted.filter((s) => {
        const sTime = new Date(s.startTime);
        return sTime >= startOfDay && sTime <= endOfDay;
      });
      
      const minutes = isFuture ? 0 : daySessions.reduce((sum, s) => sum + s.durationMinutes, 0);
      const dateString = `${dayDate.getDate().toString().padStart(2, '0')} ${months[dayDate.getMonth()]}`;
      
      weeklyHistory.push({
        day: daysOfWeek[dayDate.getDay()],
        dateStr: dateString,
        minutes,
        isFuture,
      });
    }

    return {
      todayTotalMinutes: todayFocusMinutes || 0,
      weeklyTotalMinutes: weeklyFocusTime || 0,
      averageSessionMinutes: averageSessionDuration || 0,
      streakDays: currentStreak || 0,
      weeklyHistory,
      // Keep original keys for safety:
      todayFocusMinutes,
      todaySessions: todaySessions.length,
      averageSessionDuration,
      longestSession,
      currentStreak,
      weeklyFocusTime,
      monthlyFocusTime,
      interruptionAverage,
      deepWorkScoreAverage,
    };
  }
}

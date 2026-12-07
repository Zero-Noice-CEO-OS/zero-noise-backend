import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { ScheduleModule } from '@nestjs/schedule';
import { validate } from './config/env.validation';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { DailyLogsModule } from './modules/daily-logs/daily-logs.module';
import { ActivitiesModule } from './modules/activities/activities.module';
import { GoalsModule } from './modules/goals/goals.module';
import { DeepWorkModule } from './modules/deep-work/deep-work.module';
import { SkillsModule } from './modules/skills/skills.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { AIModule } from './modules/ai/ai.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard';
import { BlogModule } from './modules/blog/blog.module';
import { V2Module } from './modules/v2/v2.module';

@Module({
  imports: [
    // Global Config
    ConfigModule.forRoot({
      isGlobal: true,
      validate,
    }),

    // Cron Scheduler support
    ScheduleModule.forRoot(),

    // Global Rate Limiting
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 100,
      },
    ]),

    // Global Logging (Pino)
    LoggerModule.forRoot({
      pinoHttp: {
        autoLogging: {
          ignore: (request) => request.method === 'GET' &&
            !!request.url?.startsWith('/api/v1/v2/whatsapp/webhook'),
        },
        transport:
          // no pretty-print worker in tests (logs are silent there)
          process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test'
            ? {
                target: 'pino-pretty',
                options: {
                  colorize: true,
                  singleLine: true,
                  translateTime: 'SYS:standard',
                },
              }
            : undefined,
        level:
          process.env.NODE_ENV === 'production'
            ? 'info'
            : process.env.NODE_ENV === 'test'
              ? 'silent'
              : 'debug',
      },
    }),

    PrismaModule,
    HealthModule,
    AuthModule,
    UsersModule,
    DailyLogsModule,
    ActivitiesModule,
    GoalsModule,
    DeepWorkModule,
    SkillsModule,
    ReviewsModule,
    DashboardModule,
    AIModule,
    NotificationsModule,
    AnalyticsModule,
    JobsModule,
    BlogModule,
    V2Module,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
})
export class AppModule {}

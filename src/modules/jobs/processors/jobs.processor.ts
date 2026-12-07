import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { JobsService } from '../services/jobs.service';

@Injectable()
export class JobsProcessor {
  private readonly logger = new Logger(JobsProcessor.name);

  constructor(private readonly jobsService: JobsService) {}

  @Cron(CronExpression.EVERY_HOUR)
  async handleHourlyChecks() {
    this.logger.log('Executing hourly schedule checks...');
    await Promise.all([
      this.jobsService.runDailyReview(),
      this.jobsService.runWeeklyReview(),
      this.jobsService.runMonthlyReview(),
    ]);
  }

  @Cron('*/15 * * * *', { waitForCompletion: true })
  async handleReminders() {
    await this.jobsService.runScheduledReminders();
  }

  @Cron('0 6 * * *')
  async handleGoalRiskCheck() {
    this.logger.log('Executing daily goal risk schedule check...');
    await this.jobsService.runGoalRiskCheck();
  }

  @Cron('0 9 * * *')
  async handleAIInsight() {
    this.logger.log('Executing AI coaching insights generation schedule...');
    await this.jobsService.runAIInsightGeneration();
  }

  @Cron('0 2 * * *')
  async handleCleanup() {
    this.logger.log('Executing nightly cleanups schedule...');
    await this.jobsService.runCleanup();
  }
}

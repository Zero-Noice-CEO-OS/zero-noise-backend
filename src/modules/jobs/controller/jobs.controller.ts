import {
  Controller,
  Headers,
  Post,
  Param,
  UseGuards,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JobsService } from '../services/jobs.service';

@ApiTags('Jobs')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/jobs')
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Post('run/:job')
  @ApiOperation({
    summary: 'Manually trigger a background job execution (Admin/Dev only)',
  })
  @ApiResponse({ status: 200, description: 'Job executed successfully.' })
  async runJob(
    @Headers('x-admin-secret') adminSecret: string | undefined,
    @Param('job') job: string,
  ) {
    const expectedSecret = process.env.ADMIN_JOB_SECRET;
    const isDev = process.env.NODE_ENV === 'development';
    if (!isDev && (!expectedSecret || adminSecret !== expectedSecret)) {
      throw new UnauthorizedException(
        'Manual triggers are restricted to development or valid admin credentials',
      );
    }

    switch (job.toLowerCase()) {
      case 'morningreminder':
        await this.jobsService.runMorningReminder();
        break;
      case 'eveningreminder':
        await this.jobsService.runEveningReminder();
        break;
      case 'dailyreview':
        await this.jobsService.runDailyReview();
        break;
      case 'weeklyreview':
        await this.jobsService.runWeeklyReview();
        break;
      case 'monthlyreview':
        await this.jobsService.runMonthlyReview();
        break;
      case 'goalriskcheck':
        await this.jobsService.runGoalRiskCheck();
        break;
      case 'deepworkreminder':
        await this.jobsService.runDeepWorkReminder();
        break;
      case 'aiinsight':
        await this.jobsService.runAIInsightGeneration();
        break;
      case 'cleanup':
        await this.jobsService.runCleanup();
        break;
      default:
        throw new BadRequestException(`Job named "${job}" is unrecognized`);
    }

    return { job, status: 'Triggered' };
  }
}

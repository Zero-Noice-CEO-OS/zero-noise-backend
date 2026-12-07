import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { day, id, input } from '../../v2/v2-validation';
import { EnterpriseAnalyticsService } from './enterprise-analytics.service';

const range = z.object({ from: day, to: day });

@ApiTags('Enterprise analytics')
@ApiBearerAuth()
@Controller('analytics/enterprise')
export class EnterpriseAnalyticsController {
  constructor(private readonly analytics: EnterpriseAnalyticsService) {}

  @Get(':teamId')
  get(@CurrentUser('id') userId: string, @Param('teamId') teamId: string, @Query() query: unknown) {
    const { from, to } = input(range, query);
    return this.analytics.get(userId, input(id, teamId), from, to);
  }

  @Get(':teamId/export')
  async csv(@CurrentUser('id') userId: string, @Param('teamId') teamId: string, @Query() query: unknown, @Res() response: Response) {
    const { from, to } = input(range, query);
    const csv = await this.analytics.csv(userId, input(id, teamId), from, to);
    response.setHeader('Cache-Control', 'private, no-store');
    response.attachment('enterprise-coaching-' + from + '-to-' + to + '.csv').type('csv').send(csv);
  }
}

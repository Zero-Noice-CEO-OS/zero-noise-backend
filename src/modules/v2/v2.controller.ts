import {
  BadRequestException, Body, Controller, Delete, Get, Headers, HttpCode,
  Param, Post, Put, Query, RawBodyRequest, Req, Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { BenchmarkService } from './benchmark.service';
import { CalendarService } from './calendar.service';
import { MeetingsService } from './meetings.service';
import { TeamsService } from './teams.service';
import { WearablesService } from './wearables.service';
import { WhatsAppService } from './whatsapp.service';
import { day, id, input, minutes, title, voiceContext } from './v2-validation';

const wearableReading = z.object({
  date: day,
  sleepMinutes: z.number().int().min(1).max(1440).optional(),
  recovery: z.number().int().min(0).max(100).optional(),
});

@ApiTags('V2')
@ApiBearerAuth()
@Controller('v2')
export class V2Controller {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calendars: CalendarService,
    private readonly whatsapp: WhatsAppService,
    private readonly teams: TeamsService,
    private readonly benchmarks: BenchmarkService,
    private readonly wearables: WearablesService,
    private readonly meetings: MeetingsService,
  ) {}

  @Get('voice/:context')
  getDraft(@CurrentUser('id') userId: string, @Param('context') context: string) {
    return this.prisma.voiceDraft.findUnique({
      where: { userId_context: { userId, context: input(voiceContext, context) } },
      select: { text: true, updatedAt: true },
    });
  }

  @Put('voice/:context')
  saveDraft(@CurrentUser('id') userId: string, @Param('context') context: string, @Body() body: unknown) {
    const key = { userId, context: input(voiceContext, context) };
    const data = input(z.object({ text: z.string().trim().min(1).max(4000) }), body);
    return this.prisma.voiceDraft.upsert({
      where: { userId_context: key }, create: { ...key, ...data }, update: data,
      select: { text: true, updatedAt: true },
    });
  }

  @Delete('voice/:context')
  async deleteDraft(@CurrentUser('id') userId: string, @Param('context') context: string) {
    await this.prisma.voiceDraft.deleteMany({ where: { userId, context: input(voiceContext, context) } });
    return { deleted: true };
  }

  @Get('calendar')
  getCalendar(@CurrentUser('id') userId: string) {
    return this.calendars.list(userId);
  }

  @Post('calendar/import')
  importCalendar(@CurrentUser('id') userId: string, @Body() body: unknown) {
    const data = input(z.object({
      calendar: z.string().min(1).max(400000), target: z.enum(['activity', 'deep-work']),
      from: day, to: day,
    }), body);
    return this.calendars.import(userId, data);
  }

  @Post('calendar/sync')
  syncCalendar(@CurrentUser('id') userId: string) {
    return this.calendars.sync(userId);
  }

  @Get('whatsapp')
  whatsAppStatus(@CurrentUser('id') userId: string) {
    return this.whatsapp.status(userId);
  }

  @Post('whatsapp/link')
  linkWhatsApp(@CurrentUser('id') userId: string) {
    return this.whatsapp.startLink(userId);
  }

  @Delete('whatsapp/link')
  unlinkWhatsApp(@CurrentUser('id') userId: string) {
    return this.whatsapp.unlink(userId);
  }

  @Post('whatsapp/test')
  simulateWhatsApp(@CurrentUser('id') userId: string, @Body() body: unknown) {
    return this.whatsapp.simulate(userId, input(z.object({ text: z.string().trim().min(1).max(4000) }), body).text);
  }

  @Public()
  @Get('whatsapp/webhook')
  verifyWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
    @Res() response: Response,
  ) {
    response.type('text/plain').send(this.whatsapp.verify(mode, token, challenge));
  }

  @Public()
  @Post('whatsapp/webhook')
  @HttpCode(200)
  onWebhook(@Req() request: RawBodyRequest<Request>, @Headers('x-hub-signature-256') signature: string) {
    return this.whatsapp.webhook(request.rawBody, signature ?? '', request.body);
  }

  @Get('teams')
  listTeams(@CurrentUser('id') userId: string) {
    return this.teams.list(userId);
  }

  @Post('teams')
  createTeam(@CurrentUser('id') userId: string, @Body() body: unknown) {
    return this.teams.create(userId, input(z.object({ name: title }), body).name);
  }

  @Post('teams/join')
  joinTeam(@CurrentUser('id') userId: string, @Body() body: unknown) {
    return this.teams.join(userId, input(z.object({ token: z.string().trim().regex(/^[\w-]{32}$/) }), body).token);
  }

  @Get('teams/:id')
  teamOverview(@CurrentUser('id') userId: string, @Param('id') teamId: string) {
    return this.teams.overview(userId, input(id, teamId));
  }

  @Post('teams/:id/invites')
  inviteMember(@CurrentUser('id') userId: string, @Param('id') teamId: string, @Body() body: unknown) {
    const data = input(z.object({ email: z.email().max(254) }), body);
    return this.teams.invite(userId, input(id, teamId), data.email);
  }

  @Post('teams/:id/goals')
  shareGoal(@CurrentUser('id') userId: string, @Param('id') teamId: string, @Body() body: unknown) {
    return this.teams.shareGoal(userId, input(id, teamId), input(z.object({ goalId: id }), body).goalId);
  }

  @Delete('teams/:id/members/:memberId')
  removeMember(@CurrentUser('id') userId: string, @Param('id') teamId: string, @Param('memberId') memberId: string) {
    return this.teams.removeMember(userId, input(id, teamId), input(id, memberId));
  }

  @Get('benchmark')
  getBenchmark(@CurrentUser('id') userId: string) {
    return this.benchmarks.get(userId);
  }

  @Put('benchmark')
  setParticipation(@CurrentUser('id') userId: string, @Body() body: unknown) {
    return this.benchmarks.setParticipation(userId, input(z.object({ enabled: z.boolean() }), body).enabled);
  }

  @Get('wearable')
  getWearable(@CurrentUser('id') userId: string) {
    return this.wearables.list(userId);
  }

  @Post('wearable/sync')
  syncWearable(@CurrentUser('id') userId: string, @Body() body: unknown) {
    const data = input(z.object({
      source: z.enum(['apple-health', 'manual']),
      entries: z.array(wearableReading).min(1).max(30),
    }), body);
    return this.wearables.sync(userId, data.source, data.entries);
  }

  @Post('wearable/oura')
  syncOura(@CurrentUser('id') userId: string, @Body() body: unknown) {
    const { token } = input(z.object({ token: z.string().trim().min(1).max(4096).regex(/^[\x21-\x7e]+$/) }), body);
    return this.wearables.syncOura(userId, token);
  }

  @Get('meetings')
  listMeetings(@CurrentUser('id') userId: string) {
    return this.meetings.list(userId);
  }

  @Post('meetings')
  createMeeting(@CurrentUser('id') userId: string, @Body() body: unknown) {
    const data = input(z.object({
      title, minutes, transcript: z.string().trim().min(1).max(50000), useAi: z.boolean().default(false),
    }), body);
    if (data.transcript.includes('\0')) throw new BadRequestException('Upload a plain-text transcript.');
    return this.meetings.create(userId, data);
  }

  @Post('meetings/:id/activity')
  logMeeting(@CurrentUser('id') userId: string, @Param('id') meetingId: string) {
    return this.meetings.logActivity(userId, input(id, meetingId));
  }
}

import { Module } from '@nestjs/common';
import { ActivitiesModule } from '../activities/activities.module';
import { AIModule } from '../ai/ai.module';
import { DailyLogsModule } from '../daily-logs/daily-logs.module';
import { BenchmarkService } from './benchmark.service';
import { CalendarService } from './calendar.service';
import { MeetingsService } from './meetings.service';
import { TeamsService } from './teams.service';
import { V2Controller } from './v2.controller';
import { WearablesService } from './wearables.service';
import { WhatsAppService } from './whatsapp.service';

@Module({
  imports: [ActivitiesModule, AIModule, DailyLogsModule],
  controllers: [V2Controller],
  providers: [BenchmarkService, CalendarService, MeetingsService, TeamsService, WearablesService, WhatsAppService],
})
export class V2Module {}

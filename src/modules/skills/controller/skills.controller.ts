import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { SkillsService } from '../service/skills.service';
import { CreateSkillDto } from '../dto/create-skill.dto';
import { UpdateSkillDto } from '../dto/update-skill.dto';
import { CreateSkillEntryDto } from '../dto/create-skill-entry.dto';
import { UpdateSkillEntryDto } from '../dto/update-skill-entry.dto';
import { GetSkillsQueryDto } from '../dto/get-skills-query.dto';
import { GetSkillEntriesQueryDto } from '../dto/get-skill-entries-query.dto';
import { SkillSummaryQueryDto } from '../dto/skill-summary-query.dto';

@ApiTags('Skills')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('skills')
export class SkillsController {
  constructor(private readonly skillsService: SkillsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new skill capability' })
  @ApiResponse({ status: 201, description: 'Skill created successfully.' })
  async create(@CurrentUser('id') userId: string, @Body() dto: CreateSkillDto) {
    return this.skillsService.create(userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Get list of active skills' })
  @ApiResponse({ status: 200, description: 'List retrieved successfully.' })
  async findAll(
    @CurrentUser('id') userId: string,
    @Query() query: GetSkillsQueryDto,
  ) {
    return this.skillsService.findAll(userId, query);
  }

  @Get('summary')
  @ApiOperation({
    summary:
      'Get capability practice summaries, top/weakest skills, and trends',
  })
  @ApiResponse({
    status: 200,
    description: 'Summary metrics retrieved successfully.',
  })
  async getSummary(
    @CurrentUser('id') userId: string,
    @Query() query: SkillSummaryQueryDto,
  ) {
    return this.skillsService.getSummary(userId, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get skill details (includes latest 10 entries and trend)',
  })
  @ApiResponse({
    status: 200,
    description: 'Skill details retrieved successfully.',
  })
  async findOne(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.skillsService.findOne(userId, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename a skill' })
  @ApiResponse({ status: 200, description: 'Skill updated successfully.' })
  async update(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: UpdateSkillDto,
  ) {
    return this.skillsService.update(userId, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Archive a skill (sets archived flag to true)' })
  @ApiResponse({ status: 200, description: 'Skill archived successfully.' })
  async archive(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.skillsService.archive(userId, id);
  }

  @Post(':id/entries')
  @ApiOperation({ summary: 'Log a practice capability entry for a skill' })
  @ApiResponse({
    status: 201,
    description: 'Skill entry recorded successfully.',
  })
  async createEntry(
    @CurrentUser('id') userId: string,
    @Param('id') skillId: string,
    @Body() dto: CreateSkillEntryDto,
  ) {
    return this.skillsService.createEntry(userId, skillId, dto);
  }

  @Patch('entries/:entryId')
  @ApiOperation({ summary: 'Update parameters of a logged skill entry' })
  @ApiResponse({
    status: 200,
    description: 'Skill entry updated successfully.',
  })
  async updateEntry(
    @CurrentUser('id') userId: string,
    @Param('entryId') entryId: string,
    @Body() dto: UpdateSkillEntryDto,
  ) {
    return this.skillsService.updateEntry(userId, entryId, dto);
  }

  @Get(':id/entries')
  @ApiOperation({
    summary: 'Get paginated list of logged practice entries for a skill',
  })
  @ApiResponse({
    status: 200,
    description: 'Entries list retrieved successfully.',
  })
  async findEntries(
    @CurrentUser('id') userId: string,
    @Param('id') skillId: string,
    @Query() query: GetSkillEntriesQueryDto,
  ) {
    return this.skillsService.findEntries(userId, skillId, query);
  }
}

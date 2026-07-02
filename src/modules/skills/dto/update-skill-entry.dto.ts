import { PartialType } from '@nestjs/swagger';
import { CreateSkillEntryDto } from './create-skill-entry.dto';

export class UpdateSkillEntryDto extends PartialType(CreateSkillEntryDto) {}

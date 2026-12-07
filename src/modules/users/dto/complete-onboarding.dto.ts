import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString, IsTimeZone, MaxLength } from 'class-validator';

export const ONBOARDING_SKILLS = [
  'Strategy', 'Execution', 'Leadership', 'Product', 'Focus', 'Communication', 'Sales', 'Technical skills',
];

export class CompleteOnboardingDto {
  @IsBoolean()
  skipped!: boolean;

  @IsString()
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsNotEmpty()
  @MaxLength(120)
  role!: string;

  @IsTimeZone()
  timezone!: string;

  @IsArray()
  @ArrayMaxSize(ONBOARDING_SKILLS.length)
  @IsIn(ONBOARDING_SKILLS, { each: true })
  skills!: string[];

  @IsOptional()
  @IsString()
  @MaxLength(160)
  goalTitle?: string;
}

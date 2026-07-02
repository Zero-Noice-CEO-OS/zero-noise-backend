import { IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateSkillDto {
  @ApiProperty({ example: 'TypeScript Architecture' })
  @IsNotEmpty()
  @IsString()
  name!: string;
}

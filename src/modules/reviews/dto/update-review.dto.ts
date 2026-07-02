import { IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateReviewDto {
  @ApiProperty({ example: 'My updated personal growth summary notes.' })
  @IsNotEmpty()
  @IsString()
  summary!: string;
}

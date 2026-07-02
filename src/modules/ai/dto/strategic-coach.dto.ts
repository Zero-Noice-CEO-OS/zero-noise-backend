import { IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class StrategicCoachDto {
  @ApiProperty({
    required: false,
    example: 'How can I scale my Build share to 50%?',
  })
  @IsOptional()
  @IsString()
  customQuestion?: string;
}

import { IsArray, IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class MarkReadDto {
  @ApiProperty({ example: ['id-123'] })
  @IsNotEmpty()
  @IsArray()
  @IsString({ each: true })
  ids!: string[];
}

import { IsNotEmpty, IsOptional, IsString, IsArray } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ChatDto {
  @ApiProperty({ example: 'I am feeling distracted today, how do I recover?' })
  @IsNotEmpty()
  @IsString()
  message!: string;

  @ApiProperty({ required: false, example: [] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  history?: string[];

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  chatId?: string;
}

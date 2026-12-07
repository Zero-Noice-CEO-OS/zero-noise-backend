import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CompleteDeepWorkSessionDto {
  @ApiProperty({ example: 'Finished building the database schema' })
  @IsNotEmpty()
  @IsString()
  output!: string;

  @ApiProperty({ required: false, example: 2, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  interruptions?: number;
}

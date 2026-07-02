import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CompleteDeepWorkSessionDto {
  @ApiProperty({ example: 'Finished building the database schema' })
  @IsNotEmpty()
  @IsString()
  output!: string;

  @ApiProperty({ example: 2, minimum: 0 })
  @IsNotEmpty()
  @IsInt()
  @Min(0)
  interruptions!: number;
}

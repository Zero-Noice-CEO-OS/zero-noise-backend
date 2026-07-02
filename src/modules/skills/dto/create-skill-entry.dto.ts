import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateSkillEntryDto {
  @ApiProperty({ example: 'a0b1c2d3-e4f5-6789-abcd-ef0123456789' })
  @IsNotEmpty()
  @IsUUID('4')
  skillId!: string;

  @ApiProperty({ example: '2026-07-02' })
  @IsNotEmpty()
  @IsDateString()
  date!: string;

  @ApiProperty({ example: 7, minimum: 0, maximum: 10 })
  @IsNotEmpty()
  @IsInt()
  @Min(0)
  @Max(10)
  speed!: number;

  @ApiProperty({ example: 8, minimum: 0, maximum: 10 })
  @IsNotEmpty()
  @IsInt()
  @Min(0)
  @Max(10)
  quality!: number;

  @ApiProperty({ example: 9, minimum: 0, maximum: 10 })
  @IsNotEmpty()
  @IsInt()
  @Min(0)
  @Max(10)
  consistency!: number;

  @ApiProperty({ example: 6, minimum: 0, maximum: 10 })
  @IsNotEmpty()
  @IsInt()
  @Min(0)
  @Max(10)
  depth!: number;

  @ApiProperty({ example: 8, minimum: 0, maximum: 10 })
  @IsNotEmpty()
  @IsInt()
  @Min(0)
  @Max(10)
  retention!: number;

  @ApiProperty({ example: 7, minimum: 0, maximum: 10 })
  @IsNotEmpty()
  @IsInt()
  @Min(0)
  @Max(10)
  application!: number;

  @ApiProperty({ example: 8, minimum: 0, maximum: 10 })
  @IsNotEmpty()
  @IsInt()
  @Min(0)
  @Max(10)
  confidence!: number;

  @ApiProperty({
    required: false,
    example: 'Felt very confident writing generic interfaces today',
  })
  @IsOptional()
  @IsString()
  notes?: string;
}

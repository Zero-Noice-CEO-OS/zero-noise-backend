import { IsEmail, IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SignupDto {
  @ApiProperty({ example: 'Demo CEO' })
  @IsNotEmpty()
  @IsString()
  name!: string;

  @ApiProperty({ example: 'demo@zeronoiseceo.com' })
  @IsNotEmpty()
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'password123', minLength: 8 })
  @IsNotEmpty()
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters long' })
  password!: string;

  @ApiProperty({ example: 'UTC' })
  @IsNotEmpty()
  @IsString()
  timezone!: string;

  @ApiPropertyOptional({ example: 'Founder', default: 'Founder' })
  @IsOptional()
  @IsString()
  role?: string;
}



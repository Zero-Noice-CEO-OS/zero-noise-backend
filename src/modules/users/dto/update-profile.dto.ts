import { IsEmail, IsOptional, IsString, IsNotEmpty, IsTimeZone, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateProfileDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsTimeZone()
  timezone?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  mobileNumber?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsNotEmpty()
  @MaxLength(120)
  role?: string;
}

export class ChangePasswordDto {
  @ApiProperty({ example: 'oldPassword123' })
  @IsNotEmpty()
  @IsString()
  oldPassword!: string;

  @ApiProperty({ example: 'newPassword123' })
  @IsNotEmpty()
  @IsString()
  newPassword!: string;
}

export class SendEmailOtpDto {
  @ApiProperty({ example: 'newemail@zeronoise.co' })
  @IsNotEmpty()
  @IsEmail()
  newEmail!: string;
}

export class VerifyEmailOtpDto {
  @ApiProperty({ example: 'newemail@zeronoise.co' })
  @IsNotEmpty()
  @IsEmail()
  newEmail!: string;

  @ApiProperty({ example: '123456' })
  @IsNotEmpty()
  @IsString()
  code!: string;
}

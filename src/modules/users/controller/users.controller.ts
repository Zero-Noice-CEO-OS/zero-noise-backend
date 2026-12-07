import { Body, Controller, Delete, Get, Patch, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { UsersService } from '../service/users.service';
import { UpdateProfileDto, ChangePasswordDto, SendEmailOtpDto, VerifyEmailOtpDto } from '../dto/update-profile.dto';
import { UpdateUserPreferenceDto } from '../dto/update-user-preference.dto';

import { CompleteOnboardingDto, ONBOARDING_SKILLS } from '../dto/complete-onboarding.dto';

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get current user profile' })
  @ApiResponse({ status: 200, description: 'Profile retrieved successfully.' })
  async getProfile(@CurrentUser('id') userId: string) {
    return this.usersService.findOne(userId);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update user profile' })
  @ApiResponse({ status: 200, description: 'Profile updated successfully.' })
  async updateProfile(
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateProfile(userId, dto);
  }

  @Get('onboarding')
  getOnboardingOptions() {
    return { skills: ONBOARDING_SKILLS };
  }

  @Patch('onboarding')
  completeOnboarding(@CurrentUser('id') userId: string, @Body() dto: CompleteOnboardingDto) {
    return this.usersService.completeOnboarding(userId, dto);
  }

  @Get('preferences')
  @ApiOperation({ summary: 'Get user preferences' })
  @ApiResponse({
    status: 200,
    description: 'Preferences retrieved successfully.',
  })
  async getPreferences(@CurrentUser('id') userId: string) {
    return this.usersService.getPreferences(userId);
  }

  @Patch('preferences')
  @ApiOperation({ summary: 'Update user preferences' })
  @ApiResponse({
    status: 200,
    description: 'Preferences updated successfully.',
  })
  async updatePreferences(
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateUserPreferenceDto,
  ) {
    return this.usersService.updatePreferences(userId, dto);
  }

  @Patch('change-password')
  @ApiOperation({ summary: 'Change user password (starts OTP)' })
  async changePassword(
    @CurrentUser('id') userId: string,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.usersService.changePasswordRequest(userId, dto);
  }

  @Patch('verify-change-password')
  @ApiOperation({ summary: 'Verify change password OTP code' })
  async verifyChangePassword(
    @CurrentUser('id') userId: string,
    @Body('code') code: string,
  ) {
    return this.usersService.verifyChangePasswordOtp(userId, code);
  }

  @Patch('change-email-request')
  @ApiOperation({ summary: 'Request change email OTP' })
  async requestChangeEmail(
    @CurrentUser('id') userId: string,
    @Body() dto: SendEmailOtpDto,
  ) {
    return this.usersService.requestChangeEmail(userId, dto.newEmail);
  }

  @Patch('verify-change-email')
  @ApiOperation({ summary: 'Verify and complete change email' })
  async verifyChangeEmail(
    @CurrentUser('id') userId: string,
    @Body() dto: VerifyEmailOtpDto,
  ) {
    return this.usersService.verifyChangeEmail(userId, dto.newEmail, dto.code);
  }

  @Delete('me')
  @ApiOperation({ summary: 'Permanently delete current user account and data' })
  @ApiResponse({ status: 200, description: 'Account deleted successfully.' })
  async deleteAccount(@CurrentUser('id') userId: string) {
    return this.usersService.deleteAccount(userId);
  }
}

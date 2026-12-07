import {
  ConflictException,
  Injectable,
  NotFoundException,
  BadRequestException,
  InternalServerErrorException,
  Logger,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { UpdateProfileDto, ChangePasswordDto } from '../dto/update-profile.dto';
import { UpdateUserPreferenceDto } from '../dto/update-user-preference.dto';
import { AuthService } from '../../auth/service/auth.service';
import { EmailNotificationService } from '../../notifications/service/email-notification.service';
import * as bcrypt from 'bcrypt';
import { CompleteOnboardingDto } from '../dto/complete-onboarding.dto';

const profileSelect = {
  id: true,
  name: true,
  email: true,
  mobileNumber: true,
  timezone: true,
  role: true,
  onboardingCompletedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private prisma: PrismaService,
    @Inject(forwardRef(() => AuthService))
    private authService: AuthService,
    private emailService: EmailNotificationService,
  ) {}

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: profileSelect,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async updateProfile(id: string, dto: UpdateProfileDto) {
    const updatedUser = await this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.timezone && { timezone: dto.timezone }),
        ...(dto.role && { role: dto.role }),
        ...(dto.mobileNumber !== undefined && { mobileNumber: dto.mobileNumber?.trim() || null }),
      },
      select: profileSelect,
    });

    this.logger.log(`Profile updated for user ID: ${id}`);
    return updatedUser;
  }

  async completeOnboarding(userId: string, dto: CompleteOnboardingDto) {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const { count } = await tx.user.updateMany({
        where: { id: userId, onboardingCompletedAt: null },
        data: {
          onboardingCompletedAt: now,
          ...(!dto.skipped && { role: dto.role, timezone: dto.timezone }),
        },
      });
      if (count && !dto.skipped) {
        if (dto.skills.length) {
          await tx.skill.createMany({
            data: dto.skills.map((name) => ({ userId, name })),
            skipDuplicates: true,
          });
        }
        const title = dto.goalTitle?.trim();
        if (title) {
          await tx.goal.create({
            data: {
              userId, title, level: 'Weekly', metric: 'completion', target: 1,
              deadline: new Date(now.getTime() + 7 * 86400000),
            },
          });
        }
      }
      const user = await tx.user.findUnique({ where: { id: userId }, select: profileSelect });
      if (!user) throw new NotFoundException('User not found');
      return user;
    });
  }

  async getPreferences(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        timezone: true,
        userPreference: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    let preferences = user.userPreference;
    if (!preferences) {
      preferences = await this.prisma.userPreference.create({
        data: {
          userId,
        },
      });
    }

    return {
      timezone: user.timezone,
      theme: preferences.theme,
      dayStart: preferences.dayStart,
      dayEnd: preferences.dayEnd,
      reminderEnabled: preferences.reminderEnabled,
      notificationEnabled: preferences.notificationEnabled,
      aiEnabled: preferences.aiEnabled,
    };
  }

  async updatePreferences(userId: string, dto: UpdateUserPreferenceDto) {
    return this.prisma.$transaction(async (tx) => {
      let preferences = await tx.userPreference.findUnique({
        where: { userId },
      });

      if (!preferences) {
        preferences = await tx.userPreference.create({
          data: { userId },
        });
      }

      const updatedPrefs = await tx.userPreference.update({
        where: { userId },
        data: {
          ...(dto.theme !== undefined && { theme: dto.theme }),
          ...(dto.dayStart !== undefined && { dayStart: dto.dayStart }),
          ...(dto.dayEnd !== undefined && { dayEnd: dto.dayEnd }),
          ...(dto.reminderEnabled !== undefined && {
            reminderEnabled: dto.reminderEnabled,
          }),
          ...(dto.notificationEnabled !== undefined && {
            notificationEnabled: dto.notificationEnabled,
          }),
          ...(dto.aiEnabled !== undefined && { aiEnabled: dto.aiEnabled }),
        },
      });

      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { timezone: true },
      });

      return {
        timezone: user?.timezone || 'UTC',
        theme: updatedPrefs.theme,
        dayStart: updatedPrefs.dayStart,
        dayEnd: updatedPrefs.dayEnd,
        reminderEnabled: updatedPrefs.reminderEnabled,
        notificationEnabled: updatedPrefs.notificationEnabled,
        aiEnabled: updatedPrefs.aiEnabled,
      };
    });
  }

  async changePasswordRequest(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const passMatches = await bcrypt.compare(dto.oldPassword, user.password);
    if (!passMatches) throw new BadRequestException('Incorrect old password');

    // Invalidate any active change password OTPs
    await this.prisma.otpCode.deleteMany({ where: { userId, purpose: 'CHANGE_PASSWORD' } });

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const hash = this.authService.hashToken(code);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    const { validatePasswordStrength } = require('../../../common/utils/password-validator');
    validatePasswordStrength(dto.newPassword);

    // Save temporary target value to store the future password
    const hashedNewPassword = await bcrypt.hash(dto.newPassword, 12);

    await this.prisma.otpCode.create({
      data: {
        userId,
        purpose: 'CHANGE_PASSWORD',
        codeHash: hash,
        targetVal: hashedNewPassword,
        expiresAt,
      },
    });

    await this.emailService.sendOtp(user.email, user.name, code, 'password update');
    return { message: 'OTP code has been sent to your registered email.' };
  }

  async verifyChangePasswordOtp(userId: string, code: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const otp = await this.prisma.otpCode.findFirst({
      where: { userId, purpose: 'CHANGE_PASSWORD' },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp || otp.expiresAt < new Date()) {
      throw new BadRequestException('OTP code has expired or is invalid');
    }

    const matched = this.authService.hashToken(code) === otp.codeHash;
    if (!matched) {
      await this.prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: otp.attempts + 1 } });
      throw new BadRequestException('Invalid OTP code');
    }

    const newHashedPassword = otp.targetVal;
    if (!newHashedPassword) {
      throw new InternalServerErrorException('Error processing password update');
    }

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          password: newHashedPassword,
          passwordVersion: { increment: 1 },
        },
      }),
      // Revoke all existing sessions
      this.prisma.refreshToken.updateMany({
        where: { userId },
        data: { revoked: true },
      }),
      this.prisma.otpCode.delete({ where: { id: otp.id } }),
    ]);

    await this.emailService.sendPasswordChanged(user.email, user.name).catch(err => {
      this.logger.error(`Error sending password updated email: ${err.message}`);
    });

    return { message: 'Password updated successfully. Forced logout triggered.' };
  }

  async requestChangeEmail(userId: string, newEmail: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const normalized = newEmail.toLowerCase().trim();
    if (normalized === user.email) {
      throw new BadRequestException('New email matches your current email');
    }

    const existing = await this.prisma.user.findUnique({ where: { email: normalized } });
    if (existing) {
      throw new ConflictException('New email is already associated with another account');
    }

    // Invalidate old change email codes
    await this.prisma.otpCode.deleteMany({ where: { userId, purpose: 'CHANGE_EMAIL' } });

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const hash = this.authService.hashToken(code);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await this.prisma.otpCode.create({
      data: {
        userId,
        purpose: 'CHANGE_EMAIL',
        codeHash: hash,
        targetVal: normalized,
        expiresAt,
      },
    });

    // Send code to the NEW email to confirm ownership
    await this.emailService.sendOtp(normalized, user.name, code, 'email change verification');
    return { message: 'OTP verification code dispatched to your new email.' };
  }

  async verifyChangeEmail(userId: string, newEmail: string, code: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const otp = await this.prisma.otpCode.findFirst({
      where: { userId, purpose: 'CHANGE_EMAIL' },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp || otp.expiresAt < new Date()) {
      throw new BadRequestException('OTP code has expired or is invalid');
    }

    const matched = this.authService.hashToken(code) === otp.codeHash;
    if (!matched) {
      await this.prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: otp.attempts + 1 } });
      throw new BadRequestException('Invalid OTP code');
    }

    const targetEmail = otp.targetVal || newEmail.toLowerCase().trim();

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { email: targetEmail },
      }),
      this.prisma.otpCode.delete({ where: { id: otp.id } }),
    ]);

    await this.emailService.sendEmailChanged(user.email, user.name, targetEmail).catch(err => {
      this.logger.error(`Error sending email changed notice to old email: ${err.message}`);
    });
    await this.emailService.sendEmailChanged(targetEmail, user.name, targetEmail).catch(err => {
      this.logger.error(`Error sending email changed notice to new email: ${err.message}`);
    });

    return { message: 'Email address updated successfully.' };
  }

  async deleteAccount(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    await this.prisma.user.delete({ where: { id: userId } });
    this.logger.log(`Account permanently deleted for user ID: ${userId}`);
    return { deleted: true, message: 'Account and associated data deleted.' };
  }
}

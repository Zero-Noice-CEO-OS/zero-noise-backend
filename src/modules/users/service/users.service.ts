import {
  ConflictException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { UpdateProfileDto } from '../dto/update-profile.dto';
import { UpdateUserPreferenceDto } from '../dto/update-user-preference.dto';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(private prisma: PrismaService) {}

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        timezone: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async updateProfile(id: string, dto: UpdateProfileDto) {
    if (dto.email) {
      const emailLower = dto.email.toLowerCase();
      const existingUser = await this.prisma.user.findFirst({
        where: {
          email: { equals: emailLower, mode: 'insensitive' },
          NOT: { id },
        },
      });

      if (existingUser) {
        throw new ConflictException('Email already in use');
      }
    }

    const updatedUser = await this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.email && { email: dto.email.toLowerCase() }),
        ...(dto.timezone && { timezone: dto.timezone }),
      },
      select: {
        id: true,
        name: true,
        email: true,
        timezone: true,
        updatedAt: true,
      },
    });

    this.logger.log(`Profile updated for user ID: ${id}`);
    return updatedUser;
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
}

import {
  ConflictException,
  Injectable,
  UnauthorizedException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { Prisma, User } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { SignupDto } from '../dto/signup.dto';
import { LoginDto } from '../dto/login.dto';
import { AUTH_CONSTANTS } from '../constants';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { EmailNotificationService } from '../../notifications/service/email-notification.service';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private accessSecret: string;
  private refreshSecret: string;

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private emailService: EmailNotificationService,
    configService: ConfigService,
  ) {
    this.accessSecret = configService.get<string>('JWT_ACCESS_SECRET') || '';
    this.refreshSecret = configService.get<string>('JWT_REFRESH_SECRET') || '';
  }

  public hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  async signup(dto: SignupDto) {
    const emailLower = dto.email.toLowerCase();

    const existing = await this.prisma.user.findFirst({
      where: {
        email: { equals: emailLower, mode: 'insensitive' },
      },
    });

    if (existing) {
      throw new ConflictException('Email already in use');
    }

    const { validatePasswordStrength } = require('../../../common/utils/password-validator');
    validatePasswordStrength(dto.password);

    const hashedPassword = await bcrypt.hash(
      dto.password,
      AUTH_CONSTANTS.BCRYPT_SALT_ROUNDS,
    );
    const user = await this.prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          name: dto.name,
          email: emailLower,
          password: hashedPassword,
          timezone: dto.timezone,
          role: dto.role || 'Founder',
        },
      });

      await tx.userPreference.create({
        data: {
          userId: newUser.id,
          theme: 'light',
          dayStart: '09:00',
          dayEnd: '17:00',
          reminderEnabled: true,
          notificationEnabled: true,
          aiEnabled: true,
        },
      });

      // Automatically create a Free Plan subscription
      await tx.subscription.create({
        data: {
          userId: newUser.id,
          plan: 'Free',
          billingCycle: 'lifetime',
          status: 'active',
          startedAt: new Date(),
          expiresAt: null, // Unlimited duration
          autoRenew: false,
        },
      });

      return newUser;
    });

    this.logger.log(`User signed up: ${user.email}`);

    // Trigger Brevo Welcome Email
    this.emailService.sendWelcome(user.email, user.name).catch(err => {
      this.logger.error(`Error sending welcome email to ${user.email}: ${err.message}`);
    });

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      timezone: user.timezone,
      role: user.role,
      onboardingCompletedAt: user.onboardingCompletedAt,
      createdAt: user.createdAt,
    };
  }

  async login(dto: LoginDto, clientDetails?: string) {
    const emailLower = dto.email.toLowerCase();

    const user = await this.prisma.user.findFirst({
      where: {
        email: { equals: emailLower, mode: 'insensitive' },
      },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.password);
    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const tokens = await this.generateTokens(user);
    this.logger.log(`User logged in: ${user.email}`);

    // Trigger security alert email on sign-in
    if (clientDetails) {
      this.emailService.sendLoginAlert(user.email, user.name, clientDetails).catch(err => {
        this.logger.error(`Error sending login alert to ${user.email}: ${err.message}`);
      });
    }
    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        timezone: user.timezone,
        role: user.role,
        onboardingCompletedAt: user.onboardingCompletedAt,
      },
      ...tokens,
    };
  }

  async refresh(tokenString: string) {
    let payload: { sub?: string };
    try {
      payload = this.jwtService.verify(tokenString, {
        secret: this.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const userId = payload?.sub;
    if (typeof userId !== 'string' || !userId) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const hashedToken = this.hashToken(tokenString);
    const { email, tokens } = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.refreshToken.updateMany({
        where: { token: hashedToken, userId, revoked: false, expiresAt: { gt: new Date() } },
        data: { revoked: true },
      });
      if (count !== 1) {
        throw new UnauthorizedException('Invalid or expired refresh token');
      }

      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, passwordVersion: true },
      });
      if (!user) {
        throw new UnauthorizedException('Invalid or expired refresh token');
      }

      return { email: user.email, tokens: await this.generateTokens(user, tx) };
    });
    this.logger.log(`Tokens refreshed for user: ${email}`);

    return tokens;
  }

  async logout(tokenString: string) {
    const hashedToken = this.hashToken(tokenString);

    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { token: hashedToken },
    });

    if (storedToken) {
      await this.prisma.refreshToken.update({
        where: { id: storedToken.id },
        data: { revoked: true },
      });
      this.logger.log(`User logged out. Revoked token ID: ${storedToken.id}`);
    }
  }

  private async generateTokens(
    user: Pick<User, 'id' | 'email' | 'passwordVersion'>,
    client: Pick<Prisma.TransactionClient, 'refreshToken'> = this.prisma,
  ) {
    const payload = { sub: user.id, email: user.email, passwordVersion: user.passwordVersion };

    const accessToken = this.jwtService.sign(payload, {
      secret: this.accessSecret,
      expiresIn: AUTH_CONSTANTS.ACCESS_TOKEN_EXPIRY as '15m',
      jwtid: crypto.randomUUID(),
    });

    const refreshToken = this.jwtService.sign(payload, {
      secret: this.refreshSecret,
      expiresIn: AUTH_CONSTANTS.REFRESH_TOKEN_EXPIRY as '7d',
      jwtid: crypto.randomUUID(),
    });

    const hashedToken = this.hashToken(refreshToken);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await client.refreshToken.create({
      data: {
        userId: user.id,
        token: hashedToken,
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
    };
  }

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: email.toLowerCase(), mode: 'insensitive' } },
    });
    if (!user) {
      // Avoid enum user existence disclosure but do not trigger mail
      return { message: 'If the email exists, an OTP code has been dispatched.' };
    }

    // Rate Limit/Invalidate previous OTPs
    await this.prisma.otpCode.deleteMany({
      where: { userId: user.id, purpose: 'RESET_PASSWORD' },
    });

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const hash = this.hashToken(code);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    await this.prisma.otpCode.create({
      data: {
        userId: user.id,
        purpose: 'RESET_PASSWORD',
        codeHash: hash,
        expiresAt,
      },
    });

    // Send OTP using Brevo
    await this.emailService.sendOtp(user.email, user.name, code, 'password reset');

    return { message: 'If the email exists, an OTP code has been dispatched.' };
  }

  async verifyOtpCode(email: string, code: string, purpose: string, targetVal?: string): Promise<boolean> {
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: email.toLowerCase(), mode: 'insensitive' } },
    });
    if (!user) return false;

    const otp = await this.prisma.otpCode.findFirst({
      where: { userId: user.id, purpose, isVerified: false },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp || otp.expiresAt < new Date()) {
      throw new BadRequestException('OTP has expired or does not exist');
    }

    if (otp.attempts >= 5) {
      throw new BadRequestException('Too many invalid attempts. Please request a new OTP.');
    }

    const matched = this.hashToken(code) === otp.codeHash;

    if (!matched) {
      await this.prisma.otpCode.update({
        where: { id: otp.id },
        data: { attempts: otp.attempts + 1 },
      });
      throw new BadRequestException('Invalid OTP code');
    }

    // Set isVerified = true instead of deleting immediately
    await this.prisma.otpCode.update({
      where: { id: otp.id },
      data: { isVerified: true },
    });
    return true;
  }

  async resetPassword(email: string, code: string, passwordPlain: string) {
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: email.toLowerCase(), mode: 'insensitive' } },
    });
    if (!user) {
      throw new BadRequestException('Verification failed');
    }

    const otp = await this.prisma.otpCode.findFirst({
      where: { userId: user.id, purpose: 'RESET_PASSWORD', isVerified: true },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp || otp.expiresAt < new Date()) {
      throw new BadRequestException('OTP has expired or does not exist');
    }

    const { validatePasswordStrength } = require('../../../common/utils/password-validator');
    validatePasswordStrength(passwordPlain);

    const hashedPassword = await bcrypt.hash(passwordPlain, AUTH_CONSTANTS.BCRYPT_SALT_ROUNDS);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          password: hashedPassword,
          passwordVersion: { increment: 1 },
        },
      }),
      // Revoke all existing sessions (persistent logins)
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id },
        data: { revoked: true },
      }),
      // Delete the verified OTP
      this.prisma.otpCode.delete({
        where: { id: otp.id },
      }),
    ]);

    await this.emailService.sendPasswordChanged(user.email, user.name).catch(err => {
      this.logger.error(`Error sending password updated email: ${err.message}`);
    });

    return { message: 'Password updated successfully' };
  }

  async sendRawEmail(toEmail: string, toName: string, subject: string, htmlContent: string): Promise<boolean> {
    return this.emailService.sendEmail({
      toEmail,
      toName,
      subject,
      htmlContent,
    });
  }

  async getFeatureRequests() {
    return this.prisma.featureRequest.findMany({
      orderBy: { votes: 'desc' },
    });
  }

  async createFeatureRequest(dto: { title: string; description?: string }) {
    return this.prisma.featureRequest.create({
      data: {
        title: dto.title,
        description: dto.description || '',
        votes: 0,
        status: 'Planned',
      },
    });
  }

  async voteFeatureRequest(id: string) {
    return this.prisma.featureRequest.update({
      where: { id },
      data: {
        votes: { increment: 1 },
      },
    });
  }
}

import {
  ConflictException,
  Injectable,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../prisma/prisma.service';
import { SignupDto } from '../dto/signup.dto';
import { LoginDto } from '../dto/login.dto';
import { AUTH_CONSTANTS } from '../constants';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private accessSecret: string;
  private refreshSecret: string;

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    configService: ConfigService,
  ) {
    this.accessSecret = configService.get<string>('JWT_ACCESS_SECRET') || '';
    this.refreshSecret = configService.get<string>('JWT_REFRESH_SECRET') || '';
  }

  private hashToken(token: string): string {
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

      return newUser;
    });

    this.logger.log(`User signed up: ${user.email}`);

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      timezone: user.timezone,
      createdAt: user.createdAt,
    };
  }

  async login(dto: LoginDto) {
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

    const tokens = await this.generateTokens(user.id, user.email);
    this.logger.log(`User logged in: ${user.email}`);

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        timezone: user.timezone,
      },
      ...tokens,
    };
  }

  async refresh(tokenString: string) {
    let payload: { sub: string; email: string };
    try {
      payload = this.jwtService.verify(tokenString, {
        secret: this.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const hashedToken = this.hashToken(tokenString);

    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { token: hashedToken },
    });

    if (
      !storedToken ||
      storedToken.revoked ||
      storedToken.expiresAt < new Date()
    ) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    await this.prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: { revoked: true },
    });

    const tokens = await this.generateTokens(user.id, user.email);
    this.logger.log(`Tokens refreshed for user: ${user.email}`);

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

  private async generateTokens(userId: string, email: string) {
    const payload = { sub: userId, email };

    const accessToken = this.jwtService.sign(payload, {
      secret: this.accessSecret,
      expiresIn: AUTH_CONSTANTS.ACCESS_TOKEN_EXPIRY as '15m',
    });

    const refreshToken = this.jwtService.sign(payload, {
      secret: this.refreshSecret,
      expiresIn: AUTH_CONSTANTS.REFRESH_TOKEN_EXPIRY as '7d',
    });

    const hashedToken = this.hashToken(refreshToken);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await this.prisma.refreshToken.create({
      data: {
        userId,
        token: hashedToken,
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
    };
  }
}

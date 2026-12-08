import {
  Body,
  Get,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  BadRequestException,
  ForbiddenException,
  Header,
  Param,
} from '@nestjs/common';
import * as express from 'express';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../service/auth.service';
import { SignupDto } from '../dto/signup.dto';
import { LoginDto } from '../dto/login.dto';
import { RefreshTokenDto } from '../dto/refresh-token.dto';
import { Public } from '../decorators/public.decorator';
import { AUTH_CONSTANTS } from '../constants';
import { ConfigService } from '@nestjs/config';
import { SendOtpDto, VerifyOtpDto, ResetPasswordDto } from '../dto/forgot-password.dto';
import { EmailNotificationService } from '../../notifications/service/email-notification.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  private isProduction: boolean;

  constructor(
    private readonly authService: AuthService,
    private readonly emailService: EmailNotificationService,
    configService: ConfigService,
  ) {
    this.isProduction = configService.get<string>('NODE_ENV') === 'production';
  }

  @Public()
  @Post('signup')
  @ApiOperation({ summary: 'Register a new user' })
  @ApiResponse({ status: 201, description: 'User successfully registered.' })
  async signup(@Body() dto: SignupDto) {
    return this.authService.signup(dto);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login user and return tokens' })
  @ApiResponse({ status: 200, description: 'User logged in successfully.' })
  async login(
    @Body() dto: LoginDto,
    @Req() request: express.Request,
    @Res({ passthrough: true }) response: express.Response,
  ) {
    const ip = request.ip || request.headers['x-forwarded-for']?.toString() || 'Unknown IP';
    const ua = request.headers['user-agent'] || 'Unknown Browser';
    const result = await this.authService.login(dto, `${ua} (IP: ${ip})`);

    response.cookie(
      AUTH_CONSTANTS.REFRESH_TOKEN_COOKIE_KEY,
      result.refreshToken,
      {
        httpOnly: true,
        secure: this.isProduction,
        sameSite: this.isProduction ? 'none' : 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
        path: '/',
      },
    );

    return {
      user: result.user,
      accessToken: result.accessToken,
    };
  }

  @Public()
  @Post('native/login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async nativeLogin(@Body() dto: LoginDto, @Req() request: express.Request) {
    this.requireNativeRequest(request);
    const device = request.get('user-agent') || 'ZERO NOISE mobile';
    const { user, accessToken, refreshToken } = await this.authService.login(dto, device);
    return { user, accessToken, refreshToken };
  }

  @Public()
  @Post('native/refresh')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async nativeRefresh(@Body() dto: RefreshTokenDto, @Req() request: express.Request) {
    this.requireNativeRequest(request);
    if (!dto.refreshToken) throw new BadRequestException('Refresh token is required');
    const { accessToken, refreshToken } = await this.authService.refresh(dto.refreshToken);
    return { accessToken, refreshToken };
  }

  private requireNativeRequest(request: express.Request) {
    if (request.get('origin') || request.get('sec-fetch-site')) {
      throw new ForbiddenException('This session endpoint is for native clients');
    }
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refresh access and refresh tokens' })
  @ApiResponse({ status: 200, description: 'Tokens refreshed successfully.' })
  async refresh(
    @Req() request: express.Request,
    @Body() dto: RefreshTokenDto,
    @Res({ passthrough: true }) response: express.Response,
  ) {
    const cookies = request.cookies as Record<string, string> | undefined;
    const token =
      cookies?.[AUTH_CONSTANTS.REFRESH_TOKEN_COOKIE_KEY] || dto.refreshToken;

    if (!token) {
      throw new BadRequestException('Refresh token is required');
    }

    const result = await this.authService.refresh(token);

    response.cookie(
      AUTH_CONSTANTS.REFRESH_TOKEN_COOKIE_KEY,
      result.refreshToken,
      {
        httpOnly: true,
        secure: this.isProduction,
        sameSite: this.isProduction ? 'none' : 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
        path: '/',
      },
    );

    return {
      accessToken: result.accessToken,
    };
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Logout and revoke refresh token' })
  @ApiResponse({ status: 200, description: 'Logged out successfully.' })
  async logout(
    @Req() request: express.Request,
    @Body() dto: RefreshTokenDto,
    @Res({ passthrough: true }) response: express.Response,
  ) {
    const cookies = request.cookies as Record<string, string> | undefined;
    const token =
      cookies?.[AUTH_CONSTANTS.REFRESH_TOKEN_COOKIE_KEY] || dto.refreshToken;

    if (token) {
      await this.authService.logout(token);
    }

    response.clearCookie(AUTH_CONSTANTS.REFRESH_TOKEN_COOKIE_KEY, {
      httpOnly: true,
      secure: this.isProduction,
      sameSite: this.isProduction ? 'none' : 'lax',
      path: '/',
    });

    return { message: 'Logged out successfully' };
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send reset password OTP email' })
  async forgotPassword(@Body() dto: SendOtpDto) {
    return this.authService.forgotPassword(dto.email);
  }

  @Public()
  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify reset password OTP code' })
  async verifyOtp(@Body() dto: VerifyOtpDto) {
    const verified = await this.authService.verifyOtpCode(dto.email, dto.code, 'RESET_PASSWORD');
    return { verified };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reset password using verified OTP code' })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.email, dto.code, dto.password);
  }

  @Public()
  @Post('contact')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send a contact support inquiry' })
  async sendContactInquiry(
    @Body() dto: { name: string; email: string; subject: string; message: string },
  ) {
    const html = `
      <h2>New Support Inquiry Received</h2>
      <p><strong>From:</strong> ${dto.name} (${dto.email})</p>
      <p><strong>Subject:</strong> ${dto.subject}</p>
      <p><strong>Message:</strong></p>
      <p style="white-space: pre-wrap; background: #F1F5F9; padding: 16px; border-radius: 8px;">${dto.message}</p>
    `;
    const success = await this.authService.sendRawEmail(
      'reddytejamaheswar@gmail.com',
      'Teja Reddy',
      `Zero Noise Contact Form: ${dto.subject}`,
      html,
    );

    const ticketId = Math.floor(100000 + Math.random() * 900000).toString();
    await this.emailService.sendContactAcknowledgement(dto.email, dto.name, dto.subject, ticketId).catch(err => {
      console.error(`Failed to send customer contact acknowledgement: ${err.message}`);
    });

    return { success };
  }

  @Public()
  @Post('bug-report')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Submit a bug report' })
  async submitBugReport(
    @Body()
    dto: {
      category: string;
      priority: string;
      description: string;
      expected: string;
      actual: string;
    },
  ) {
    if (!dto.description?.trim() || !dto.expected?.trim() || !dto.actual?.trim()) {
      throw new BadRequestException('Description, expected, and actual behavior are required');
    }

    const html = `
      <h2>New Bug Report Submitted</h2>
      <p><strong>Module Area:</strong> ${dto.category || 'General'}</p>
      <p><strong>Priority:</strong> ${dto.priority || 'Medium'}</p>
      <p><strong>Description:</strong></p>
      <p style="white-space: pre-wrap; background: #F1F5F9; padding: 12px; border-radius: 8px;">${dto.description}</p>
      <p><strong>Expected Behavior:</strong></p>
      <p style="white-space: pre-wrap; background: #F1F5F9; padding: 12px; border-radius: 8px;">${dto.expected}</p>
      <p><strong>Actual Behavior:</strong></p>
      <p style="white-space: pre-wrap; background: #F1F5F9; padding: 12px; border-radius: 8px;">${dto.actual}</p>
    `;

    const success = await this.authService.sendRawEmail(
      'reddytejamaheswar@gmail.com',
      'Teja Reddy',
      `[Zero Noise Bug - ${dto.priority || 'Medium'}] ${dto.category || 'General'}`,
      html,
    );

    return { success };
  }

  @Public()
  @Get('features-requests')
  @ApiOperation({ summary: 'Get all public feature requests' })
  async getFeatureRequests() {
    return this.authService.getFeatureRequests();
  }

  @Public()
  @Post('features-requests')
  @ApiOperation({ summary: 'Submit a new feature request anonymously' })
  async createFeatureRequest(@Body() dto: { title: string; description?: string }) {
    return this.authService.createFeatureRequest(dto);
  }

  @Public()
  @Post('features-requests/:id/vote')
  @ApiOperation({ summary: 'Vote on a feature request' })
  async voteFeatureRequest(@Param('id') id: string) {
    return this.authService.voteFeatureRequest(id);
  }
}

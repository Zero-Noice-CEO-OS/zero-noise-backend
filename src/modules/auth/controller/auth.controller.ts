import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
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

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  private isProduction: boolean;

  constructor(
    private readonly authService: AuthService,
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
    @Res({ passthrough: true }) response: express.Response,
  ) {
    const result = await this.authService.login(dto);

    response.cookie(
      AUTH_CONSTANTS.REFRESH_TOKEN_COOKIE_KEY,
      result.refreshToken,
      {
        httpOnly: true,
        secure: this.isProduction,
        sameSite: 'lax',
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

    const result = await this.authService.refresh(token);

    response.cookie(
      AUTH_CONSTANTS.REFRESH_TOKEN_COOKIE_KEY,
      result.refreshToken,
      {
        httpOnly: true,
        secure: this.isProduction,
        sameSite: 'lax',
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
      sameSite: 'lax',
      path: '/',
    });

    return { message: 'Logged out successfully' };
  }
}

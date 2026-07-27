import {
  Body,
  Controller,
  Post,
  Patch,
  Headers,
  Get,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RefreshDto } from './dto/refresh.dto';
import { GoogleDto } from './dto/google.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import type { JwtPayload } from './types/jwt-payload';

/**
 * The Swagger CLI plugin emits `@Headers('user-agent')` as a required header,
 * ignoring the optional `?` marker. The header is only recorded on the session
 * row for audit purposes, so declare it optional explicitly.
 */
const OptionalUserAgent = () =>
  ApiHeader({
    name: 'user-agent',
    required: false,
    description: 'Recorded on the session for device auditing. Optional.',
  });

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Register a new user' })
  @ApiResponse({
    status: 201,
    description: 'User registered successfully.',
    type: UserResponseDto,
  })
  @ApiResponse({ status: 409, description: 'Email already registered.' })
  @OptionalUserAgent()
  register(
    @Body() registerDto: RegisterDto,
    @Headers('user-agent') ua?: string,
  ) {
    return this.authService.register(registerDto, ua);
  }

  @Post('login')
  @ApiOperation({ summary: 'Login a user' })
  @ApiResponse({
    status: 201,
    description: 'User logged in successfully.',
    type: UserResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Invalid credentials.' })
  @OptionalUserAgent()
  login(@Body() loginDto: LoginDto, @Headers('user-agent') ua?: string) {
    return this.authService.login(loginDto, ua);
  }

  @Post('google')
  @ApiOperation({ summary: 'Sign in with a Google ID token' })
  @OptionalUserAgent()
  google(@Body() dto: GoogleDto, @Headers('user-agent') ua?: string) {
    return this.authService.googleLogin(dto.idToken, ua);
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Rotate refresh token' })
  @OptionalUserAgent()
  refresh(@Body() dto: RefreshDto, @Headers('user-agent') ua?: string) {
    return this.authService.refresh(dto.refreshToken, ua);
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke the current refresh-token session' })
  logout(@CurrentUser() user: JwtPayload, @Body() dto: RefreshDto) {
    return this.authService.logout(dto.refreshToken, user.sub);
  }

  @Post('logout-all')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke all sessions for the current user' })
  logoutAll(@CurrentUser() user: JwtPayload) {
    return this.authService.logoutAll(user.sub);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Current user' })
  me(@CurrentUser() user: JwtPayload) {
    return this.authService.me(user.sub);
  }

  @Patch('google/relink')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Re-link the current account to a different Google identity',
  })
  relink(@CurrentUser() user: JwtPayload, @Body() dto: GoogleDto) {
    return this.authService.relinkGoogle(user.sub, dto.idToken);
  }

  @Patch('password')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Set or change the account password' })
  changePassword(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(
      user.sub,
      dto.currentPassword,
      dto.newPassword,
    );
  }
}

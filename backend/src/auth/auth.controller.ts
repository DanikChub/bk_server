import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import {
  ChangePasswordDto,
  CompletePasswordResetDto,
  AuthenticatorCodeDto,
  ContactEmailCodeDto,
  LoginDto,
  RegisterDto,
  RequestPasswordResetDto,
} from './auth.dto';
import {
  AllowPasswordChange,
  AuthRequest,
  Public,
  RequirePermissions,
} from './auth.guard';
import { AuthService } from './auth.service';
import {
  CurrentUserResponse,
  LoginResponse,
  PasswordChangedResponse,
  PermissionsResponse,
  RegisterResponse,
  SuccessResponse,
} from './auth.responses';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('login')
  @HttpCode(200)
  @Public()
  login(@Body() input: LoginDto, @Req() request: Request): Promise<LoginResponse> {
    return this.auth.login(input, request.ip ?? 'unknown');
  }

  @Post('forgot-password')
  @HttpCode(200)
  @Public()
  requestPasswordReset(@Body() input: RequestPasswordResetDto) {
    return this.auth.requestPasswordReset(input);
  }

  @Get('contact-email')
  contactEmailStatus(@Req() request: AuthRequest) {
    return this.auth.contactEmailStatus(request.principal);
  }

  @Post('contact-email/confirmation')
  @HttpCode(200)
  requestContactEmailConfirmation(@Req() request: AuthRequest) {
    return this.auth.requestContactEmailConfirmation(request.principal);
  }

  @Post('contact-email/confirm')
  @HttpCode(200)
  confirmContactEmail(@Body() input: ContactEmailCodeDto, @Req() request: AuthRequest) {
    return this.auth.confirmContactEmail(input.code, request.principal);
  }

  @Post('reset-password')
  @HttpCode(200)
  @Public()
  completePasswordReset(@Body() input: CompletePasswordResetDto) {
    return this.auth.completePasswordReset(input);
  }

  @Get('two-factor')
  twoFactorStatus(@Req() request: AuthRequest) {
    return this.auth.twoFactorStatus(request.principal);
  }

  @Post('two-factor/setup')
  @HttpCode(200)
  setupAuthenticator(@Req() request: AuthRequest) {
    return this.auth.setupAuthenticator(request.principal);
  }

  @Post('two-factor/enable')
  @HttpCode(200)
  enableAuthenticator(@Body() input: AuthenticatorCodeDto, @Req() request: AuthRequest) {
    return this.auth.enableAuthenticator(input.code, request.principal);
  }

  @Post('two-factor/disable')
  @HttpCode(200)
  disableAuthenticator(@Body() input: AuthenticatorCodeDto, @Req() request: AuthRequest) {
    return this.auth.disableAuthenticator(input.code, request.principal);
  }

  @Post('two-factor/recovery-codes')
  @HttpCode(200)
  regenerateRecoveryCodes(
    @Body() input: AuthenticatorCodeDto,
    @Req() request: AuthRequest,
  ) {
    return this.auth.regenerateRecoveryCodes(input.code, request.principal);
  }

  @Get('me')
  @AllowPasswordChange()
  me(@Req() request: AuthRequest): Promise<CurrentUserResponse> {
    return this.auth.me(request.principal);
  }

  @Get('permissions')
  permissions(@Req() request: AuthRequest): PermissionsResponse {
    return { permissions: request.principal.permissions };
  }

  @Post('register')
  @RequirePermissions('EmployeeManagement.Create')
  register(
    @Body() input: RegisterDto,
    @Req() request: AuthRequest,
  ): Promise<RegisterResponse> {
    return this.auth.register(input, request.principal);
  }

  @Post('logout')
  @HttpCode(200)
  @AllowPasswordChange()
  logout(@Req() request: AuthRequest): Promise<SuccessResponse> {
    return this.auth.logout(request.principal, request.sessionHash);
  }

  @Post('logout-all')
  @HttpCode(200)
  @AllowPasswordChange()
  logoutAll(@Req() request: AuthRequest): Promise<SuccessResponse> {
    return this.auth.logout(request.principal, request.sessionHash, true);
  }

  @Post('change-password')
  @HttpCode(200)
  @AllowPasswordChange()
  changePassword(
    @Body() input: ChangePasswordDto,
    @Req() request: AuthRequest,
  ): Promise<PasswordChangedResponse> {
    return this.auth.changePassword(input, request.principal);
  }
}

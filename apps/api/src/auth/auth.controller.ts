import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import {
  activateAccountSchema,
  changePasswordSchema,
  googleAccessRequestSchema,
  googleLoginSchema,
  loginSchema,
  requestEmailChangeSchema,
  requestPasswordResetSchema,
  resendActivationSchema,
  resetPasswordSchema,
  selectWorkspaceSchema,
  sendEmailOtpSchema,
  switchWorkspaceSchema,
  updateOwnProfileSchema,
  verifyEmailChangeSchema,
  verifyEmailOtpSchema,
  type ActivateAccountInput,
  type ChangePasswordInput,
  type GoogleAccessRequestInput,
  type GoogleLoginInput,
  type RequestEmailChangeInput,
  type RequestPasswordResetInput,
  type ResendActivationInput,
  type ResetPasswordInput,
  type SelectWorkspaceInput,
  type SendEmailOtpInput,
  type SwitchWorkspaceInput,
  type UpdateOwnProfileInput,
  type VerifyEmailOtpInput,
} from '@erp/shared';
import { z } from 'zod';
import { AuthUser, CurrentUser } from '../common/current-user';
import { ZodPipe } from '../common/zod.pipe';
import { AuthService } from './auth.service';
import { Public } from './public';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @SkipThrottle()
  @Get('health')
  health() {
    return { ok: true, status: 'up' };
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login')
  login(@Body(new ZodPipe(loginSchema)) body: { tenant?: string; email: string; password: string }) {
    return this.auth.login(body.email, body.password, body.tenant);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('email-otp/send')
  sendEmailOtp(@Body(new ZodPipe(sendEmailOtpSchema)) body: SendEmailOtpInput) {
    return this.auth.sendEmailOtp(body.email, body.tenant);
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @HttpCode(200)
  @Post('email-otp/verify')
  verifyEmailOtp(@Body(new ZodPipe(verifyEmailOtpSchema)) body: VerifyEmailOtpInput) {
    return this.auth.verifyEmailOtp(body.email, body.otp, body.tenant);
  }

  @Public()
  @SkipThrottle()
  @Get('google/config')
  getGoogleConfig() {
    return this.auth.getGoogleConfig();
  }

  @Public()
  @SkipThrottle()
  @Get('public-hotels')
  getPublicHotels() {
    return this.auth.getPublicHotels();
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(200)
  @Post('google')
  googleLogin(@Body(new ZodPipe(googleLoginSchema)) body: GoogleLoginInput) {
    return this.auth.googleLogin(body.idToken, body.tenant);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(200)
  @Post('select-workspace')
  selectWorkspace(@Body(new ZodPipe(selectWorkspaceSchema)) body: SelectWorkspaceInput) {
    return this.auth.selectWorkspace(body.selectionToken, body.tenantId, body.propertyId);
  }

  @Post('switch-workspace')
  switchWorkspace(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(switchWorkspaceSchema)) body: SwitchWorkspaceInput,
  ) {
    return this.auth.switchWorkspace(user, body.tenantId, body.propertyId);
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @HttpCode(200)
  @Post('google/request-access')
  requestGoogleStaffAccess(
    @Body(new ZodPipe(googleAccessRequestSchema)) body: GoogleAccessRequestInput,
  ) {
    return this.auth.requestGoogleStaffAccess(body.idToken, body.tenantId || body.tenant || '', body.note);
  }

  @Post('select-property')
  selectProperty(@CurrentUser() user: AuthUser, @Body(new ZodPipe(z.object({ propertyId: z.string().uuid() }))) body: { propertyId: string }) {
    return this.auth.selectProperty(user.id, user.tenantId, body.propertyId);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id, user.tenantId, user.propertyId);
  }

  @Patch('me')
  updateMyProfile(@CurrentUser() user: AuthUser, @Body(new ZodPipe(updateOwnProfileSchema)) body: UpdateOwnProfileInput) {
    return this.auth.updateOwnProfile(user.id, user.tenantId, user.propertyId, body);
  }

  @Throttle({ default: { limit: 3, ttl: 60 * 60_000 } })
  @Post('me/email-change')
  requestMyEmailChange(@CurrentUser() user: AuthUser, @Body(new ZodPipe(requestEmailChangeSchema)) body: RequestEmailChangeInput) {
    return this.auth.requestEmailChange(user.id, user.tenantId, user.propertyId, body);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @HttpCode(200)
  @Post('verify-email-change')
  verifyEmailChange(@Body(new ZodPipe(verifyEmailChangeSchema)) body: { token: string }) {
    return this.auth.verifyEmailChange(body.token);
  }

  @Throttle({ default: { limit: 3, ttl: 60 * 60_000 } })
  @Patch('me/password')
  changeMyPassword(@CurrentUser() user: AuthUser, @Body(new ZodPipe(changePasswordSchema)) body: ChangePasswordInput) {
    return this.auth.changeOwnPassword(user.id, user.tenantId, user.propertyId, body);
  }

  @Public()
  @Throttle({ default: { limit: 3, ttl: 60 * 60_000 } })
  @HttpCode(200)
  @Post('password-reset-request')
  requestPasswordReset(@Body(new ZodPipe(requestPasswordResetSchema)) body: RequestPasswordResetInput) {
    return this.auth.requestPasswordReset(body);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @HttpCode(200)
  @Post('password-reset')
  resetPassword(@Body(new ZodPipe(resetPasswordSchema)) body: ResetPasswordInput) {
    return this.auth.resetPassword(body);
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60 * 60_000 } })
  @HttpCode(200)
  @Post('activate-account')
  activateAccount(@Body(new ZodPipe(activateAccountSchema)) body: ActivateAccountInput) {
    return this.auth.activateAccount(body);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60 * 60_000 } })
  @HttpCode(200)
  @Post('activation-email-resend')
  resendActivationEmail(@Body(new ZodPipe(resendActivationSchema)) body: ResendActivationInput) {
    return this.auth.resendActivationEmail(body);
  }

  @HttpCode(200)
  @Post('password-setup/skip')
  skipPasswordSetup(@CurrentUser() user: AuthUser) {
    return this.auth.skipPasswordSetup(user.id, user.tenantId);
  }
}

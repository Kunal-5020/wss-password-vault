import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Ip,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ZkVaultAuthSchema,
  ZkVaultBlobInputSchema,
  ZkVaultGoogleAuthSchema,
  ZkVaultProfileUpdateSchema,
  ZkVaultScanImageSchema,
  ZkVaultSuggestionSchema,
  ZkVaultTelemetrySchema,
  type ZkVaultAuthInput,
  type ZkVaultBlobInput,
  type ZkVaultGoogleAuthInput,
  type ZkVaultProfileUpdateInput,
  type ZkVaultScanImageInput,
  type ZkVaultSuggestionInput,
  type ZkVaultTelemetryInput,
} from '@wss-vault/contracts';
import { renderAdminDashboardHtml } from './admin-dashboard';
import { ZkVaultService, ZodPipe } from './zk-vault.service';

@Controller('zk-vault')
export class ZkVaultController {
  constructor(private readonly service: ZkVaultService) {}

  private auth(header?: string): string {
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException('Bearer token required');
    return this.service.verifyToken(header.slice(7).trim());
  }

  @Post('register')
  register(@Body(new ZodPipe(ZkVaultAuthSchema)) body: ZkVaultAuthInput, @Ip() ip: string) {
    return this.service.register(body, ip);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body(new ZodPipe(ZkVaultAuthSchema)) body: ZkVaultAuthInput, @Ip() ip: string) {
    return this.service.login(body, ip);
  }

  @Post('oauth/google')
  @HttpCode(HttpStatus.OK)
  googleLogin(
    @Body(new ZodPipe(ZkVaultGoogleAuthSchema)) body: ZkVaultGoogleAuthInput,
    @Ip() ip: string,
  ) {
    return this.service.loginWithGoogle(body, ip);
  }

  @Get('profile')
  getProfile(@Headers('authorization') h?: string) {
    return this.service.getProfile(this.auth(h));
  }

  @Patch('profile')
  updateProfile(
    @Headers('authorization') h: string | undefined,
    @Body(new ZodPipe(ZkVaultProfileUpdateSchema)) body: ZkVaultProfileUpdateInput,
  ) {
    return this.service.updateProfile(this.auth(h), body);
  }

  @Delete('account')
  deleteAccount(@Headers('authorization') h?: string) {
    return this.service.deleteAccount(this.auth(h));
  }

  @Get('blobs')
  list(@Headers('authorization') h?: string) {
    return this.service.listBlobs(this.auth(h));
  }

  @Post('blobs')
  create(
    @Headers('authorization') h: string | undefined,
    @Body(new ZodPipe(ZkVaultBlobInputSchema)) body: ZkVaultBlobInput,
  ) {
    return this.service.createBlob(this.auth(h), body);
  }

  @Put('blobs/:id')
  update(
    @Headers('authorization') h: string | undefined,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ZkVaultBlobInputSchema)) body: ZkVaultBlobInput,
  ) {
    return this.service.updateBlob(this.auth(h), id, body);
  }

  @Delete('blobs/:id')
  remove(
    @Headers('authorization') h: string | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.deleteBlob(this.auth(h), id);
  }

  @Post('telemetry')
  @HttpCode(HttpStatus.ACCEPTED)
  telemetry(
    @Body(new ZodPipe(ZkVaultTelemetrySchema)) body: ZkVaultTelemetryInput,
    @Ip() ip: string,
  ) {
    return this.service.recordTelemetry(body, ip);
  }

  @Get('breach-range/:prefix5')
  breachRange(@Param('prefix5') prefix5: string, @Ip() ip: string) {
    return this.service.fetchBreachRange(prefix5, ip);
  }

  @Post('scan-credential')
  @HttpCode(HttpStatus.OK)
  scanCredential(
    @Body(new ZodPipe(ZkVaultScanImageSchema)) body: ZkVaultScanImageInput,
    @Ip() ip: string,
  ) {
    return this.service.scanCredentialImage(body, ip);
  }

  @Post('suggestions')
  @HttpCode(HttpStatus.CREATED)
  submitSuggestion(
    @Body(new ZodPipe(ZkVaultSuggestionSchema)) body: ZkVaultSuggestionInput,
    @Ip() ip: string,
  ) {
    return this.service.submitSuggestion(body, ip);
  }

  @Get('admin')
  @Header('Content-Type', 'text/html; charset=utf-8')
  adminDashboard() {
    return renderAdminDashboardHtml(this.service.getConfiguredAdminEmail());
  }

  @Get('admin/stats')
  adminStats(@Headers('authorization') h?: string) {
    return this.service.getAdminStats(this.auth(h));
  }
}

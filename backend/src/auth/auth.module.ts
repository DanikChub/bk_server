import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { IdentitySettingsService } from './identity-settings.service';

@Module({
  imports: [DatabaseModule],
  controllers: [AuthController],
  providers: [AuthService, IdentitySettingsService],
  exports: [AuthService, IdentitySettingsService],
})
export class AuthModule {}

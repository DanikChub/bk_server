import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { CustomersController } from './customers.controller';
import { CustomerUserProfilesCompatibilityController } from './customer-user-profiles.controller';
import {
  CustomerEditorRegionsController,
  CustomerEditorSpecialistsController,
} from './customer-editor-directories.controller';
import { CustomersService } from './customers.service';
import { TenantProfilesController } from './tenant-profiles.controller';
import { TenantProfilesService } from './tenant-profiles.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [
    CustomersController,
    CustomerUserProfilesCompatibilityController,
    CustomerEditorRegionsController,
    CustomerEditorSpecialistsController,
    TenantProfilesController,
  ],
  providers: [CustomersService, TenantProfilesService],
  exports: [CustomersService],
})
export class CustomersModule {}

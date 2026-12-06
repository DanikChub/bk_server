import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { EmployeesController } from './employees.controller';
import { EmployeesService } from './employees.service';
import { LegacyEmployeeAvatarController } from './legacy-employee-avatar.controller';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [EmployeesController, LegacyEmployeeAvatarController],
  providers: [EmployeesService],
  exports: [EmployeesService],
})
export class EmployeesModule {}

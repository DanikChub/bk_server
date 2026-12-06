import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module';
import { ContractsModule } from '../contracts/contracts.module';
import { TicketsModule } from '../tickets/tickets.module';
import { UsersModule } from '../users/users.module';
import { EmployeesModule } from '../employees/employees.module';
import { DatabaseModule } from '../database/database.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [
    DatabaseModule,
    TicketsModule,
    ContractsModule,
    CustomersModule,
    UsersModule,
    EmployeesModule,
  ],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}

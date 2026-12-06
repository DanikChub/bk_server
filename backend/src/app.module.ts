import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DatabaseService } from './database/database.service';
import { AuthGuard, Public } from './auth/auth.guard';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './auth/auth.module';
import { AccessModule } from './access/access.module';
import { CustomersModule } from './customers/customers.module';
import { ContractsModule } from './contracts/contracts.module';
import { UsersModule } from './users/users.module';
import { EmployeesModule } from './employees/employees.module';
import { TicketsModule } from './tickets/tickets.module';
import { PortalModule } from './portal/portal.module';
import { ContentModule } from './content/content.module';
import { ExternalResourceModule } from './external-resource/external-resource.module';
import { CalendarsModule } from './calendars/calendar.module';
import { EventsModule } from './events/events.module';
import { TagsModule } from './tags/tags.module';
import { NotificationsModule } from './notifications/notifications.module';
import { StoriesModule } from './stories/stories.module';
import { ReportsModule } from './reports/reports.module';
import { AnswerTemplatesModule } from './templates/answer-templates.module';
import { OidcModule } from './oidc/oidc.module';

@Controller('health')
class HealthController {
  constructor(private readonly db: DatabaseService) {}

  @Get()
  @Public()
  async health() {
    try {
      await this.db.assertReady();
      return { status: 'ok', database: 'up' };
    } catch {
      throw new ServiceUnavailableException({ status: 'unavailable', database: 'down' });
    }
  }
}

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    AccessModule,
    CustomersModule,
    ContractsModule,
    UsersModule,
    EmployeesModule,
    TicketsModule,
    PortalModule,
    ContentModule,
    ExternalResourceModule,
    CalendarsModule,
    EventsModule,
    TagsModule,
    NotificationsModule,
    StoriesModule,
    ReportsModule,
    AnswerTemplatesModule,
    OidcModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}

import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { CalendarsModule } from '../calendars/calendar.module';
import { TicketsController } from './tickets.controller';
import { TicketStatusController } from './ticket-status.controller';
import { TicketFilesService } from './ticket-files.service';
import { TicketPdfService } from './ticket-pdf.service';
import { TicketsService } from './tickets.service';
import { TicketSpentHistoryService } from './spent-history.service';

@Module({
  imports: [DatabaseModule, CalendarsModule],
  controllers: [TicketsController, TicketStatusController],
  providers: [
    TicketsService,
    TicketFilesService,
    TicketPdfService,
    TicketSpentHistoryService,
  ],
  exports: [TicketsService],
})
export class TicketsModule {}

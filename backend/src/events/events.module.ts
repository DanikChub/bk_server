import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { TicketsModule } from '../tickets/tickets.module';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';

@Module({
  imports: [DatabaseModule, TicketsModule],
  controllers: [EventsController],
  providers: [EventsService],
})
export class EventsModule {}

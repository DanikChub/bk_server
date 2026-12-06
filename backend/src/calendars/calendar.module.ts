import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { WorkCalendarService } from '../tickets/work-calendar.service';
import { CalendarController } from './calendar.controller';

@Module({
  imports: [DatabaseModule],
  controllers: [CalendarController],
  providers: [WorkCalendarService],
  exports: [WorkCalendarService],
})
export class CalendarsModule {}

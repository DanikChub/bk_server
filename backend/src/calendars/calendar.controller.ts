import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { RequirePermissions } from '../auth/auth.guard';
import { CalendarDateRangeQueryDto } from './calendar.dto';
import { WorkCalendarService } from '../tickets/work-calendar.service';

@Controller('calendars')
export class CalendarController {
  constructor(private readonly calendars: WorkCalendarService) {}

  @Get('count-days')
  @RequirePermissions('Calendar.Get')
  countDays(@Query() query: CalendarDateRangeQueryDto) {
    const input = plainToInstance(CalendarDateRangeQueryDto, query);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректный период календаря.');
    }
    return this.calendars.countDays(new Date(input.startDate), new Date(input.endDate));
  }

  @Get('holidays')
  holidays(@Query() query: CalendarDateRangeQueryDto) {
    const input = plainToInstance(CalendarDateRangeQueryDto, query);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректный период календаря.');
    }
    return this.calendars
      .holidays(new Date(input.startDate), new Date(input.endDate))
      .then((dates) => dates.map((date) => new Date(`${date}T00:00:00.000Z`)));
  }
}

import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

type WorkCalendar = { holidays: string[]; workDays: string[] };

export interface WorkCalendarDayCounts {
  countWeekends: number;
  countWorkdays: number;
  countHolidays: number;
  countDays: number;
}
type ProductionDay = {
  date?: string;
  Date?: string;
  working_hours?: number;
  workingHours?: number;
  WorkingHours?: number;
};

@Injectable()
export class WorkCalendarService {
  private readonly inFlight = new Map<number, Promise<WorkCalendar>>();

  constructor(private readonly database: DatabaseService) {}

  async holidays(start: Date, end: Date): Promise<string[]> {
    // The legacy service resolves the calendar from the start year and filters
    // the requested interval against that year's holiday list.
    const calendar = await this.year(start.getUTCFullYear(), start);
    const from = start.toISOString().slice(0, 10);
    const to = end.toISOString().slice(0, 10);
    return calendar.holidays.filter((date) => date >= from && date <= to);
  }

  async countDays(start: Date, end: Date): Promise<WorkCalendarDayCounts> {
    const calendar = await this.year(start.getUTCFullYear(), start);
    const from = start.toISOString().slice(0, 10);
    const to = end.toISOString().slice(0, 10);
    const holidays = calendar.holidays.filter((date) => date >= from && date <= to);
    const workDays = calendar.workDays.filter((date) => date >= from && date <= to);
    const weekendHolidays = holidays.filter((date) => {
      const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
      return weekday === 0 || weekday === 6;
    });

    return {
      countWeekends: weekendHolidays.length,
      countWorkdays: workDays.length,
      countHolidays: holidays.length - weekendHolidays.length,
      countDays: this.roundToEven((end.getTime() - start.getTime()) / 86_400_000 + 1),
    };
  }

  private async year(year: number, startDate: Date): Promise<WorkCalendar> {
    const current = this.inFlight.get(year);
    if (current) return current;
    const loading = this.loadYear(year, startDate);
    this.inFlight.set(year, loading);
    try {
      return await loading;
    } finally {
      if (this.inFlight.get(year) === loading) this.inFlight.delete(year);
    }
  }

  private async loadYear(year: number, startDate: Date): Promise<WorkCalendar> {
    const provider = process.env.WORK_CALENDAR_PROVIDER || 'production-calendar';
    if (provider !== 'production-calendar' && provider !== 'isdayoff') {
      throw new ServiceUnavailableException(
        'Неизвестный провайдер производственного календаря.',
      );
    }
    const key =
      provider === 'isdayoff' ? `WorkCalendar_isdayoff_${year}` : `WorkCalendar_${year}`;
    const cached = await this.database.query<{ value: WorkCalendar }>(
      `SELECT value FROM backend.work_calendar_cache WHERE key=$1 AND expires_at>now()`,
      [key],
    );
    if (cached.rows[0]) {
      const value = cached.rows[0].value as WorkCalendar & {
        Holidays?: string[];
        WorkDays?: string[];
      };
      const holidays = value.holidays ?? value.Holidays;
      const workDays = value.workDays ?? value.WorkDays;
      if (!Array.isArray(holidays) || !Array.isArray(workDays)) {
        throw new BadGatewayException(
          'Некорректный сохранённый производственный календарь.',
        );
      }
      return {
        holidays: holidays.map((date) => this.dateOnly(date)),
        workDays: workDays.map((date) => this.dateOnly(date)),
      };
    }

    const value =
      provider === 'isdayoff'
        ? await this.loadIsDayOffCalendar(year)
        : await this.loadProductionCalendar(year);
    const remainingYearMilliseconds = Date.UTC(year + 1, 0, 1) - startDate.getTime();
    const expires = new Date(Date.now() + remainingYearMilliseconds);
    await this.database.query(
      `INSERT INTO backend.work_calendar_cache(key,value,expires_at) VALUES($1,$2::jsonb,$3) ON CONFLICT(key) DO UPDATE SET value=excluded.value,expires_at=excluded.expires_at`,
      [key, JSON.stringify(value), expires],
    );
    return value;
  }

  private async loadIsDayOffCalendar(year: number): Promise<WorkCalendar> {
    let data: string;
    try {
      const response = await fetch(`https://isdayoff.ru/api/getdata?year=${year}&cc=ru`, {
        signal: AbortSignal.timeout(15_000),
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('Calendar request failed.');
      data = (await response.text()).trim();
    } catch {
      throw new BadGatewayException('Производственный календарь недоступен.');
    }

    const firstDay = Date.UTC(year, 0, 1);
    const dayMilliseconds = 86_400_000;
    const yearLength = (Date.UTC(year + 1, 0, 1) - firstDay) / dayMilliseconds;
    if (data.length !== yearLength || !/^[01]+$/.test(data)) {
      throw new BadGatewayException('Некорректный ответ производственного календаря.');
    }

    const holidays: string[] = [];
    const workDays: string[] = [];
    for (let index = 0; index < data.length; index++) {
      const date = new Date(firstDay + index * dayMilliseconds)
        .toISOString()
        .slice(0, 10);
      (data[index] === '0' ? workDays : holidays).push(date);
    }
    return { holidays, workDays };
  }

  private async loadProductionCalendar(year: number): Promise<WorkCalendar> {
    const token = process.env.WORK_CALENDAR_TOKEN;
    if (!token)
      throw new ServiceUnavailableException('Производственный календарь не настроен.');
    let response: Response;
    try {
      response = await fetch(
        `https://production-calendar.ru/get-period/${encodeURIComponent(token)}/ru/${year}/json`,
        { signal: AbortSignal.timeout(30_000), cache: 'no-store' },
      );
    } catch {
      throw new BadGatewayException('Производственный календарь недоступен.');
    }
    if (!response.ok)
      throw new BadGatewayException('Производственный календарь недоступен.');

    let payload: { days?: ProductionDay[]; Days?: ProductionDay[] };
    try {
      payload = (await response.json()) as typeof payload;
    } catch {
      throw new BadGatewayException('Некорректный ответ производственного календаря.');
    }
    const days = payload.days ?? payload.Days;
    if (!Array.isArray(days))
      throw new BadGatewayException('Некорректный ответ производственного календаря.');
    const holidays: string[] = [];
    const workDays: string[] = [];
    for (const day of days) {
      const rawDate = day.date ?? day.Date;
      const hours = Number(day.working_hours ?? day.workingHours ?? day.WorkingHours);
      if (typeof rawDate !== 'string' || !Number.isFinite(hours)) {
        throw new BadGatewayException('Некорректный ответ производственного календаря.');
      }
      const date = this.dateOnly(rawDate);
      (hours > 0 ? workDays : holidays).push(date);
    }

    return { holidays, workDays };
  }

  private dateOnly(input: string): string {
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(input);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
    const legacy = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(input);
    if (legacy) return `${legacy[3]}-${legacy[2]}-${legacy[1]}`;
    throw new BadGatewayException('Некорректный ответ производственного календаря.');
  }

  private roundToEven(value: number): number {
    const lower = Math.floor(value);
    const fraction = value - lower;
    if (fraction < 0.5) return lower;
    if (fraction > 0.5) return lower + 1;
    return lower % 2 === 0 ? lower : lower + 1;
  }
}

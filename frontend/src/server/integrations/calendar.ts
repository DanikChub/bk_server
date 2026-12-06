import 'server-only';
import { assert } from '../errors';
import { one, rows } from '../db';
type CalendarDay={date:string;workingHours:number};
const cache=new Map<string,{expires:number;promise:Promise<CalendarDay[]>}>();
function parseDate(input:string):string {
  const [day,month,year]=input.split('.');
  assert(day && month && year,502,'Неожиданный формат производственного календаря');return `${year}-${month}-${day}`;
}
async function yearCalendar(year: number, startDate: Date): Promise<CalendarDay[]> {
  const provider = process.env.WORK_CALENDAR_PROVIDER ?? 'production-calendar';
  assert(
    ['production-calendar', 'isdayoff'].includes(provider),
    503,
    'Неизвестный провайдер производственного календаря',
  );
  const key = `${provider}:${year}`;
  const saved = cache.get(key);
  if (saved && saved.expires > Date.now()) return saved.promise;
  if (saved) cache.delete(key);

  const promise = (async () => {
    const stored = await one<{ Value: CalendarDay[]; ExpiresAt: string | Date }>(
      `SELECT "Value","ExpiresAt" FROM "NextCache" WHERE "Key"=$1 AND "ExpiresAt">now()`,
      [key],
    );
    if (stored) {
      const cached = stored.Value;
      cache.set(key, {
        expires: new Date(stored.ExpiresAt).getTime(),
        promise: Promise.resolve(cached),
      });
      return cached;
    }

    let parsed: CalendarDay[];
    if (provider === 'isdayoff') {
      // This adapter supplies working dates, not an hourly labour-accounting calendar.
      const response = await fetch(
        `https://isdayoff.ru/api/getdata?year=${year}&cc=ru`,
        { signal: AbortSignal.timeout(15_000), cache: 'no-store' },
      );
      assert(response.ok, 502, 'Производственный календарь недоступен');
      const data = (await response.text()).trim();
      const firstDay = Date.UTC(year, 0, 1);
      const yearLength = (Date.UTC(year + 1, 0, 1) - firstDay) / 86_400_000;
      assert(
        data.length === yearLength && /^[01]+$/.test(data),
        502,
        'Некорректный ответ производственного календаря',
      );
      parsed = Array.from(data, (value, index) => ({
        date: new Date(firstDay + index * 86_400_000).toISOString().slice(0, 10),
        workingHours: value === '0' ? 8 : 0,
      }));
    } else {
      const token = process.env.WORK_CALENDAR_TOKEN;
      assert(token, 503, 'Производственный календарь не настроен');
      const url = `https://production-calendar.ru/get-period/${encodeURIComponent(token)}/ru/${year}/json`;
      const response = await fetch(url, {
        signal: AbortSignal.timeout(30_000),
        cache: 'no-store',
      });
      assert(response.ok, 502, 'Производственный календарь недоступен');
      const result = await response.json();
      const days = result.days ?? result.Days;
      assert(Array.isArray(days), 502, 'Некорректный ответ производственного календаря');
      parsed = days.map((day: Record<string, unknown>) => ({
        date: parseDate(String(day.date ?? day.Date)),
        workingHours: Number(day.working_hours ?? day.workingHours ?? day.WorkingHours),
      }));
      assert(
        parsed.every((day) => Number.isFinite(day.workingHours)),
        502,
        'Некорректные рабочие часы календаря',
      );
    }

    const expiresAt =
      Date.now() + (Date.UTC(year + 1, 0, 1) - startDate.getTime());
    const expires = new Date(expiresAt);
    await rows(
      `INSERT INTO "NextCache"("Key","Value","ExpiresAt") VALUES($1,$2,$3)
       ON CONFLICT("Key") DO UPDATE SET "Value"=excluded."Value","ExpiresAt"=excluded."ExpiresAt"`,
      [key, JSON.stringify(parsed), expires],
    );
    cache.set(key, { expires: expiresAt, promise: Promise.resolve(parsed) });
    return parsed;
  })();

  cache.set(key, { expires: Number.POSITIVE_INFINITY, promise });
  try {
    return await promise;
  } catch (error) {
    if (cache.get(key)?.promise === promise) cache.delete(key);
    throw error;
  }
}

export async function productionCalendar(start: string, end: string) {
  const first = new Date(start);
  const last = new Date(end);
  assert(
    Number.isFinite(first.getTime()) && Number.isFinite(last.getTime()) && last >= first,
    400,
    'Некорректный период',
  );
  const days = await yearCalendar(first.getUTCFullYear(), first);
  const from = first.toISOString().slice(0, 10);
  const to = last.toISOString().slice(0, 10);
  const period = days.filter((day) => day.date >= from && day.date <= to);
  const holidays = period.filter((day) => day.workingHours === 0).map((day) => day.date);
  const weekends = holidays.filter((date) =>
    [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay()),
  );

  return {
    holidays,
    countHolidays: holidays.length - weekends.length,
    countWeekends: weekends.length,
    countWorkdays: period.filter((day) => day.workingHours > 0).length,
    countDays: Math.floor((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1,
  };
}

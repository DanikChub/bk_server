import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseService } from '../src/database/database.service';
import { WorkCalendarService } from '../src/tickets/work-calendar.service';

function calendarService(value: { holidays: string[]; workDays: string[] }) {
  const database = {
    query: async () => ({ rows: [{ value }] }),
  } as unknown as DatabaseService;
  return new WorkCalendarService(database);
}

test('work calendar day counts match legacy weekday, weekend and working-day buckets', async () => {
  const service = calendarService({
    holidays: ['2026-01-01', '2026-01-03'],
    workDays: ['2026-01-02', '2026-01-10'],
  });

  assert.deepEqual(
    await service.countDays(
      new Date('2026-01-01T00:00:00.000Z'),
      new Date('2026-01-03T00:00:00.000Z'),
    ),
    {
      countWeekends: 1,
      countWorkdays: 1,
      countHolidays: 1,
      countDays: 3,
    },
  );
});

test('work calendar inclusive day count uses .NET midpoint-to-even conversion', async () => {
  const service = calendarService({ holidays: [], workDays: [] });

  const result = await service.countDays(
    new Date('2026-01-01T12:00:00.000Z'),
    new Date('2026-01-02T00:00:00.000Z'),
  );

  assert.equal(result.countDays, 2);
});

test('calendar periods crossing New Year load and filter only the start-year calendar like legacy', async () => {
  const requestedKeys: string[] = [];
  const database = {
    query: async (_statement: string, parameters: unknown[]) => {
      requestedKeys.push(String(parameters[0]));
      return {
        rows: [
          {
            value: {
              holidays: ['2026-12-31'],
              workDays: [],
            },
          },
        ],
      };
    },
  } as unknown as DatabaseService;
  const service = new WorkCalendarService(database);

  const result = await service.countDays(
    new Date('2026-12-31T00:00:00.000Z'),
    new Date('2027-01-02T00:00:00.000Z'),
  );

  assert.deepEqual(requestedKeys, ['WorkCalendar_2026']);
  assert.deepEqual(result, {
    countWeekends: 0,
    countWorkdays: 0,
    countHolidays: 1,
    countDays: 3,
  });
});

test('work calendar cache expiration adds the start-date to next-year interval to now', async () => {
  let expiresAt: Date | undefined;
  const database = {
    query: async (statement: string, parameters: unknown[]) => {
      if (statement.startsWith('SELECT')) return { rows: [] };
      expiresAt = parameters[2] as Date;
      return { rows: [] };
    },
  } as unknown as DatabaseService;
  const service = new WorkCalendarService(database);
  const originalFetch = globalThis.fetch;
  const previousToken = process.env.WORK_CALENDAR_TOKEN;
  process.env.WORK_CALENDAR_TOKEN = 'calendar-unit-test-token';
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ days: [{ date: '01.01.2026', working_hours: 0 }] }));

  try {
    const startDate = new Date('2026-01-01T00:00:00.000Z');
    const beforeRequest = Date.now();
    await service.holidays(startDate, new Date('2026-01-01T00:00:00.000Z'));
    const afterRequest = Date.now();
    const legacyInterval = Date.UTC(2027, 0, 1) - startDate.getTime();

    assert.ok(expiresAt);
    assert.ok(expiresAt.getTime() >= beforeRequest + legacyInterval);
    assert.ok(expiresAt.getTime() <= afterRequest + legacyInterval);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousToken === undefined) delete process.env.WORK_CALENDAR_TOKEN;
    else process.env.WORK_CALENDAR_TOKEN = previousToken;
  }
});

test('isdayoff supplies working dates without a subscription and caches by provider', async (context) => {
  const provider = process.env.WORK_CALENDAR_PROVIDER;
  process.env.WORK_CALENDAR_PROVIDER = 'isdayoff';
  context.after(() => {
    if (provider === undefined) delete process.env.WORK_CALENDAR_PROVIDER;
    else process.env.WORK_CALENDAR_PROVIDER = provider;
  });

  const requestedKeys: string[] = [];
  const database = {
    query: async (_statement: string, parameters: unknown[]) => {
      requestedKeys.push(String(parameters[0]));
      return { rows: [] };
    },
  } as unknown as DatabaseService;
  const fetch = context.mock.method(
    globalThis,
    'fetch',
    async (_request: string | URL | Request) => new Response('100' + '0'.repeat(363)),
  );
  const service = new WorkCalendarService(database);
  const firstDay = new Date('2024-01-01T00:00:00Z');
  const thirdDay = new Date('2024-01-03T00:00:00Z');

  assert.deepEqual(await service.holidays(firstDay, thirdDay), ['2024-01-01']);
  assert.deepEqual(requestedKeys, [
    'WorkCalendar_isdayoff_2024',
    'WorkCalendar_isdayoff_2024',
  ]);
  assert.equal(
    fetch.mock.calls[0]?.arguments[0],
    'https://isdayoff.ru/api/getdata?year=2024&cc=ru',
  );
});

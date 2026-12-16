import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Principal } from '../src/auth/auth.types';
import { DatabaseService, SqlClient } from '../src/database/database.service';
import { TicketsService } from '../src/tickets/tickets.service';
import { CreateEventRangeDto } from '../src/events/events.dto';
import { EventsService } from '../src/events/events.service';

const principal = (permissions: string[]): Principal => ({
  id: '00000000-0000-4000-8000-000000000001',
  tenantId: null,
  userName: 'calendar-admin',
  email: 'calendar-admin@example.test',
  name: null,
  surname: null,
  phoneNumber: null,
  roles: [],
  permissions,
  mustChangePassword: false,
});

function range(startDate: string, endDate: string): CreateEventRangeDto {
  return {
    title: 'Периодическое событие',
    description: 'Проверка календарного диапазона',
    startDate,
    endDate,
  };
}

type MockQuery = (
  statement: string,
  values?: unknown[],
) => Promise<{ rows: Record<string, unknown>[] }>;

function serviceWithQuery(query: MockQuery) {
  const database = {
    query,
    transaction: async <T>(work: (transaction: SqlClient) => Promise<T>) =>
      work({ query } as unknown as SqlClient),
  } as unknown as DatabaseService;
  return new EventsService(database, {} as TicketsService);
}

test('period event listing matches the legacy authenticated-only permission boundary', async () => {
  let statement = '';
  let parameters: unknown[] = [];
  const rows = [{ Id: 'tenant-event' }];
  const service = serviceWithQuery(async (sql, values = []) => {
    statement = sql;
    parameters = values;
    return { rows };
  });
  const actor = { ...principal([]), tenantId: '00000000-0000-4000-8000-000000000002' };

  const result = await service.list(
    {
      start: '2026-12-01T00:00:00.000Z',
      end: '2027-01-01T00:00:00.000Z',
    },
    actor,
  );

  assert.deepEqual(result, rows);
  assert.match(statement, /"TenantId" IS NOT DISTINCT FROM \$1::uuid/);
  assert.deepEqual(parameters, [
    actor.tenantId,
    new Date('2026-12-01T00:00:00.000Z'),
    new Date('2027-01-01T00:00:00.000Z'),
  ]);
});

test('ticket-linked event listing still requires Event.Get', async () => {
  let queryAttempted = false;
  const service = serviceWithQuery(async () => {
    queryAttempted = true;
    return { rows: [] };
  });

  await assert.rejects(
    service.list({ ticketId: '165593' }, principal([])),
    ForbiddenException,
  );
  assert.equal(queryAttempted, false);
});

test('event range inserts all inclusive dates with one statement and one permission check', async () => {
  let statement = '';
  let parameters: unknown[] = [];
  const service = serviceWithQuery(async (sql, values = []) => {
    statement = sql;
    parameters = values;
    return { rows: [{ Id: 'first' }, { Id: 'second' }, { Id: 'third' }] };
  });
  const start = new Date('2026-09-24T12:00:00.000Z');
  const end = new Date('2026-09-26T12:00:00.000Z');

  const created = await service.createRange(
    range(start.toISOString(), end.toISOString()),
    principal(['Calendar.Create']),
  );

  assert.equal(created.length, 3);
  assert.match(statement, /^INSERT INTO public\."Events"/);
  assert.equal((statement.match(/\), \(/g) ?? []).length, 2);
  assert.equal(parameters.length, 27);
  assert.deepEqual(
    [parameters[5], parameters[14], parameters[23]].map((value) =>
      (value as Date).toISOString(),
    ),
    ['2026-09-24T00:00:00.000Z', '2026-09-25T00:00:00.000Z', '2026-09-26T00:00:00.000Z'],
  );
});

test('group calendar range validates each unique recipient before inserting events', async () => {
  const first = '00000000-0000-4000-8000-000000000002';
  const second = '00000000-0000-4000-8000-000000000003';
  const operations: unknown[][] = [];
  const service = serviceWithQuery(async (sql, values = []) => {
    if (sql.startsWith('SELECT')) {
      operations.push(['validate', values[0]]);
      return { rows: [{ Id: values[0] }] };
    }
    operations.push(['insert', values[4], values[13]]);
    return { rows: [{ TenantId: values[4] }, { TenantId: values[13] }] };
  });
  const input = {
    ...range('2026-09-24', '2026-09-25'),
    tenantIds: [first, second, first],
  };
  const result = await service.createRange(input, principal(['Calendar.Create']));
  assert.equal(result.length, 4);
  assert.deepEqual(operations, [
    ['validate', first], ['validate', second],
    ['insert', first, first], ['insert', second, second],
  ]);
  await assert.rejects(
    service.createRange(input, { ...principal(['Calendar.Create']), tenantId: first }),
    ForbiddenException,
  );
  assert.equal(operations.length, 4);
});

test('event range requires Calendar.Create before inserting standalone events', async () => {
  let insertAttempted = false;
  const service = serviceWithQuery(async () => {
    insertAttempted = true;
    return { rows: [] };
  });

  await assert.rejects(
    service.createRange(
      range('2026-09-24T12:00:00.000Z', '2026-09-26T12:00:00.000Z'),
      principal([]),
    ),
    ForbiddenException,
  );
  assert.equal(insertAttempted, false);
});

test('event range rejects reversed and overlong periods before opening a transaction', async () => {
  const service = serviceWithQuery(async () => ({ rows: [] }));
  const actor = principal(['Calendar.Create']);

  await assert.rejects(
    service.createRange(
      range('2026-09-26T12:00:00.000Z', '2026-09-24T12:00:00.000Z'),
      actor,
    ),
    BadRequestException,
  );
  await assert.rejects(
    service.createRange(
      range('2026-09-24T12:00:00.000Z', '2027-09-25T12:00:00.000Z'),
      actor,
    ),
    BadRequestException,
  );
});

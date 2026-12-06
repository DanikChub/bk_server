import assert from 'node:assert/strict';
import test from 'node:test';
import { birthdayCsv, projectUserBirthdays } from '../src/views/backend/model/user-birthdays.ts';

test('birthday projection accepts the legacy DTO shape and sorts month/day descending', () => {
  const rows = projectUserBirthdays([
    { Id: 'feb', TenantId: 'tenant', DateOfBirthDay: '1991-02-03T00:00:00.000Z', LastName: 'Б', FirstName: 'Борис', TenantProfileDisplayName: 'Компания Б' },
    { Id: 'dec', TenantId: 'tenant', DateOfBirthDay: '1984-12-30T00:00:00.000Z', LastName: 'А', FirstName: 'Анна', TenantProfileDisplayName: 'Компания А' },
  ], 2026);
  assert.deepEqual(rows.map(row => row.id), ['dec', 'feb']);
  assert.equal(rows[0].date, '30.12.1984');
  assert.equal(rows[0].dateTitle, 'Среда, 30 декабря 2026 г.');
  assert.equal(rows[0].fullName, 'А Анна');
  assert.equal(rows[0].href, '/customers/tenant/users/dec');
});

test('birthday projection clamps leap day in a non-leap display year and skips invalid rows', () => {
  const rows = projectUserBirthdays([
    { id: 'leap', tenantId: 'tenant', dateOfBirthDay: '2000-02-29T00:00:00.000Z' },
    { id: 'bad', dateOfBirthDay: 'not-a-date' },
  ], 2025);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].dateTitle, 'Пятница, 28 февраля 2025 г.');
});

test('birthday CSV is Excel-friendly and neutralizes formula-leading fields', () => {
  const rows = projectUserBirthdays([
    { Id: 'u', TenantId: 't', DateOfBirthDay: '1990-04-15T00:00:00.000Z', LastName: '=2+2', FirstName: 'Иван', TenantProfileDisplayName: 'Компания' },
  ], 2026);
  const csv = birthdayCsv(rows);
  assert.ok(csv.startsWith('\uFEFF"Дата рождения";'));
  assert.ok(csv.includes("'=2+2 Иван"));
  assert.ok(csv.includes('15.04.1990'));
});

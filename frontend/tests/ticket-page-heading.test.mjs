import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadModel } from './helpers/load-model.mjs';

const { employeeTicketModelTab, employeeTicketTabs, employeeTicketTabQuery, ticketPageHeading, ticketStatusIconFile } = loadModel(
  fileURLToPath(new URL('../src/widgets/tickets-list/model/query.ts', import.meta.url)),
);

test('staff ticket heading follows the selected Figma category and filtered result count', () => {
  assert.equal(ticketPageHeading('Новые', 13), 'Новые (13)');
  assert.equal(ticketPageHeading('Мои заявки', 4), 'Мои заявки (4)');
  assert.equal(ticketPageHeading('Избранное', 0), 'Избранное (0)');
  assert.equal(ticketPageHeading('В работе', undefined), 'В работе (…)');
});

test('staff ticket list uses the Figma status assets used by ticket details', () => {
  assert.equal(ticketStatusIconFile('New'), '8156e.svg');
  assert.equal(ticketStatusIconFile('Answered'), '8c52e.svg');
  assert.equal(ticketStatusIconFile('InProgress'), 'c56eb.svg');
  assert.equal(ticketStatusIconFile('Renewed'), '26ca3.svg');
  assert.equal(ticketStatusIconFile('MoreDetails'), '26ca3.svg');
});

test('employee ticket tabs and filters match the employee Figma screen', () => {
  assert.deepEqual(employeeTicketTabs.map(({ label }) => label), ['Мои активные', 'Закрытые', 'Избранное', 'Все']);
  assert.deepEqual(employeeTicketTabQuery('mine-active', 'employee-profile-id'), {
    responsibleId: 'employee-profile-id',
    statusGroup: 'active',
  });
  assert.deepEqual(employeeTicketTabQuery('closed', 'employee-profile-id'), { statusGroup: 'closed' });
  assert.deepEqual(employeeTicketTabQuery('favorites', 'employee-profile-id'), { favoritesOnly: 'true' });
  assert.deepEqual(employeeTicketTabQuery('', 'employee-profile-id'), {});
  assert.deepEqual(employeeTicketTabs.map(({ value }) => employeeTicketModelTab(value)), ['mine', 'closed', 'favorites', 'all']);
});

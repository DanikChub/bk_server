import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadModel } from './helpers/load-model.mjs';

const { filterCustomerStatisticsByPeriod } = loadModel(
  fileURLToPath(new URL('../src/views/customers/model/customer-statistics-period.ts', import.meta.url)),
);

const months = [
  { year: 2026, month: 8 },
  { year: 2026, month: 7 },
  { year: 2026, month: 6 },
  { year: 2025, month: 12 },
].map((month) => ({
  ...month,
  constraintsByMonths: [],
  ticketSectionsByMonths: [],
  ticketTypesByMonths: [],
}));

test('customer statistics date bounds include both selected calendar months', () => {
  assert.deepEqual(
    filterCustomerStatisticsByPeriod(months, '2026-06-30', '2026-07-01').map(({ month }) => month),
    [7, 6],
  );
});

test('customer statistics allow either date bound to be cleared', () => {
  assert.deepEqual(
    filterCustomerStatisticsByPeriod(months, '', '2026-07-01').map(({ month, year }) => `${year}-${month}`),
    ['2026-7', '2026-6', '2025-12'],
  );
  assert.deepEqual(
    filterCustomerStatisticsByPeriod(months, '2026-07-01', '').map(({ month }) => month),
    [8, 7],
  );
});

test('customer statistics return no months for a reversed or invalid range', () => {
  assert.deepEqual(filterCustomerStatisticsByPeriod(months, '2026-08-01', '2026-06-01'), []);
  assert.deepEqual(filterCustomerStatisticsByPeriod(months, '2026-06-30', '2026-06-01'), []);
  assert.deepEqual(filterCustomerStatisticsByPeriod(months, 'not-a-date', '2026-08-01'), []);
  assert.deepEqual(filterCustomerStatisticsByPeriod(months, '2026-02-30', ''), []);
  assert.deepEqual(filterCustomerStatisticsByPeriod(months, '', '2026-13-01'), []);
});

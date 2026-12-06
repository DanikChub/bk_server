import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadModel } from './helpers/load-model.mjs';

const { employeeDirectoryQuery, employeeDirectoryPageNumbers, EMPLOYEE_DIRECTORY_PAGE_SIZES } = loadModel(
  fileURLToPath(new URL('../src/views/backend/model/employee-directory-query.ts', import.meta.url)),
);

test('employee directory sends the selected page, size, search and active filter', () => {
  const query = employeeDirectoryQuery(2, 25, '  Иванов  ', 'inactive');

  assert.equal(query.get('skipCount'), '50');
  assert.equal(query.get('maxResultCount'), '25');
  assert.equal(query.get('search'), 'Иванов');
  assert.equal(query.get('searchByActive'), 'inactive');
  assert.equal(query.get('sorting'), 'jobPost asc');
});

test('employee directory page sizes match the legacy DataTable choices', () => {
  assert.deepEqual([...EMPLOYEE_DIRECTORY_PAGE_SIZES], [10, 25, 50, 75, 100]);
});

test('employee directory shows page numbers from the Figma range and clamps near the end', () => {
  assert.deepEqual(employeeDirectoryPageNumbers(0, 2), [0, 1]);
  assert.deepEqual(employeeDirectoryPageNumbers(5, 7), [2, 3, 4, 5, 6]);
  assert.deepEqual(employeeDirectoryPageNumbers(0, 0), []);
});

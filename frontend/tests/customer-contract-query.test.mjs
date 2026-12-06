import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadModel } from './helpers/load-model.mjs';

const { customerContractListQuery } = loadModel(
  fileURLToPath(new URL('../src/views/customers/model/customer-contract-query.ts', import.meta.url)),
);

test('customer contract list keeps legacy name, status, date and paging parameters', () => {
  const query = new URLSearchParams(customerContractListQuery(2, 25, {
    name: '  Альфа  ',
    statusId: 'status-1',
    startDate: '2001-02-03',
    finishDate: '2001-03-04',
  }));

  assert.equal(query.get('skipCount'), '50');
  assert.equal(query.get('maxResultCount'), '25');
  assert.equal(query.get('searchName'), 'Альфа');
  assert.equal(query.get('searchStatusId'), 'status-1');
  assert.equal(query.get('searchContractStartDate'), '2001-02-03');
  assert.equal(query.get('searchContractFinishDate'), '2001-03-04');
});

test('customer contract list omits empty optional filters', () => {
  const query = new URLSearchParams(customerContractListQuery(0, 10, {
    name: '  ', statusId: '', startDate: '', finishDate: '',
  }));

  assert.equal(query.size, 2);
});

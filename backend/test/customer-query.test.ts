import assert from 'node:assert/strict';
import { test } from 'node:test';
import { responsibleManagerFilter } from '../src/customers/customer-query';

test('responsible manager last name keeps the legacy exact comparison and whitespace', () => {
  assert.deepEqual(responsibleManagerFilter(' Иванов '), {
    is: { lastName: { equals: ' Иванов ' } },
  });
  assert.deepEqual(responsibleManagerFilter('   '), {
    is: { lastName: { equals: '   ' } },
  });
});

test('empty responsible manager name is ignored and manager identity can still filter', () => {
  assert.equal(responsibleManagerFilter(''), undefined);
  assert.deepEqual(responsibleManagerFilter('', 'identity-id'), {
    is: { identityUserId: 'identity-id' },
  });
});

test('responsible manager name and identity filters are both applied', () => {
  assert.deepEqual(responsibleManagerFilter('Иванов', 'identity-id'), {
    is: { lastName: { equals: 'Иванов' }, identityUserId: 'identity-id' },
  });
});

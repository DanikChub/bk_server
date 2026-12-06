import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canOpenAddCustomerManager } from '../src/views/customers/model/customer-manager-permissions';

test('adding a customer manager requires both create and the legacy candidate-list grant', () => {
  assert.equal(
    canOpenAddCustomerManager(['ManagerManagement.Create', 'EmployeeManagement.Get']),
    true,
  );
  assert.equal(canOpenAddCustomerManager(['ManagerManagement.Create']), false);
  assert.equal(canOpenAddCustomerManager(['EmployeeManagement.Get']), false);
  assert.equal(canOpenAddCustomerManager([]), false);
});

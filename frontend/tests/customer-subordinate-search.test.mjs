import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  customerSubordinateSearchPath,
  exactCustomerNameMatches,
} from '../src/views/customers/model/customer-subordinate-search.ts';

const organizations = [
  { id: 'one', shortName: 'Клиент 1', longName: 'Первый клиент' },
  { id: 'two', shortName: 'Клиент 2', longName: 'Второй клиент' },
];

test('subordinate search queries the server only after two trimmed characters', () => {
  assert.equal(customerSubordinateSearchPath(' '), null);
  assert.equal(customerSubordinateSearchPath(' А '), null);
  assert.equal(
    customerSubordinateSearchPath(' ИНН + 2 '),
    'customers?skipCount=0&maxResultCount=1000&searchStr=%D0%98%D0%9D%D0%9D%20%2B%202',
  );
});

test('subordinate selection requires an exact short or long name, ignoring case and whitespace', () => {
  assert.deepEqual(exactCustomerNameMatches(' клиент 1 ', organizations), [organizations[0]]);
  assert.deepEqual(exactCustomerNameMatches('ВТОРОЙ КЛИЕНТ', organizations), [organizations[1]]);
  assert.deepEqual(exactCustomerNameMatches('Клиент', organizations), []);
  assert.deepEqual(exactCustomerNameMatches('', organizations), []);
});

test('duplicate exact organization names remain ambiguous and cannot be auto-selected', () => {
  const duplicates = [organizations[0], { ...organizations[1], shortName: 'Клиент 1' }];
  assert.equal(exactCustomerNameMatches('Клиент 1', duplicates).length, 2);
});

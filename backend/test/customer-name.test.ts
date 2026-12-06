import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitFullName } from '../src/customers/customers.service';

test('customer name split matches the legacy point and whitespace normalization', () => {
  assert.deepEqual(splitFullName('Иванов.Иван\tПетрович'), {
    lastName: 'Иванов.',
    firstName: 'Иван',
    middleName: 'Петрович',
  });
  assert.deepEqual(splitFullName('Иванов Иван Петрович'), {
    lastName: 'Иванов',
    firstName: 'Иван',
    middleName: 'Петрович',
  });
  assert.deepEqual(splitFullName(null), {
    lastName: null,
    firstName: null,
    middleName: null,
  });
});

test('customer name split preserves legacy behavior for four or more tokens', () => {
  assert.deepEqual(splitFullName('Иванов Иван Петр Сергеевич'), {
    lastName: 'Иванов',
    firstName: 'Иван',
    middleName: '',
  });
  assert.deepEqual(splitFullName('Иванов Иван А Б В'), {
    lastName: 'Иванов',
    firstName: 'Иван',
    middleName: 'А',
  });
  assert.deepEqual(splitFullName('Иванов Иван А Б В Г'), {
    lastName: 'Иванов',
    firstName: 'Иван',
    middleName: 'АБ',
  });
});

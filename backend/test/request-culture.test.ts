import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Request } from 'express';
import {
  contractStatusTitles,
  requestCulture,
} from '../src/localization/request-culture';

function request(url: string, headers: Record<string, string> = {}) {
  const parsed = new URL(url, 'http://localhost');
  const query = Object.fromEntries(parsed.searchParams.entries());
  return { query, headers } as unknown as Request;
}

test('ABP request culture follows query, culture cookie, then weighted Accept-Language', () => {
  assert.equal(
    requestCulture(request('/customers?culture=en', { 'accept-language': 'ru' })),
    'en',
  );
  assert.equal(requestCulture(request('/customers?culture=en&ui-culture=ru')), 'ru');
  assert.equal(
    requestCulture(
      request('/customers', {
        cookie: '.AspNetCore.Culture=c%3Den%7Cuic%3Den',
        'accept-language': 'ru',
      }),
    ),
    'en',
  );
  assert.equal(
    requestCulture(
      request('/customers', { 'accept-language': 'fr-FR,ru;q=0.9,en-US;q=0.8' }),
    ),
    'ru',
  );
  assert.equal(
    requestCulture(request('/customers', { 'accept-language': 'en-US,en;q=0.9' })),
    'en',
  );
  assert.equal(
    requestCulture(request('/customers', { 'accept-language': 'en;q=0' })),
    'ru',
  );
});

test('customer contract status titles match the original en and ru localization resources', () => {
  assert.deepEqual(contractStatusTitles('en'), [
    { code: 'draft', title: 'Draft' },
    { code: 'cancel', title: 'Cancel' },
    { code: 'complete', title: 'Complete' },
    { code: 'in progress', title: 'In Progress' },
  ]);
  assert.deepEqual(contractStatusTitles('ru'), [
    { code: 'draft', title: 'Черновик' },
    { code: 'cancel', title: 'Отменен' },
    { code: 'complete', title: 'Завершен' },
    { code: 'in progress', title: 'В ходе выполнения' },
  ]);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  calendarCustomerPagePath,
  loadRemainingCustomerPages,
} from '../src/views/backend/model/load-customer-pages';

test('calendar tenant pages use the API sort key and include inactive customers', () => {
  const query = new URLSearchParams(calendarCustomerPagePath(1000).split('?')[1]);

  assert.equal(query.get('skipCount'), '1000');
  assert.equal(query.get('maxResultCount'), '1000');
  assert.equal(query.get('sorting'), 'shortname asc,id asc');
  assert.equal(query.has('searchByActive'), false);
});

test('calendar tenant selector collects all pages including inactive organizations', async () => {
  const requests: number[] = [];
  const records = Array.from({ length: 2505 }, (_, index) => ({
    id: `organization-${index}`,
    active: index % 2 === 0,
  }));
  const loaded = await loadRemainingCustomerPages(
    { items: records.slice(0, 1000), totalCount: records.length },
    async (skipCount) => {
      requests.push(skipCount);
      return {
        items: records.slice(skipCount, skipCount + 1000),
        totalCount: records.length,
      };
    },
  );

  assert.deepEqual(requests, [1000, 2000]);
  assert.equal(loaded.length, records.length);
  assert.deepEqual(loaded, records);
  assert.ok(loaded.some((organization) => !organization.active));
});

test('calendar tenant selector stops loading after cancellation', async () => {
  const controller = new AbortController();
  await assert.rejects(
    loadRemainingCustomerPages(
      { items: [{ id: 'one' }], totalCount: 2 },
      async () => {
        controller.abort();
        return { items: [{ id: 'two' }], totalCount: 2 };
      },
      controller.signal,
    ),
    { name: 'AbortError' },
  );
});

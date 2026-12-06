import assert from 'node:assert/strict';
import test from 'node:test';
import {
  migrateLegacyServicePackages,
  migrateLegacyTicketStatuses,
} from '../src/migration/reference-data';
import { migrateLegacyRegions } from '../src/migration/regions';
import {
  LEGACY_PROGRESS_CONTRACT_STATUS_ID,
  migrateLegacyContractStatuses,
} from '../src/migration/contract-status';
import {
  ensureLegacyNewTicketType,
  LEGACY_NEW_TICKET_TYPE_ID,
} from '../src/migration/ticket-type';

test('legacy region import preserves exact-name matching and continues after row failure', async () => {
  const inserted: Array<{ id: string; name: string | null; code: string | null }> = [];
  const failures: number[] = [];
  const result = await migrateLegacyRegions(
    {
      async listRegions() {
        return [
          { Id: 1, Title: 'Уже есть', Code: 'A' },
          { Id: 2, Title: 'Новый', Code: 'B' },
          { Id: 3, Title: 'новый', Code: 'C' },
          { Id: 4, Title: 'Ошибка', Code: 'D' },
        ];
      },
    },
    {
      async listNames() {
        return ['Уже есть'];
      },
      async insert(id, name, code) {
        if (name === 'Ошибка') throw Object.assign(new Error(), { code: '23505' });
        inserted.push({ id, name, code });
      },
    },
    {
      dryRun: false,
      createId: (() => {
        let next = 0;
        return () => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`;
      })(),
      logger: { rowFailure: (id) => failures.push(id) },
    },
  );

  assert.deepEqual(result, {
    sourceCount: 4,
    planned: 3,
    inserted: 2,
    skipped: 1,
    failed: 1,
    dryRun: false,
  });
  assert.deepEqual(inserted, [
    {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Новый',
      code: 'B',
    },
    {
      id: '00000000-0000-4000-8000-000000000002',
      name: 'новый',
      code: 'C',
    },
  ]);
  assert.deepEqual(failures, [4]);
});

test('legacy region dry-run counts planned and skipped rows without writing', async () => {
  let writes = 0;
  const result = await migrateLegacyRegions(
    {
      async listRegions() {
        return [
          { Id: 1, Title: 'Уже есть', Code: null },
          { Id: 2, Title: 'Новый', Code: 'B' },
        ];
      },
    },
    {
      async listNames() {
        return ['Уже есть'];
      },
      async insert() {
        writes++;
      },
    },
    {
      dryRun: true,
      createId: () => '00000000-0000-4000-8000-000000000001',
      logger: { rowFailure: () => assert.fail('dry-run cannot write or fail a row') },
    },
  );

  assert.equal(writes, 0);
  assert.deepEqual(result, {
    sourceCount: 2,
    planned: 1,
    inserted: 0,
    skipped: 1,
    failed: 0,
    dryRun: true,
  });
});

test('legacy ticket statuses preserve the fixed ID for source row 1 and copy projections', async () => {
  const inserted: Array<{
    id: string;
    name: string | null;
    displayName: string | null;
    isPublic: boolean;
  }> = [];
  const result = await migrateLegacyTicketStatuses(
    [
      { Id: 1, Name: 'New', DisplayName: 'Новая', IsPublic: false },
      { Id: 2, Name: 'Waiting', DisplayName: 'Ожидание', IsPublic: true },
      { Id: 3, Name: 'Already', DisplayName: 'Есть', IsPublic: false },
    ],
    {
      async listNames() {
        return ['Already'];
      },
      async insert(row) {
        inserted.push(row);
      },
    },
    {
      dryRun: false,
      createId: () => '00000000-0000-4000-8000-000000000001',
      logger: { rowFailure: (id) => assert.fail(`unexpected row failure ${id}`) },
    },
  );

  assert.equal(result.inserted, 2);
  assert.equal(result.skipped, 1);
  assert.deepEqual(inserted, [
    {
      id: '96236a52-d759-40ce-b063-01d8c85abcc4',
      name: 'New',
      displayName: 'Новая',
      isPublic: false,
    },
    {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Waiting',
      displayName: 'Ожидание',
      isPublic: true,
    },
  ]);
});

test('legacy service packages skip exact existing names and copy Name only', async () => {
  const inserted: Array<{ id: string; name: string | null }> = [];
  const result = await migrateLegacyServicePackages(
    [
      { Id: 1, Name: 'Basic' },
      { Id: 2, Name: 'Расширенный' },
    ],
    {
      async listNames() {
        return ['Basic'];
      },
      async insert(row) {
        inserted.push(row);
      },
    },
    {
      dryRun: false,
      createId: () => '00000000-0000-4000-8000-000000000001',
      logger: { rowFailure: (id) => assert.fail(`unexpected row failure ${id}`) },
    },
  );

  assert.equal(result.inserted, 1);
  assert.equal(result.skipped, 1);
  assert.deepEqual(inserted, [
    { id: '00000000-0000-4000-8000-000000000001', name: 'Расширенный' },
  ]);
});

test('legacy New ticket type uses the fixed ID and dry-run does not insert', async () => {
  let inserted: { id: string; name: string } | undefined;
  let exists = false;
  const target = {
    async exists(id: string) {
      assert.equal(id, LEGACY_NEW_TICKET_TYPE_ID);
      return exists;
    },
    async insert(id: string, name: string) {
      inserted = { id, name };
      exists = true;
    },
  };

  const preview = await ensureLegacyNewTicketType(target, true);
  assert.equal(preview.planned, 1);
  assert.equal(preview.inserted, 0);
  assert.equal(inserted, undefined);

  const created = await ensureLegacyNewTicketType(target, false);
  assert.equal(created.inserted, 1);
  assert.deepEqual(inserted, { id: LEGACY_NEW_TICKET_TYPE_ID, name: 'New' });

  const rerun = await ensureLegacyNewTicketType(target, false);
  assert.equal(rerun.skipped, 1);
});

test('legacy contract statuses preserve codes, titles, fixed progress ID and skip by code', async () => {
  const inserted: Array<{ id: string; title: string; code: string }> = [];
  const result = await migrateLegacyContractStatuses(
    {
      async listCodes() {
        return ['cancel'];
      },
      async insert(row) {
        inserted.push(row);
      },
    },
    {
      dryRun: false,
      createId: () => '00000000-0000-4000-8000-000000000001',
    },
  );

  assert.equal(result.sourceCount, 4);
  assert.equal(result.inserted, 3);
  assert.equal(result.skipped, 1);
  assert.deepEqual(inserted, [
    {
      id: LEGACY_PROGRESS_CONTRACT_STATUS_ID,
      title: 'В ходе выполнения',
      code: 'in progress',
    },
    {
      id: '00000000-0000-4000-8000-000000000001',
      title: 'Выполнен',
      code: 'complete',
    },
    {
      id: '00000000-0000-4000-8000-000000000001',
      title: 'Черновик',
      code: 'draft',
    },
  ]);
});

test('legacy contract status dry-run counts missing codes without writing', async () => {
  let writes = 0;
  const result = await migrateLegacyContractStatuses(
    {
      async listCodes() {
        return [];
      },
      async insert() {
        writes++;
      },
    },
    { dryRun: true, createId: () => 'unused' },
  );

  assert.equal(result.planned, 4);
  assert.equal(result.inserted, 0);
  assert.equal(writes, 0);
});

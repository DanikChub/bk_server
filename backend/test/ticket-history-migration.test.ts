import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LegacyTicketHistory,
  LegacyTicketHistorySource,
  TicketHistoryStore,
  migrateLegacyTicketHistory,
} from '../src/migration/ticket-history';

const userId = '00000000-0000-4000-8000-000000000001';
const statusId = '00000000-0000-4000-8000-000000000002';
const ticketId = 450;
const created = new Date('2020-01-02T03:04:05Z');

function row(Id: number, overrides: Partial<LegacyTicketHistory> = {}) {
  return {
    Id,
    AuthorUserName: 'customer',
    AuthorEmail: 'customer@example.test',
    Comment: 'История',
    Created: created,
    StatusName: 'Answered',
    TicketId: ticketId,
    IsCustomerMessage: true,
    ...overrides,
  };
}

function makeSource(rows: LegacyTicketHistory[]): LegacyTicketHistorySource {
  return {
    async listHistoryBatch(afterId, batchSize) {
      return rows.filter((item) => item.Id > afterId).slice(0, batchSize);
    },
  };
}

function makeTarget(overrides: Partial<TicketHistoryStore> = {}) {
  const inserted: Array<Parameters<TicketHistoryStore['insertHistory']>[0]> = [];
  const store: TicketHistoryStore = {
    async listHistoryKeys() {
      return [];
    },
    async listIdentityUsers() {
      return [{ id: userId, userName: 'customer' }];
    },
    async listStatuses() {
      return [{ id: statusId, name: 'Answered' }];
    },
    async insertHistory(history) {
      inserted.push(history);
    },
    ...overrides,
  };
  return { store, inserted };
}

test('legacy history preserves message type, status, creator, ticket and created time', async () => {
  const { store, inserted } = makeTarget();
  await migrateLegacyTicketHistory(
    makeSource([
      row(1),
      row(2, { Comment: 'Ответ специалиста', IsCustomerMessage: false }),
    ]),
    store,
    {
      dryRun: false,
      createId: () => '00000000-0000-4000-8000-000000000099',
      batchSize: 1,
    },
  );

  assert.equal(inserted.length, 2);
  assert.deepEqual(inserted[0], {
    id: '00000000-0000-4000-8000-000000000099',
    description: 'История',
    ticketId,
    creationTime: created,
    creatorId: userId,
    statusId,
    type: 0,
  });
  assert.equal(inserted[1]?.type, 1);
});

test('legacy history keeps the first matching username and status', async () => {
  const firstUserId = '00000000-0000-4000-8000-000000000011';
  const firstStatusId = '00000000-0000-4000-8000-000000000012';
  const { store, inserted } = makeTarget({
    async listIdentityUsers() {
      return [
        { id: firstUserId, userName: 'customer' },
        { id: userId, userName: 'customer' },
      ];
    },
    async listStatuses() {
      return [
        { id: firstStatusId, name: 'Answered' },
        { id: statusId, name: 'Answered' },
      ];
    },
  });
  await migrateLegacyTicketHistory(makeSource([row(1)]), store, {
    dryRun: false,
    createId: () => '00000000-0000-4000-8000-000000000099',
  });

  assert.equal(inserted[0]?.creatorId, firstUserId);
  assert.equal(inserted[0]?.statusId, firstStatusId);
});

test('legacy history skips existing creation/description keys and dry-run does not insert', async () => {
  const { store, inserted } = makeTarget({
    async listHistoryKeys() {
      return [{ creationTime: created, description: 'История' }];
    },
  });
  const result = await migrateLegacyTicketHistory(
    makeSource([row(1), row(2, { Comment: 'Новое' })]),
    store,
    { dryRun: true, createId: () => 'unused', batchSize: 1 },
  );

  assert.equal(result.skipped, 1);
  assert.equal(result.planned, 1);
  assert.equal(result.inserted, 0);
  assert.deepEqual(inserted, []);
});

test('legacy history stops when status or ticket mapping is missing', async () => {
  const { store } = makeTarget();
  await assert.rejects(
    migrateLegacyTicketHistory(makeSource([row(1, { StatusName: 'missing' })]), store, {
      dryRun: true,
      createId: () => 'unused',
    }),
    /no target status matching/,
  );
  await assert.rejects(
    migrateLegacyTicketHistory(makeSource([row(1, { TicketId: null })]), store, {
      dryRun: true,
      createId: () => 'unused',
    }),
    /has no ticket ID/,
  );
});

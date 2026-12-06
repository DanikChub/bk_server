import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LEGACY_TICKET_TYPE_ID,
  LegacyTicketRow,
  LegacyTicketSource,
  MigratedTicket,
  TicketStore,
  migrateLegacyTickets,
} from '../src/migration/tickets';

const tenantId = '00000000-0000-4000-8000-000000000001';
const authorId = '00000000-0000-4000-8000-000000000002';
const profileId = '00000000-0000-4000-8000-000000000003';
const statusId = '00000000-0000-4000-8000-000000000004';

const row = (Id: number, overrides: Partial<LegacyTicketRow> = {}): LegacyTicketRow => ({
  Id,
  Subject: null,
  Body: 'Описание',
  Created: new Date('2020-01-02T03:04:05Z'),
  Updated: new Date('2020-02-03T04:05:06Z'),
  DueDate: new Date('2020-03-04T05:06:07Z'),
  Rating: 4.5,
  StatusName: 'Open',
  AuthorUserName: 'author',
  AuthorEmail: 'author@example.test',
  AssignedUserName: 'client',
  AssignedEmail: 'client@example.test',
  ...overrides,
});

function makeSource(rows: LegacyTicketRow[]): LegacyTicketSource {
  return {
    async listTicketBatch(afterId, batchSize) {
      return rows.filter((item) => item.Id > afterId).slice(0, batchSize);
    },
    async getMaximumTicketId() {
      return rows.length ? Math.max(...rows.map((item) => item.Id)) : null;
    },
  };
}

function makeTarget(overrides: Partial<TicketStore> = {}) {
  const inserted: MigratedTicket[] = [];
  const restartedAt: number[] = [];
  const store: TicketStore = {
    async listTicketIds() {
      return [];
    },
    async listIdentityUsers() {
      return [{ id: authorId, userName: 'author', tenantId }];
    },
    async listCustomerProfiles() {
      return [{ id: profileId, userName: 'client' }];
    },
    async listTicketStatuses() {
      return [{ id: statusId, name: 'Open' }];
    },
    async insertTicket(ticket) {
      inserted.push(ticket);
    },
    async restartTicketSequence(nextId) {
      restartedAt.push(nextId);
    },
    ...overrides,
  };
  return { store, inserted, restartedAt };
}

test('legacy tickets preserve fields and map old customer assignment to current customer profile FK', async () => {
  const { store, inserted, restartedAt } = makeTarget();
  const result = await migrateLegacyTickets(makeSource([row(10)]), store, {
    dryRun: false,
    batchSize: 1,
  });

  assert.equal(result.sourceCount, 1);
  assert.equal(result.inserted, 1);
  assert.equal(result.nextSequenceId, 11);
  assert.deepEqual(restartedAt, [11]);
  assert.deepEqual(inserted[0], {
    id: 10,
    subject: '',
    description: 'Описание',
    ticketTypeId: LEGACY_TICKET_TYPE_ID,
    ticketStatusId: statusId,
    tenantId,
    customerUserProfileId: profileId,
    creationTime: new Date('2020-01-02T03:04:05Z'),
    lastModificationTime: new Date('2020-02-03T04:05:06Z'),
    dueDate: new Date('2020-03-04T05:06:07Z'),
    rating: 4.5,
    creatorId: authorId,
  });
});

test('legacy tickets skip existing IDs, process keyset batches and repair sequence after dry-run only as a plan', async () => {
  const { store, inserted, restartedAt } = makeTarget({
    async listTicketIds() {
      return [2];
    },
  });
  const result = await migrateLegacyTickets(makeSource([row(1), row(2), row(3)]), store, {
    dryRun: true,
    batchSize: 1,
  });

  assert.equal(result.sourceCount, 3);
  assert.equal(result.planned, 2);
  assert.equal(result.skipped, 1);
  assert.equal(result.inserted, 0);
  assert.equal(result.nextSequenceId, 4);
  assert.deepEqual(inserted, []);
  assert.deepEqual(restartedAt, []);
});

test('legacy ticket author and assigned user fall back to email and unknown links remain nullable', async () => {
  const { store, inserted } = makeTarget();
  await migrateLegacyTickets(
    makeSource([
      row(1, {
        AuthorUserName: '  ',
        AuthorEmail: 'missing-author@example.test',
        AssignedUserName: null,
        AssignedEmail: 'missing-client@example.test',
      }),
    ]),
    store,
    { dryRun: false },
  );
  assert.equal(inserted[0]?.creatorId, null);
  assert.equal(inserted[0]?.tenantId, null);
  assert.equal(inserted[0]?.customerUserProfileId, null);
});

test('legacy ticket lookup keeps the first matching username and status like FirstOrDefault', async () => {
  const firstTenantId = '00000000-0000-4000-8000-000000000011';
  const secondTenantId = '00000000-0000-4000-8000-000000000012';
  const firstAuthorId = '00000000-0000-4000-8000-000000000013';
  const secondAuthorId = '00000000-0000-4000-8000-000000000014';
  const firstProfileId = '00000000-0000-4000-8000-000000000015';
  const secondProfileId = '00000000-0000-4000-8000-000000000016';
  const firstStatusId = '00000000-0000-4000-8000-000000000017';
  const secondStatusId = '00000000-0000-4000-8000-000000000018';
  const { store, inserted } = makeTarget({
    async listIdentityUsers() {
      return [
        { id: firstAuthorId, userName: 'author', tenantId: firstTenantId },
        { id: secondAuthorId, userName: 'author', tenantId: secondTenantId },
      ];
    },
    async listCustomerProfiles() {
      return [
        { id: firstProfileId, userName: 'client' },
        { id: secondProfileId, userName: 'client' },
      ];
    },
    async listTicketStatuses() {
      return [
        { id: firstStatusId, name: 'Open' },
        { id: secondStatusId, name: 'Open' },
      ];
    },
  });

  await migrateLegacyTickets(makeSource([row(1)]), store, {
    dryRun: false,
  });

  assert.equal(inserted[0]?.creatorId, firstAuthorId);
  assert.equal(inserted[0]?.tenantId, firstTenantId);
  assert.equal(inserted[0]?.customerUserProfileId, firstProfileId);
  assert.equal(inserted[0]?.ticketStatusId, firstStatusId);
});

test('legacy ticket import stops when a source status has no target name match', async () => {
  await assert.rejects(
    migrateLegacyTickets(
      makeSource([row(1, { StatusName: 'Missing' })]),
      makeTarget().store,
      { dryRun: true },
    ),
    /Ticket 1 has no target status matching its legacy status/,
  );
});

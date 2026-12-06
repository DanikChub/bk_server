import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LegacyTicketAttachment,
  LegacyTicketAttachmentSource,
  TicketAttachmentStore,
  migrateLegacyTicketAttachments,
} from '../src/migration/ticket-attachments';

const fileId = '00000000-0000-4000-8000-000000000001';
const created = new Date('2020-01-02T03:04:05Z');

function row(Id: number, overrides: Partial<LegacyTicketAttachment> = {}) {
  return {
    Id,
    TicketId: 45,
    MediaCreated: created,
    MediaFileName: 'legacy.bin',
    ...overrides,
  };
}

function makeSource(rows: LegacyTicketAttachment[]): LegacyTicketAttachmentSource {
  return {
    async listAttachmentBatch(afterId, batchSize) {
      return rows.filter((item) => item.Id > afterId).slice(0, batchSize);
    },
  };
}

function makeTarget(overrides: Partial<TicketAttachmentStore> = {}) {
  const attached: Array<{ ticketId: number; fileId: string }> = [];
  const store: TicketAttachmentStore = {
    async listFiles() {
      return [{ id: fileId, creationTime: created, fileName: 'legacy.bin' }];
    },
    async listTicketAttachmentKeys() {
      return [];
    },
    async attachFile(ticketId, uploadedFileId) {
      attached.push({ ticketId, fileId: uploadedFileId });
    },
    ...overrides,
  };
  return { store, attached };
}

test('legacy ticket attachments link imported files and skip existing composite keys', async () => {
  const { store, attached } = makeTarget({
    async listTicketAttachmentKeys() {
      return [{ ticketId: 45, fileId }];
    },
  });
  const result = await migrateLegacyTicketAttachments(
    makeSource([row(1), row(2, { TicketId: 46 })]),
    store,
    { dryRun: false, batchSize: 1 },
  );

  assert.equal(result.sourceCount, 2);
  assert.equal(result.skipped, 1);
  assert.equal(result.inserted, 1);
  assert.deepEqual(attached, [{ ticketId: 46, fileId }]);
});

test('legacy ticket attachment lookup keeps the first matching uploaded file', async () => {
  const firstFileId = '00000000-0000-4000-8000-000000000011';
  const { store, attached } = makeTarget({
    async listFiles() {
      return [
        { id: firstFileId, creationTime: created, fileName: 'legacy.bin' },
        { id: fileId, creationTime: created, fileName: 'legacy.bin' },
      ];
    },
  });
  await migrateLegacyTicketAttachments(makeSource([row(1)]), store, {
    dryRun: false,
  });

  assert.deepEqual(attached, [{ ticketId: 45, fileId: firstFileId }]);
});

test('legacy ticket attachment dry-run does not insert and missing files are reported', async () => {
  const { store, attached } = makeTarget();
  const result = await migrateLegacyTicketAttachments(
    makeSource([row(1), row(2, { MediaFileName: 'unknown.bin' })]),
    store,
    { dryRun: true, batchSize: 1 },
  );

  assert.equal(result.sourceCount, 2);
  assert.equal(result.planned, 1);
  assert.equal(result.missingFiles, 1);
  assert.equal(result.inserted, 0);
  assert.deepEqual(attached, []);
});

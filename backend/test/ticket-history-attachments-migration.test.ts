import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LegacyTicketHistoryAttachment,
  LegacyTicketHistoryAttachmentSource,
  TicketHistoryAttachmentStore,
  migrateLegacyTicketHistoryAttachments,
} from '../src/migration/ticket-history-attachments';

const fileId = '00000000-0000-4000-8000-000000000001';
const historyId = '00000000-0000-4000-8000-000000000002';
const created = new Date('2020-01-02T03:04:05Z');

function row(Id: number, overrides: Partial<LegacyTicketHistoryAttachment> = {}) {
  return {
    Id,
    Size: 42,
    Created: created,
    TicketId: 300,
    Comment: 'История с файлом',
    ...overrides,
  };
}

function makeSource(
  rows: LegacyTicketHistoryAttachment[],
): LegacyTicketHistoryAttachmentSource {
  return {
    async listHistoryAttachmentBatch(afterId, batchSize) {
      return rows.filter((item) => item.Id > afterId).slice(0, batchSize);
    },
  };
}

function makeTarget(overrides: Partial<TicketHistoryAttachmentStore> = {}) {
  const inserted: Array<{ historyId: string; fileId: string }> = [];
  const store: TicketHistoryAttachmentStore = {
    async listFiles() {
      return [
        { id: fileId, sizeInBytes: '42', creationTime: new Date('2020-01-02T03:04:59Z') },
      ];
    },
    async listHistory() {
      return [{ id: historyId, ticketId: 300, description: 'История с файлом' }];
    },
    async listAttachmentKeys() {
      return [];
    },
    async insertAttachment(targetHistoryId, targetFileId) {
      inserted.push({ historyId: targetHistoryId, fileId: targetFileId });
    },
    ...overrides,
  };
  return { store, inserted };
}

test('legacy history attachments match files by size and minute and link matching history', async () => {
  const { store, inserted } = makeTarget();
  const result = await migrateLegacyTicketHistoryAttachments(
    makeSource([row(1)]),
    store,
    { dryRun: false, batchSize: 1 },
  );

  assert.equal(result.inserted, 1);
  assert.deepEqual(inserted, [{ historyId, fileId }]);
});

test('legacy history attachment lookup keeps first matching file and history', async () => {
  const firstFileId = '00000000-0000-4000-8000-000000000011';
  const firstHistoryId = '00000000-0000-4000-8000-000000000012';
  const inserted: Array<[string, string]> = [];
  const store: TicketHistoryAttachmentStore = {
    async listFiles() {
      return [
        { id: firstFileId, sizeInBytes: '42', creationTime: created },
        { id: fileId, sizeInBytes: '42', creationTime: created },
      ];
    },
    async listHistory() {
      return [
        { id: firstHistoryId, ticketId: 300, description: 'Комментарий' },
        { id: historyId, ticketId: 300, description: 'Комментарий' },
      ];
    },
    async listAttachmentKeys() {
      return [];
    },
    async insertAttachment(history, file) {
      inserted.push([history, file]);
    },
  };

  await migrateLegacyTicketHistoryAttachments(
    makeSource([row(1, { Comment: 'Комментарий' })]),
    store,
    { dryRun: false },
  );

  assert.deepEqual(inserted, [[firstHistoryId, firstFileId]]);
});

test('legacy history attachment dry-run skips existing links and reports both missing mappings', async () => {
  const { store, inserted } = makeTarget({
    async listAttachmentKeys() {
      return [{ historyId, fileId }];
    },
  });
  const result = await migrateLegacyTicketHistoryAttachments(
    makeSource([row(1), row(2, { TicketId: 999 }), row(3, { Size: 999 })]),
    store,
    { dryRun: true, batchSize: 1 },
  );

  assert.equal(result.skipped, 1);
  assert.equal(result.missingFiles, 1);
  assert.equal(result.missingHistories, 1);
  assert.equal(result.inserted, 0);
  assert.deepEqual(inserted, []);
});

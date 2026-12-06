import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LegacyMediaFile,
  LegacyMediaFileSource,
  MigratedUploadedFile,
  UploadedFileStore,
  legacyOriginalFileName,
  migrateLegacyMediaFiles,
} from '../src/migration/files';

const authorId = '00000000-0000-4000-8000-000000000001';

const file = (Id: number, overrides: Partial<LegacyMediaFile> = {}): LegacyMediaFile => ({
  Id,
  AuthorUserName: 'author',
  AuthorEmail: 'author@example.test',
  Created: new Date('2020-01-02T03:04:05Z'),
  DisplayName: 'Документ от 02.01.2020',
  FileName: `media-${Id}.bin`,
  MediaType: 'application/octet-stream',
  Size: 42,
  OriginalFileName: null,
  ...overrides,
});

function makeSource(rows: LegacyMediaFile[]): LegacyMediaFileSource {
  return {
    async listMediaFiles() {
      return rows;
    },
  };
}

function makeTarget(overrides: Partial<UploadedFileStore> = {}) {
  const inserted: MigratedUploadedFile[] = [];
  const store: UploadedFileStore = {
    async listFileKeys() {
      return [];
    },
    async listIdentityUsers() {
      return [{ id: authorId, userName: 'author' }];
    },
    async insertFile(uploadedFile) {
      inserted.push(uploadedFile);
    },
    ...overrides,
  };
  return { store, inserted };
}

test('legacy file name fallback follows the original Russian suffix split', () => {
  assert.equal(legacyOriginalFileName('Документ от 02.01.2020'), 'Документ');
  assert.equal(legacyOriginalFileName('Без даты'), 'Без даты');
  assert.equal(legacyOriginalFileName('Имя от первая от вторая'), 'Имяпервая');
  assert.equal(legacyOriginalFileName(null), null);
});

test('legacy media file import preserves metadata, author and duplicate key behavior', async () => {
  const { store, inserted } = makeTarget();
  const sourceFile = file(1, { OriginalFileName: 'legacy.docx' });
  const result = await migrateLegacyMediaFiles(makeSource([sourceFile]), store, {
    dryRun: false,
    createId: () => '00000000-0000-4000-8000-000000000099',
  });

  assert.equal(result.inserted, 1);
  assert.deepEqual(inserted[0], {
    id: '00000000-0000-4000-8000-000000000099',
    title: 'Документ от 02.01.2020',
    fileName: 'media-1.bin',
    contentType: 'application/octet-stream',
    sizeInBytes: 42,
    creationTime: new Date('2020-01-02T03:04:05Z'),
    creatorId: authorId,
    originalFileName: 'legacy.docx',
  });
});

test('legacy media file author lookup keeps the first matching username', async () => {
  const firstAuthorId = '00000000-0000-4000-8000-000000000011';
  const { store, inserted } = makeTarget({
    async listIdentityUsers() {
      return [
        { id: firstAuthorId, userName: 'author' },
        { id: authorId, userName: 'author' },
      ];
    },
  });
  await migrateLegacyMediaFiles(makeSource([file(7)]), store, {
    dryRun: false,
    createId: () => '00000000-0000-4000-8000-000000000099',
  });

  assert.equal(inserted[0]?.creatorId, firstAuthorId);
});

test('legacy media file dry-run is read-only and existing files are skipped', async () => {
  const sourceFile = file(2);
  const { store, inserted } = makeTarget({
    async listFileKeys() {
      return [{ creationTime: sourceFile.Created, fileName: sourceFile.FileName }];
    },
  });
  const result = await migrateLegacyMediaFiles(makeSource([sourceFile, file(3)]), store, {
    dryRun: true,
    createId: () => 'unused',
  });

  assert.equal(result.sourceCount, 2);
  assert.equal(result.skipped, 1);
  assert.equal(result.planned, 1);
  assert.equal(result.inserted, 0);
  assert.deepEqual(inserted, []);
});

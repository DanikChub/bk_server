import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { migrateLocalEmployeeAvatars } from '../src/migration/local-employee-avatars';

const firstId = 'c0d8a2c2-3725-4c55-999f-55e11dce7921';
const secondId = 'f96d70ba-c91c-4f4d-bb11-1c9a15d4cacc';

test('local employee avatar migration previews and copies legacy GUID keys idempotently', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'employee-avatars-'));
  try {
    await writeFile(join(directory, firstId), Buffer.from('legacy-avatar-bytes'));
    const objects = new Map<string, { bytes: Buffer; contentType: string }>();
    const store = {
      async head(id: string) {
        const existing = objects.get(id);
        return { exists: !!existing, size: existing?.bytes.length ?? null };
      },
      async put(id: string, body: Buffer, contentType: string) {
        objects.set(id, { bytes: body, contentType });
      },
    };
    const references = [
      { id: firstId, contentType: 'image/png' },
      { id: secondId, contentType: null },
    ];

    const preview = await migrateLocalEmployeeAvatars(references, directory, store, {
      dryRun: true,
    });
    assert.equal(preview.planned, 1);
    assert.equal(preview.inserted, 0);
    assert.equal(preview.missingLocal, 1);
    assert.equal(objects.size, 0);

    const copied = await migrateLocalEmployeeAvatars(
      references.slice(0, 1),
      directory,
      store,
      { dryRun: false },
    );
    assert.equal(copied.inserted, 1);
    assert.equal(objects.get(firstId)?.bytes.toString(), 'legacy-avatar-bytes');
    assert.equal(objects.get(firstId)?.contentType, 'image/png');

    const rerun = await migrateLocalEmployeeAvatars(
      references.slice(0, 1),
      directory,
      store,
      { dryRun: false },
    );
    assert.equal(rerun.skipped, 1);
    assert.equal(rerun.inserted, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('local employee avatar migration reports metadata and size conflicts without overwriting', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'employee-avatars-'));
  try {
    await mkdir(join(directory, 'nested'));
    await writeFile(join(directory, firstId), Buffer.from('source'));
    const references = [
      { id: firstId, contentType: 'image/jpeg' },
      { id: secondId, contentType: null, metadataMissing: true },
    ];
    let putCount = 0;
    const errors: string[] = [];
    const result = await migrateLocalEmployeeAvatars(
      references,
      directory,
      {
        async head() {
          return { exists: true, size: 12 };
        },
        async put() {
          putCount++;
        },
      },
      {
        dryRun: false,
        onError: (_id, error) => errors.push(String(error)),
      },
    );
    assert.equal(result.conflicts, 1);
    assert.equal(result.missingMetadata, 1);
    assert.equal(putCount, 0);
    assert.equal(errors.length, 1);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

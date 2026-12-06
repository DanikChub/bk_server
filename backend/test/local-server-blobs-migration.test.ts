import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  applyLocalBlobScopeOverrides,
  LocalBlobContainer,
  LocalBlobReference,
  migrateLocalServerBlobs,
} from '../src/migration/local-server-blobs';

const tenantId = 'c0d8a2c2-3725-4c55-999f-55e11dce7921';

test('operator scope overrides resolve only explicitly matched database references', () => {
  const missingScope: LocalBlobReference = {
    id: '00000000-0000-0000-0000-000000000020',
    container: 'attachments',
    tenantId: null,
    contentType: 'application/pdf',
    scopeMissing: true,
  };
  const unrelated: LocalBlobReference = {
    id: '00000000-0000-0000-0000-000000000021',
    container: 'public',
    tenantId: null,
    contentType: 'image/png',
  };
  const resolved = applyLocalBlobScopeOverrides(
    [missingScope, unrelated],
    [{ id: missingScope.id, container: 'attachments', tenantId }],
  );
  assert.equal(resolved[0]?.tenantId, tenantId);
  assert.equal(resolved[0]?.scopeMissing, false);
  assert.equal(resolved[1], unrelated);

  assert.throws(
    () =>
      applyLocalBlobScopeOverrides(
        [missingScope],
        [
          { id: missingScope.id, container: 'attachments', tenantId },
          { id: missingScope.id, container: 'attachments', tenantId: null },
        ],
      ),
    /Duplicate scope override/,
  );
  assert.throws(
    () =>
      applyLocalBlobScopeOverrides(
        [missingScope],
        [{ id: unrelated.id, container: 'public', tenantId: null }],
      ),
    /no database reference/,
  );
  assert.throws(
    () =>
      applyLocalBlobScopeOverrides(
        [{ ...missingScope, container: 'stories' }],
        [{ id: missingScope.id, container: 'stories', tenantId }],
      ),
    /must use tenantId: null/,
  );
});

function objectKey(reference: LocalBlobReference) {
  const scope =
    reference.container === 'employee-avatar' ? 'root' : (reference.tenantId ?? 'host');
  return `${reference.container}:${scope}:${reference.id}`;
}

test('local server blob migration preserves IDs, containers, tenant scope and content types', async () => {
  const root = await mkdtemp(join(tmpdir(), 'server-blobs-'));
  try {
    const sourceDirectories: Record<LocalBlobContainer, string> = {
      attachments: join(root, 'LocalTicketsUploads'),
      'employee-avatar': join(root, 'LocalAvatarUploads'),
      public: join(root, 'LocalUploads'),
      stories: join(root, 'LocalStoriesUploads'),
    };
    for (const directory of Object.values(sourceDirectories)) await mkdir(directory);

    const references: LocalBlobReference[] = [
      {
        id: '00000000-0000-0000-0000-000000000001',
        container: 'public',
        tenantId,
        contentType: 'image/png',
      },
      {
        id: '00000000-0000-0000-0000-000000000002',
        container: 'attachments',
        tenantId: null,
        contentType: 'application/pdf',
      },
      {
        id: '00000000-0000-0000-0000-000000000003',
        container: 'stories',
        tenantId: null,
        contentType: 'image/jpeg',
      },
      {
        id: '00000000-0000-0000-0000-000000000004',
        container: 'employee-avatar',
        tenantId: null,
        contentType: 'image/webp',
      },
    ];
    const payloads = new Map<string, Buffer>();
    for (const [index, reference] of references.entries()) {
      const body = Buffer.from(`legacy blob ${index}`);
      payloads.set(objectKey(reference), body);
      await writeFile(join(sourceDirectories[reference.container], reference.id), body);
    }
    const objects = new Map<string, { body: Buffer; contentType: string }>();
    const store = {
      async head(reference: LocalBlobReference) {
        const object = objects.get(objectKey(reference));
        return { exists: !!object, size: object?.body.length ?? null };
      },
      async get(reference: LocalBlobReference) {
        const object = objects.get(objectKey(reference));
        if (!object) throw new Error('Object not found');
        return object.body;
      },
      async put(reference: LocalBlobReference, body: Buffer, contentType: string) {
        objects.set(objectKey(reference), { body, contentType });
      },
    };

    const preview = await migrateLocalServerBlobs(
      [...references, references[0]!],
      sourceDirectories,
      store,
      { dryRun: true },
    );
    assert.equal(preview.sourceCount, 5);
    assert.equal(preview.planned, 4);
    assert.equal(preview.inserted, 0);
    assert.equal(objects.size, 0);

    const copied = await migrateLocalServerBlobs(references, sourceDirectories, store, {
      dryRun: false,
    });
    assert.equal(copied.inserted, 4);
    for (const reference of references) {
      const object = objects.get(objectKey(reference));
      assert.deepEqual(object?.body, payloads.get(objectKey(reference)));
      assert.equal(object?.contentType, reference.contentType);
    }

    const rerun = await migrateLocalServerBlobs(references, sourceDirectories, store, {
      dryRun: false,
    });
    assert.equal(rerun.skipped, 4);
    assert.equal(rerun.inserted, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('local server blob migration reports missing references, scope and non-overwritable conflicts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'server-blobs-'));
  try {
    const sourceDirectories: Record<LocalBlobContainer, string> = {
      attachments: join(root, 'LocalTicketsUploads'),
      'employee-avatar': join(root, 'LocalAvatarUploads'),
      public: join(root, 'LocalUploads'),
      stories: join(root, 'LocalStoriesUploads'),
    };
    for (const directory of Object.values(sourceDirectories)) await mkdir(directory);
    const conflictId = '00000000-0000-0000-0000-000000000010';
    await writeFile(join(sourceDirectories.public, conflictId), Buffer.from('source'));
    let writes = 0;
    const result = await migrateLocalServerBlobs(
      [
        { id: conflictId, container: 'public', tenantId, contentType: 'image/png' },
        {
          id: '00000000-0000-0000-0000-000000000011',
          container: 'stories',
          tenantId: null,
          contentType: 'image/jpeg',
        },
        {
          id: '00000000-0000-0000-0000-000000000012',
          container: 'attachments',
          tenantId: null,
          contentType: null,
          metadataMissing: true,
        },
        {
          id: '00000000-0000-0000-0000-000000000013',
          container: 'attachments',
          tenantId: null,
          contentType: null,
          scopeMissing: true,
        },
      ],
      sourceDirectories,
      {
        async head(reference) {
          return reference.id === conflictId
            ? { exists: true, size: Buffer.byteLength('source') }
            : { exists: false, size: null };
        },
        async get() {
          return Buffer.from('xxxxxx');
        },
        async put() {
          writes++;
        },
      },
      { dryRun: false },
    );
    assert.equal(result.conflicts, 1);
    assert.equal(result.missingLocal, 1);
    assert.equal(result.missingMetadata, 1);
    assert.equal(result.missingScope, 1);
    assert.equal(result.failed, 0);
    assert.equal(writes, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

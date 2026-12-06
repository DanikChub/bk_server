import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface EmployeeAvatarReference {
  id: string;
  contentType: string | null;
  metadataMissing?: boolean;
}

export interface EmployeeAvatarObjectStore {
  head(id: string): Promise<{ exists: boolean; size: number | null }>;
  put(id: string, body: Buffer, contentType: string): Promise<void>;
}

export interface LocalEmployeeAvatarMigrationResult {
  sourceCount: number;
  planned: number;
  inserted: number;
  skipped: number;
  missingLocal: number;
  missingMetadata: number;
  conflicts: number;
  failed: number;
  dryRun: boolean;
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Copy legacy filesystem avatar blobs to the legacy GUID-keyed S3 container. */
export async function migrateLocalEmployeeAvatars(
  references: EmployeeAvatarReference[],
  sourceDirectory: string,
  store: EmployeeAvatarObjectStore,
  options: { dryRun: boolean; onError?: (id: string, error: unknown) => void },
): Promise<LocalEmployeeAvatarMigrationResult> {
  const result: LocalEmployeeAvatarMigrationResult = {
    sourceCount: references.length,
    planned: 0,
    inserted: 0,
    skipped: 0,
    missingLocal: 0,
    missingMetadata: 0,
    conflicts: 0,
    failed: 0,
    dryRun: options.dryRun,
  };
  const seen = new Set<string>();

  for (const reference of references) {
    const id = reference.id.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    if (!GUID.test(id)) {
      result.failed++;
      options.onError?.(reference.id, new Error('Avatar ID is not a GUID.'));
      continue;
    }
    if (reference.metadataMissing) {
      result.missingMetadata++;
      continue;
    }

    let body: Buffer;
    try {
      const localPath = join(sourceDirectory, id);
      const info = await lstat(localPath);
      if (!info.isFile() || info.isSymbolicLink()) {
        result.failed++;
        options.onError?.(id, new Error('Local avatar path is not a regular file.'));
        continue;
      }
      body = await readFile(localPath);
    } catch (error) {
      if (
        typeof error === 'object' &&
        error &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        result.missingLocal++;
        continue;
      }
      result.failed++;
      options.onError?.(id, error);
      continue;
    }

    try {
      const target = await store.head(id);
      if (target.exists) {
        if (target.size !== body.length) {
          result.conflicts++;
          options.onError?.(
            id,
            new Error('Existing S3 object size is different or unavailable.'),
          );
        } else {
          result.skipped++;
        }
        continue;
      }

      result.planned++;
      if (options.dryRun) continue;
      await store.put(id, body, reference.contentType || 'application/octet-stream');
      const uploaded = await store.head(id);
      if (!uploaded.exists || uploaded.size !== body.length) {
        result.failed++;
        options.onError?.(id, new Error('S3 object verification failed after upload.'));
        continue;
      }
      result.inserted++;
    } catch (error) {
      result.failed++;
      options.onError?.(id, error);
    }
  }

  return result;
}

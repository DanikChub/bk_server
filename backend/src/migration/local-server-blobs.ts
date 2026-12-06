import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { QueryResultRow } from 'pg';

export type LocalBlobContainer = 'attachments' | 'employee-avatar' | 'public' | 'stories';

export interface LocalBlobReference {
  id: string;
  container: LocalBlobContainer;
  tenantId: string | null;
  contentType: string | null;
  metadataMissing?: boolean;
  scopeMissing?: boolean;
}

export interface LocalBlobReferenceDatabase {
  query<T extends QueryResultRow>(query: string): Promise<{ rows: T[] }>;
}

export interface LocalBlobScopeOverride {
  id: string;
  container: LocalBlobContainer;
  tenantId: string | null;
}

export interface LocalBlobObjectStore {
  head(
    reference: Pick<LocalBlobReference, 'container' | 'tenantId' | 'id'>,
  ): Promise<{ exists: boolean; size: number | null }>;
  get(
    reference: Pick<LocalBlobReference, 'container' | 'tenantId' | 'id'>,
  ): Promise<Buffer>;
  put(
    reference: Pick<LocalBlobReference, 'container' | 'tenantId' | 'id'>,
    body: Buffer,
    contentType: string,
  ): Promise<void>;
}

export interface LocalBlobMigrationResult {
  sourceCount: number;
  planned: number;
  inserted: number;
  skipped: number;
  missingLocal: number;
  missingMetadata: number;
  missingScope: number;
  conflicts: number;
  failed: number;
  dryRun: boolean;
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Apply operator-confirmed scopes to references whose original scope is not persisted. */
export function applyLocalBlobScopeOverrides(
  references: LocalBlobReference[],
  overrides: LocalBlobScopeOverride[],
): LocalBlobReference[] {
  const referenceKeys = new Set(
    references.map((reference) => `${reference.container}:${reference.id.toLowerCase()}`),
  );
  const seen = new Set<string>();
  const normalized = new Map<string, string | null>();

  for (const override of overrides) {
    const id = override.id.toLowerCase();
    const tenantId = override.tenantId?.toLowerCase() ?? null;
    const key = `${override.container}:${id}`;
    if (!GUID.test(id) || (tenantId !== null && !GUID.test(tenantId)))
      throw new Error('Scope override blob and tenant IDs must be GUIDs.');
    if (
      !['attachments', 'employee-avatar', 'public', 'stories'].includes(
        override.container,
      )
    )
      throw new Error(`Unknown scope override container: ${override.container}.`);
    if (seen.has(key)) throw new Error(`Duplicate scope override for ${key}.`);
    if (!referenceKeys.has(key))
      throw new Error(`Scope override has no database reference: ${key}.`);
    if (
      (override.container === 'employee-avatar' || override.container === 'stories') &&
      tenantId
    )
      throw new Error(`${override.container} scope overrides must use tenantId: null.`);
    seen.add(key);
    normalized.set(key, tenantId);
  }

  return references.map((reference) => {
    const key = `${reference.container}:${reference.id.toLowerCase()}`;
    if (!normalized.has(key)) return reference;
    return { ...reference, tenantId: normalized.get(key)!, scopeMissing: false };
  });
}

export async function collectLocalServerBlobReferences(
  db: LocalBlobReferenceDatabase,
): Promise<LocalBlobReference[]> {
  interface ReferenceRow {
    id: string;
    contentType: string | null;
    tenantId: string | null;
    metadataMissing: boolean;
    scopeMissing: boolean;
  }
  const publicFiles = await db.query<ReferenceRow>(`
    SELECT f."Id"::text AS id, f."ContentType" AS "contentType",
           creator."TenantId"::text AS "tenantId", false AS "metadataMissing",
           (f."CreatorId" IS NULL OR creator."Id" IS NULL) AS "scopeMissing"
    FROM "UploadedFiles" f
    LEFT JOIN "AbpUsers" creator ON creator."Id"=f."CreatorId"
    WHERE NOT EXISTS (SELECT 1 FROM "EmployeeProfiles" e WHERE e."UserAvatarFileId"=f."Id")
      AND NOT EXISTS (SELECT 1 FROM "TicketAttachments" a WHERE a."UploadedFileId"=f."Id")
      AND NOT EXISTS (SELECT 1 FROM "TicketHistoryAttachments" a WHERE a."UploadedFileId"=f."Id")
    UNION
    SELECT p."UserAvatarFileId"::text, NULL, NULL, true, true
    FROM "CustomerUserProfiles" p
    LEFT JOIN "UploadedFiles" f ON f."Id"=p."UserAvatarFileId"
    WHERE p."UserAvatarFileId" IS NOT NULL AND f."Id" IS NULL
  `);
  const employeeAvatars = await db.query<ReferenceRow>(`
    SELECT e."UserAvatarFileId"::text AS id, f."ContentType" AS "contentType",
           NULL::text AS "tenantId", (f."Id" IS NULL) AS "metadataMissing",
           false AS "scopeMissing"
    FROM "EmployeeProfiles" e
    LEFT JOIN "UploadedFiles" f ON f."Id"=e."UserAvatarFileId"
    WHERE e."UserAvatarFileId" IS NOT NULL
  `);
  const attachments = await db.query<ReferenceRow>(`
    SELECT refs.id::text AS id, f."ContentType" AS "contentType",
           creator."TenantId"::text AS "tenantId", (f."Id" IS NULL) AS "metadataMissing",
           (f."CreatorId" IS NULL OR creator."Id" IS NULL) AS "scopeMissing"
    FROM (
      SELECT "UploadedFileId" AS id FROM "TicketAttachments"
    ) refs
    LEFT JOIN "UploadedFiles" f ON f."Id"=refs.id
    LEFT JOIN "AbpUsers" creator ON creator."Id"=f."CreatorId"
    UNION
    SELECT refs."UploadedFileId"::text, f."ContentType", ticket."TenantId"::text,
           (f."Id" IS NULL), (history."Id" IS NULL OR ticket."Id" IS NULL)
    FROM "TicketHistoryAttachments" refs
    LEFT JOIN "TicketHistory" history ON history."Id"=refs."TicketHistoryId"
    LEFT JOIN "Tickets" ticket ON ticket."Id"=history."TicketId"
    LEFT JOIN "UploadedFiles" f ON f."Id"=refs."UploadedFileId"
  `);
  const storyImages = await db.query<{ url: string | null }>(`
    SELECT "CoverImageUrl" AS url FROM "Stories"
    UNION ALL
    SELECT "ImageUrl" AS url FROM "Slides"
  `);
  const storyReferences: LocalBlobReference[] = [];
  const guidPattern =
    /(?:^|\/api\/content\/stories\/)([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[?#].*)?$/i;
  for (const { url } of storyImages.rows) {
    if (!url) continue;
    const match = url.match(guidPattern);
    if (match)
      storyReferences.push({
        id: match[1]!,
        container: 'stories',
        tenantId: null,
        contentType: 'image/jpeg',
      });
  }

  return [
    ...publicFiles.rows.map((row) => ({ ...row, container: 'public' as const })),
    ...employeeAvatars.rows.map((row) => ({
      ...row,
      container: 'employee-avatar' as const,
    })),
    ...attachments.rows.map((row) => ({ ...row, container: 'attachments' as const })),
    ...storyReferences,
  ];
}

/** Copy referenced legacy local blobs without changing their IDs or tenant key scope. */
export async function migrateLocalServerBlobs(
  references: LocalBlobReference[],
  sourceDirectories: Record<LocalBlobContainer, string>,
  store: LocalBlobObjectStore,
  options: {
    dryRun: boolean;
    onError?: (reference: LocalBlobReference, error: unknown) => void;
  },
): Promise<LocalBlobMigrationResult> {
  const result: LocalBlobMigrationResult = {
    sourceCount: references.length,
    planned: 0,
    inserted: 0,
    skipped: 0,
    missingLocal: 0,
    missingMetadata: 0,
    missingScope: 0,
    conflicts: 0,
    failed: 0,
    dryRun: options.dryRun,
  };
  const seen = new Set<string>();

  for (const reference of references) {
    const id = reference.id.toLowerCase();
    const tenantId = reference.tenantId?.toLowerCase() ?? null;
    const normalized = { ...reference, id, tenantId };
    const key = `${reference.container}:${tenantId ?? 'host'}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);

    if (!GUID.test(id) || (tenantId !== null && !GUID.test(tenantId))) {
      result.failed++;
      options.onError?.(reference, new Error('Blob or tenant ID is not a GUID.'));
      continue;
    }
    if (reference.metadataMissing) {
      result.missingMetadata++;
      continue;
    }
    if (reference.scopeMissing) {
      result.missingScope++;
      continue;
    }

    let body: Buffer;
    try {
      const localPath = join(sourceDirectories[reference.container], id);
      const info = await lstat(localPath);
      if (!info.isFile() || info.isSymbolicLink()) {
        result.failed++;
        options.onError?.(normalized, new Error('Local blob is not a regular file.'));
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
      options.onError?.(normalized, error);
      continue;
    }

    try {
      const target = await store.head(normalized);
      if (target.exists) {
        if (target.size !== body.length) {
          result.conflicts++;
          options.onError?.(
            normalized,
            new Error('Existing S3 object size is different or unavailable.'),
          );
        } else {
          const existingBody = await store.get(normalized);
          if (body.equals(existingBody)) result.skipped++;
          else {
            result.conflicts++;
            options.onError?.(
              normalized,
              new Error('Existing S3 object bytes differ from the local blob.'),
            );
          }
        }
        continue;
      }

      result.planned++;
      if (options.dryRun) continue;
      await store.put(
        normalized,
        body,
        reference.contentType || 'application/octet-stream',
      );
      const uploaded = await store.head(normalized);
      if (!uploaded.exists || uploaded.size !== body.length) {
        result.failed++;
        options.onError?.(
          normalized,
          new Error('S3 object verification failed after upload.'),
        );
        continue;
      }
      const uploadedBody = await store.get(normalized);
      if (!body.equals(uploadedBody)) {
        result.failed++;
        options.onError?.(normalized, new Error('S3 object bytes differ after upload.'));
        continue;
      }
      result.inserted++;
    } catch (error) {
      result.failed++;
      options.onError?.(normalized, error);
    }
  }

  return result;
}

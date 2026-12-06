export interface LegacyMediaFile {
  Id: number;
  AuthorUserName: string | null;
  AuthorEmail: string | null;
  Created: Date;
  DisplayName: string | null;
  FileName: string | null;
  MediaType: string | null;
  Size: number;
  OriginalFileName: string | null;
}

export interface LegacyMediaFileSource {
  listMediaFiles(): Promise<LegacyMediaFile[]>;
}

export interface MigratedUploadedFile {
  id: string;
  title: string | null;
  fileName: string | null;
  contentType: string | null;
  sizeInBytes: number;
  creationTime: Date;
  creatorId: string | null;
  originalFileName: string | null;
}

export interface UploadedFileStore {
  listFileKeys(): Promise<Array<{ creationTime: Date; fileName: string | null }>>;
  listIdentityUsers(): Promise<Array<{ id: string; userName: string | null }>>;
  insertFile(file: MigratedUploadedFile): Promise<void>;
}

export function legacyOriginalFileName(displayName: string | null) {
  if (displayName === null) return null;
  const pieces = displayName.split(' от ');
  if (pieces.length === 0) return displayName;
  let result = '';
  for (let index = 0; index < pieces.length - 1; index++) result += pieces[index];
  return pieces.length === 1 ? displayName : result;
}

function firstUserByName<T extends { userName: string | null }>(rows: T[]) {
  const first = new Map<string | null, T>();
  for (const row of rows) {
    if (!first.has(row.userName)) first.set(row.userName, row);
  }
  return first;
}

export async function migrateLegacyMediaFiles(
  source: LegacyMediaFileSource,
  target: UploadedFileStore,
  options: { dryRun: boolean; createId: () => string },
) {
  const [rows, fileKeys, users] = await Promise.all([
    source.listMediaFiles(),
    target.listFileKeys(),
    target.listIdentityUsers(),
  ]);
  const keyOf = (creationTime: Date, fileName: string | null) =>
    `${creationTime.getTime()}:${fileName ?? ''}`;
  const existing = new Set(fileKeys.map((row) => keyOf(row.creationTime, row.fileName)));
  // The legacy importer uses FirstOrDefault; preserve the first row when
  // duplicate usernames are returned from different tenants.
  const usersByName = firstUserByName(users);
  let planned = 0;
  let inserted = 0;
  let skipped = 0;

  for (const row of rows) {
    const key = keyOf(row.Created, row.FileName);
    if (existing.has(key)) {
      skipped++;
      continue;
    }
    const authorName = row.AuthorUserName?.trim() ? row.AuthorUserName : row.AuthorEmail;
    const author = authorName ? usersByName.get(authorName) : undefined;
    const file: MigratedUploadedFile = {
      id: options.createId(),
      title: row.DisplayName,
      fileName: row.FileName,
      contentType: row.MediaType,
      sizeInBytes: row.Size,
      creationTime: row.Created,
      creatorId: author?.id ?? null,
      originalFileName: row.OriginalFileName ?? legacyOriginalFileName(row.DisplayName),
    };
    planned++;
    if (options.dryRun) continue;
    await target.insertFile(file);
    existing.add(key);
    inserted++;
  }

  return {
    sourceCount: rows.length,
    planned,
    inserted,
    skipped,
    failed: 0,
    dryRun: options.dryRun,
  };
}

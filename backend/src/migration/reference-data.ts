export interface LegacyNamedRow {
  Id: number;
  Name: string | null;
}

export interface NamedRowStore<TargetRow> {
  listNames(): Promise<Array<string | null>>;
  insert(row: TargetRow): Promise<void>;
}

export interface ReferenceMigrationOptions {
  dryRun: boolean;
  logger: { rowFailure(legacyId: number, error: unknown): void };
}

export interface ReferenceMigrationResult {
  sourceCount: number;
  planned: number;
  inserted: number;
  skipped: number;
  failed: number;
  dryRun: boolean;
}

export async function migrateNamedRows<SourceRow extends { Id: number }, TargetRow>(
  sourceRows: SourceRow[],
  target: NamedRowStore<TargetRow>,
  nameOf: (row: SourceRow) => string | null,
  mapRow: (row: SourceRow) => TargetRow,
  options: ReferenceMigrationOptions,
): Promise<ReferenceMigrationResult> {
  const existing = new Set(await target.listNames());
  let planned = 0;
  let inserted = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of sourceRows) {
    if (existing.has(nameOf(row))) {
      skipped++;
      continue;
    }
    planned++;
    if (options.dryRun) continue;

    try {
      await target.insert(mapRow(row));
      inserted++;
    } catch (error) {
      failed++;
      options.logger.rowFailure(row.Id, error);
    }
  }

  return {
    sourceCount: sourceRows.length,
    planned,
    inserted,
    skipped,
    failed,
    dryRun: options.dryRun,
  };
}

export interface LegacyTicketStatus extends LegacyNamedRow {
  DisplayName: string | null;
  IsPublic: boolean;
}

export interface TicketStatusRow {
  id: string;
  name: string | null;
  displayName: string | null;
  isPublic: boolean;
}

export function migrateLegacyTicketStatuses(
  sourceRows: LegacyTicketStatus[],
  target: NamedRowStore<TicketStatusRow>,
  options: ReferenceMigrationOptions & { createId: () => string },
) {
  return migrateNamedRows(
    sourceRows,
    target,
    (row) => row.Name,
    (row) => ({
      id: row.Id === 1 ? '96236a52-d759-40ce-b063-01d8c85abcc4' : options.createId(),
      name: row.Name,
      displayName: row.DisplayName,
      isPublic: row.IsPublic,
    }),
    options,
  );
}

export interface LegacyServicePackage extends LegacyNamedRow {}

export interface ServicePackageRow {
  id: string;
  name: string | null;
}

export function migrateLegacyServicePackages(
  sourceRows: LegacyServicePackage[],
  target: NamedRowStore<ServicePackageRow>,
  options: ReferenceMigrationOptions & { createId: () => string },
) {
  return migrateNamedRows(
    sourceRows,
    target,
    (row) => row.Name,
    (row) => ({ id: options.createId(), name: row.Name }),
    options,
  );
}

export interface LegacyRegion {
  Id: number;
  Code: string | null;
  Title: string | null;
}

export interface LegacyRegionSource {
  listRegions(): Promise<LegacyRegion[]>;
}

export interface RegionStore {
  listNames(): Promise<string[]>;
  insert(id: string, name: string | null, code: string | null): Promise<void>;
}

export interface RegionMigrationLogger {
  rowFailure(legacyId: number, error: unknown): void;
}

export interface RegionMigrationResult {
  sourceCount: number;
  planned: number;
  inserted: number;
  skipped: number;
  failed: number;
  dryRun: boolean;
}

export async function migrateLegacyRegions(
  source: LegacyRegionSource,
  target: RegionStore,
  options: { dryRun: boolean; createId: () => string; logger: RegionMigrationLogger },
): Promise<RegionMigrationResult> {
  const [legacyRegions, existingNames] = await Promise.all([
    source.listRegions(),
    target.listNames(),
  ]);
  const existing = new Set(existingNames);
  let planned = 0;
  let inserted = 0;
  let skipped = 0;
  let failed = 0;

  for (const region of legacyRegions) {
    if (existing.has(region.Title ?? '')) {
      skipped++;
      continue;
    }

    planned++;
    if (options.dryRun) continue;

    try {
      await target.insert(options.createId(), region.Title, region.Code);
      inserted++;
    } catch (error) {
      failed++;
      options.logger.rowFailure(region.Id, error);
    }
  }

  return {
    sourceCount: legacyRegions.length,
    planned,
    inserted,
    skipped,
    failed,
    dryRun: options.dryRun,
  };
}

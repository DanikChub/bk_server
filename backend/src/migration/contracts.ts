export interface LegacyContractRow {
  Id: number;
  ContractEnd: Date;
  ContractNumber: string | null;
  ContractStart: Date;
  IsActive: boolean;
  ContractCreated: Date | null;
  NotSigned: boolean;
  VendorDisplayName: string | null;
  VendorAddress: string | null;
  ServicePackageName: string | null;
}

export interface LegacyContractSource {
  listContracts(): Promise<LegacyContractRow[]>;
}

export interface ContractTarget {
  id: string;
  name: string | null;
  startDate: Date;
  finishDate: Date;
  creationTime: Date;
  tenantId: string;
  statusId: string;
  isArchive: boolean;
  isDraft: boolean;
  servicePackageId: string;
}

export interface ContractStore {
  listContracts(): Promise<Array<{ startDate: Date; finishDate: Date }>>;
  findTenantId(
    displayName: string | null,
    address: string | null,
  ): Promise<string | null>;
  findServicePackageId(name: string | null): Promise<string | null>;
  findStatusId(code: string): Promise<string | null>;
  insertContractWithServicePackage(contract: ContractTarget): Promise<void>;
}

export async function migrateLegacyContracts(
  source: LegacyContractSource,
  target: ContractStore,
  options: { dryRun: boolean; createId: () => string; now?: () => Date },
) {
  const [rows, existingContracts] = await Promise.all([
    source.listContracts(),
    target.listContracts(),
  ]);
  const existing = new Set(
    existingContracts.map(
      (row) => `${row.startDate.getTime()}:${row.finishDate.getTime()}`,
    ),
  );
  const now = (options.now ?? (() => new Date()))();
  let planned = 0;
  let inserted = 0;
  let skipped = 0;

  for (const row of rows) {
    const key = `${row.ContractStart.getTime()}:${row.ContractEnd.getTime()}`;
    if (existing.has(key)) {
      skipped++;
      continue;
    }

    const tenantId = await target.findTenantId(row.VendorDisplayName, row.VendorAddress);
    if (!tenantId)
      throw new Error(`Legacy contract ${row.Id} has no matching tenant profile.`);
    const servicePackageId = await target.findServicePackageId(row.ServicePackageName);
    if (!servicePackageId)
      throw new Error(`Legacy contract ${row.Id} has no matching service package.`);
    const statusCode =
      row.ContractCreated === null
        ? 'draft'
        : now > row.ContractEnd
          ? 'complete'
          : 'in progress';
    const statusId = await target.findStatusId(statusCode);
    if (!statusId)
      throw new Error(`Target contract status ${statusCode} has not been imported.`);

    planned++;
    if (options.dryRun) continue;

    await target.insertContractWithServicePackage({
      id: options.createId(),
      name: row.ContractNumber ?? 'Contract',
      startDate: row.ContractStart,
      finishDate: row.ContractEnd,
      creationTime: row.ContractCreated ?? row.ContractStart,
      tenantId,
      statusId,
      isArchive: !row.IsActive,
      isDraft: row.NotSigned,
      servicePackageId,
    });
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

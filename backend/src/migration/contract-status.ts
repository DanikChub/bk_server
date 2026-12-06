export const LEGACY_PROGRESS_CONTRACT_STATUS_ID = '3ad2fde8-8542-9432-b650-cea5967ee1bd';

export interface ContractStatusStore {
  listCodes(): Promise<Array<string | null>>;
  insert(row: { id: string; title: string; code: string }): Promise<void>;
}

const LEGACY_CONTRACT_STATUSES = [
  {
    id: LEGACY_PROGRESS_CONTRACT_STATUS_ID,
    title: 'В ходе выполнения',
    code: 'in progress',
  },
  { title: 'Отменён', code: 'cancel' },
  { title: 'Выполнен', code: 'complete' },
  { title: 'Черновик', code: 'draft' },
] as const;

export async function migrateLegacyContractStatuses(
  target: ContractStatusStore,
  options: { dryRun: boolean; createId: () => string },
) {
  const existingCodes = new Set(await target.listCodes());
  let planned = 0;
  let inserted = 0;
  let skipped = 0;

  for (const status of LEGACY_CONTRACT_STATUSES) {
    if (existingCodes.has(status.code)) {
      skipped++;
      continue;
    }

    planned++;
    if (options.dryRun) continue;

    await target.insert({
      id: 'id' in status ? status.id : options.createId(),
      title: status.title,
      code: status.code,
    });
    inserted++;
  }

  return {
    sourceCount: LEGACY_CONTRACT_STATUSES.length,
    planned,
    inserted,
    skipped,
    failed: 0,
    dryRun: options.dryRun,
  };
}

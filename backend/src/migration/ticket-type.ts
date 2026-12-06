export const LEGACY_NEW_TICKET_TYPE_ID = 'a736e1b2-3ad6-471f-971f-d2a27f86a417';

export interface TicketTypeStore {
  exists(id: string): Promise<boolean>;
  insert(id: string, name: string): Promise<void>;
}

export async function ensureLegacyNewTicketType(
  target: TicketTypeStore,
  dryRun: boolean,
) {
  if (await target.exists(LEGACY_NEW_TICKET_TYPE_ID)) {
    return {
      sourceCount: 1,
      planned: 0,
      inserted: 0,
      skipped: 1,
      failed: 0,
      dryRun,
    };
  }

  if (dryRun) {
    return {
      sourceCount: 1,
      planned: 1,
      inserted: 0,
      skipped: 0,
      failed: 0,
      dryRun,
    };
  }

  await target.insert(LEGACY_NEW_TICKET_TYPE_ID, 'New');
  return {
    sourceCount: 1,
    planned: 1,
    inserted: 1,
    skipped: 0,
    failed: 0,
    dryRun,
  };
}

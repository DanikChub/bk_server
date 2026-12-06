export const LEGACY_TICKET_TYPE_ID = 'a736e1b2-3ad6-471f-971f-d2a27f86a417';

export interface LegacyTicketRow {
  Id: number;
  Subject: string | null;
  Body: string | null;
  Created: Date;
  Updated: Date;
  DueDate: Date;
  Rating: number;
  StatusName: string | null;
  AuthorUserName: string | null;
  AuthorEmail: string | null;
  AssignedUserName: string | null;
  AssignedEmail: string | null;
}

export interface LegacyTicketSource {
  listTicketBatch(afterId: number, batchSize: number): Promise<LegacyTicketRow[]>;
  getMaximumTicketId(): Promise<number | null>;
}

export interface TicketIdentityUser {
  id: string;
  userName: string | null;
  tenantId: string | null;
}

export interface TicketCustomerProfile {
  id: string;
  userName: string | null;
}

export interface TicketStatusMapping {
  id: string;
  name: string | null;
}

export interface MigratedTicket {
  id: number;
  subject: string;
  description: string;
  ticketTypeId: string;
  ticketStatusId: string;
  tenantId: string | null;
  customerUserProfileId: string | null;
  creationTime: Date;
  lastModificationTime: Date;
  dueDate: Date;
  rating: number;
  creatorId: string | null;
}

export interface TicketStore {
  listTicketIds(): Promise<number[]>;
  listIdentityUsers(): Promise<TicketIdentityUser[]>;
  listCustomerProfiles(): Promise<TicketCustomerProfile[]>;
  listTicketStatuses(): Promise<TicketStatusMapping[]>;
  insertTicket(ticket: MigratedTicket): Promise<void>;
  restartTicketSequence(nextId: number): Promise<void>;
}

export interface TicketMigrationOptions {
  dryRun: boolean;
  batchSize?: number;
  repairSequence?: boolean;
}

const username = (value: string | null) => (value?.trim() ? value : null);

function firstByName<T extends { userName: string | null }>(rows: T[]) {
  const values = new Map<string | null, T>();
  for (const row of rows) {
    if (!values.has(row.userName)) values.set(row.userName, row);
  }
  return values;
}

function firstStatusByName(rows: TicketStatusMapping[]) {
  const values = new Map<string | null, TicketStatusMapping>();
  for (const row of rows) {
    if (!values.has(row.name)) values.set(row.name, row);
  }
  return values;
}

export async function migrateLegacyTickets(
  source: LegacyTicketSource,
  target: TicketStore,
  options: TicketMigrationOptions,
) {
  const batchSize = options.batchSize ?? 10_000;
  if (!Number.isInteger(batchSize) || batchSize < 1)
    throw new Error('Ticket batch size must be a positive integer.');

  const [existingIds, users, profiles, statuses] = await Promise.all([
    target.listTicketIds(),
    target.listIdentityUsers(),
    target.listCustomerProfiles(),
    target.listTicketStatuses(),
  ]);
  const existing = new Set(existingIds);
  // The legacy migration used FirstOrDefault for each lookup. Preserve the
  // first row when usernames/status names repeat across tenant scopes.
  const usersByName = firstByName(users);
  const profilesByName = firstByName(profiles);
  const statusByName = firstStatusByName(statuses);
  let sourceCount = 0;
  let planned = 0;
  let inserted = 0;
  let skipped = 0;
  let afterId = 0;

  while (true) {
    const batch = await source.listTicketBatch(afterId, batchSize);
    if (batch.length === 0) break;
    sourceCount += batch.length;

    for (const row of batch) {
      if (!Number.isInteger(row.Id) || row.Id <= afterId)
        throw new Error('Legacy ticket batch must be strictly ordered by ascending ID.');
      afterId = row.Id;
      if (existing.has(row.Id)) {
        skipped++;
        continue;
      }

      const authorName = username(row.AuthorUserName) ?? row.AuthorEmail;
      const assignedName = username(row.AssignedUserName) ?? row.AssignedEmail;
      const author = authorName ? usersByName.get(authorName) : undefined;
      const assigned = assignedName ? profilesByName.get(assignedName) : undefined;
      const status = statusByName.get(row.StatusName);
      if (!status)
        throw new Error(
          `Ticket ${row.Id} has no target status matching its legacy status.`,
        );

      const ticket: MigratedTicket = {
        id: row.Id,
        subject: row.Subject ?? '',
        description: row.Body ?? '',
        ticketTypeId: LEGACY_TICKET_TYPE_ID,
        ticketStatusId: status.id,
        tenantId: author?.tenantId ?? null,
        customerUserProfileId: assigned?.id ?? null,
        creationTime: row.Created,
        lastModificationTime: row.Updated,
        dueDate: row.DueDate,
        rating: row.Rating,
        creatorId: author?.id ?? null,
      };
      planned++;
      if (options.dryRun) continue;
      await target.insertTicket(ticket);
      existing.add(row.Id);
      inserted++;
    }
  }

  let nextSequenceId: number | null = null;
  if (options.repairSequence !== false) {
    const maximumId = await source.getMaximumTicketId();
    if (maximumId !== null) {
      nextSequenceId = maximumId + 1;
      if (!options.dryRun) await target.restartTicketSequence(nextSequenceId);
    }
  }

  return {
    sourceCount,
    planned,
    inserted,
    skipped,
    failed: 0,
    dryRun: options.dryRun,
    nextSequenceId,
  };
}

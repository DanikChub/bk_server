export interface LegacyTicketHistory {
  Id: number;
  AuthorUserName: string | null;
  AuthorEmail: string | null;
  Comment: string | null;
  Created: Date;
  StatusName: string | null;
  TicketId: number | null;
  IsCustomerMessage: boolean;
}

export interface LegacyTicketHistorySource {
  listHistoryBatch(afterId: number, batchSize: number): Promise<LegacyTicketHistory[]>;
}

export interface TicketHistoryStore {
  listHistoryKeys(): Promise<Array<{ creationTime: Date; description: string | null }>>;
  listIdentityUsers(): Promise<Array<{ id: string; userName: string | null }>>;
  listStatuses(): Promise<Array<{ id: string; name: string | null }>>;
  insertHistory(history: {
    id: string;
    description: string | null;
    ticketId: number;
    creationTime: Date;
    creatorId: string | null;
    statusId: string;
    type: number;
  }): Promise<void>;
}

function firstByName<T extends { userName: string | null }>(rows: T[]) {
  const first = new Map<string | null, T>();
  for (const row of rows) {
    if (!first.has(row.userName)) first.set(row.userName, row);
  }
  return first;
}

function firstStatusByName(rows: Array<{ id: string; name: string | null }>) {
  const first = new Map<string | null, (typeof rows)[number]>();
  for (const row of rows) {
    if (!first.has(row.name)) first.set(row.name, row);
  }
  return first;
}

export async function migrateLegacyTicketHistory(
  source: LegacyTicketHistorySource,
  target: TicketHistoryStore,
  options: { dryRun: boolean; createId: () => string; batchSize?: number },
) {
  const batchSize = options.batchSize ?? 8_000;
  if (!Number.isInteger(batchSize) || batchSize < 1)
    throw new Error('Ticket history batch size must be a positive integer.');

  const [historyKeys, users, statuses] = await Promise.all([
    target.listHistoryKeys(),
    target.listIdentityUsers(),
    target.listStatuses(),
  ]);
  const keyOf = (creationTime: Date, description: string | null) =>
    `${creationTime.getTime()}:${description ?? ''}`;
  const existing = new Set(
    historyKeys.map((row) => keyOf(row.creationTime, row.description)),
  );
  // C# resolves both collections with FirstOrDefault, so duplicate names
  // must retain the first source-order match.
  const userByName = firstByName(users);
  const statusByName = firstStatusByName(statuses);
  let sourceCount = 0;
  let planned = 0;
  let inserted = 0;
  let skipped = 0;
  let afterId = 0;

  while (true) {
    const batch = await source.listHistoryBatch(afterId, batchSize);
    if (batch.length === 0) break;
    sourceCount += batch.length;

    for (const row of batch) {
      if (!Number.isInteger(row.Id) || row.Id <= afterId)
        throw new Error(
          'Legacy ticket history batch must be strictly ordered by ascending ID.',
        );
      afterId = row.Id;
      const key = keyOf(row.Created, row.Comment);
      if (existing.has(key)) {
        skipped++;
        continue;
      }
      if (row.TicketId === null)
        throw new Error(`Legacy ticket history ${row.Id} has no ticket ID.`);
      const authorName = row.AuthorUserName?.trim()
        ? row.AuthorUserName
        : row.AuthorEmail;
      const author = authorName ? userByName.get(authorName) : undefined;
      const status = statusByName.get(row.StatusName);
      if (!status)
        throw new Error(
          `Ticket history ${row.Id} has no target status matching its legacy status.`,
        );
      planned++;
      if (options.dryRun) continue;
      await target.insertHistory({
        id: options.createId(),
        description: row.Comment,
        ticketId: row.TicketId,
        creationTime: row.Created,
        creatorId: author?.id ?? null,
        statusId: status.id,
        type: row.IsCustomerMessage ? 0 : 1,
      });
      existing.add(key);
      inserted++;
    }
  }

  return {
    sourceCount,
    planned,
    inserted,
    skipped,
    failed: 0,
    dryRun: options.dryRun,
  };
}

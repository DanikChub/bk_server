export interface LegacyTicketHistoryAttachment {
  Id: number;
  Size: number;
  Created: Date;
  TicketId: number | null;
  Comment: string | null;
}

export interface LegacyTicketHistoryAttachmentSource {
  listHistoryAttachmentBatch(
    afterId: number,
    batchSize: number,
  ): Promise<LegacyTicketHistoryAttachment[]>;
}

export interface TicketHistoryAttachmentStore {
  listFiles(): Promise<Array<{ id: string; sizeInBytes: string; creationTime: Date }>>;
  listHistory(): Promise<
    Array<{ id: string; ticketId: number; description: string | null }>
  >;
  listAttachmentKeys(): Promise<Array<{ historyId: string; fileId: string }>>;
  insertAttachment(historyId: string, fileId: string): Promise<void>;
}

const minute = (date: Date) => date.toISOString().slice(0, 16);

function firstByKey<T>(rows: T[], keyOf: (row: T) => string) {
  const first = new Map<string, T>();
  for (const row of rows) {
    const key = keyOf(row);
    if (!first.has(key)) first.set(key, row);
  }
  return first;
}

export async function migrateLegacyTicketHistoryAttachments(
  source: LegacyTicketHistoryAttachmentSource,
  target: TicketHistoryAttachmentStore,
  options: { dryRun: boolean; batchSize?: number },
) {
  const batchSize = options.batchSize ?? 8_000;
  if (!Number.isInteger(batchSize) || batchSize < 1)
    throw new Error('Ticket history attachment batch size must be a positive integer.');

  const [files, histories, attachmentKeys] = await Promise.all([
    target.listFiles(),
    target.listHistory(),
    target.listAttachmentKeys(),
  ]);
  // The legacy implementation resolves both lists with FirstOrDefault.
  const fileByKey = firstByKey(
    files,
    (file) => `${file.sizeInBytes}:${minute(file.creationTime)}`,
  );
  const historyByKey = firstByKey(
    histories,
    (history) => `${history.ticketId}:${history.description ?? ''}`,
  );
  const existing = new Set(
    attachmentKeys.map((attachment) => `${attachment.historyId}:${attachment.fileId}`),
  );
  let sourceCount = 0;
  let planned = 0;
  let inserted = 0;
  let skipped = 0;
  let missingFiles = 0;
  let missingHistories = 0;
  let afterId = 0;

  while (true) {
    const batch = await source.listHistoryAttachmentBatch(afterId, batchSize);
    if (batch.length === 0) break;
    sourceCount += batch.length;

    for (const row of batch) {
      if (!Number.isInteger(row.Id) || row.Id <= afterId)
        throw new Error(
          'Legacy ticket history attachment batch must be strictly ordered by ascending ID.',
        );
      afterId = row.Id;
      const file = fileByKey.get(`${row.Size}:${minute(row.Created)}`);
      const history =
        row.TicketId === null
          ? undefined
          : historyByKey.get(`${row.TicketId}:${row.Comment ?? ''}`);
      if (!file) missingFiles++;
      if (!history) missingHistories++;
      if (!file || !history) continue;

      const key = `${history.id}:${file.id}`;
      if (existing.has(key)) {
        skipped++;
        continue;
      }
      planned++;
      if (options.dryRun) continue;
      await target.insertAttachment(history.id, file.id);
      existing.add(key);
      inserted++;
    }
  }

  return {
    sourceCount,
    planned,
    inserted,
    skipped,
    missingFiles,
    missingHistories,
    failed: 0,
    dryRun: options.dryRun,
  };
}

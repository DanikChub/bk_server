export interface LegacyTicketAttachment {
  Id: number;
  TicketId: number;
  MediaCreated: Date;
  MediaFileName: string | null;
}

export interface LegacyTicketAttachmentSource {
  listAttachmentBatch(
    afterId: number,
    batchSize: number,
  ): Promise<LegacyTicketAttachment[]>;
}

export interface TicketAttachmentFile {
  id: string;
  creationTime: Date;
  fileName: string | null;
}

export interface TicketAttachmentStore {
  listFiles(): Promise<TicketAttachmentFile[]>;
  listTicketAttachmentKeys(): Promise<Array<{ ticketId: number; fileId: string }>>;
  attachFile(ticketId: number, fileId: string): Promise<void>;
}

export async function migrateLegacyTicketAttachments(
  source: LegacyTicketAttachmentSource,
  target: TicketAttachmentStore,
  options: { dryRun: boolean; batchSize?: number },
) {
  const batchSize = options.batchSize ?? 10_000;
  if (!Number.isInteger(batchSize) || batchSize < 1)
    throw new Error('Ticket attachment batch size must be a positive integer.');

  const [files, attachmentKeys] = await Promise.all([
    target.listFiles(),
    target.listTicketAttachmentKeys(),
  ]);
  const fileKey = (creationTime: Date, fileName: string | null) =>
    `${creationTime.getTime()}:${fileName ?? ''}`;
  const fileByKey = new Map<string, TicketAttachmentFile>();
  for (const file of files) {
    const key = fileKey(file.creationTime, file.fileName);
    if (!fileByKey.has(key)) fileByKey.set(key, file);
  }
  const existing = new Set(attachmentKeys.map((row) => `${row.ticketId}:${row.fileId}`));
  let sourceCount = 0;
  let planned = 0;
  let inserted = 0;
  let skipped = 0;
  let missingFiles = 0;
  let afterId = 0;

  while (true) {
    const batch = await source.listAttachmentBatch(afterId, batchSize);
    if (batch.length === 0) break;
    sourceCount += batch.length;

    for (const row of batch) {
      if (!Number.isInteger(row.Id) || row.Id <= afterId)
        throw new Error(
          'Legacy ticket attachment batch must be strictly ordered by ascending ID.',
        );
      afterId = row.Id;
      const file = fileByKey.get(fileKey(row.MediaCreated, row.MediaFileName));
      if (!file) {
        missingFiles++;
        continue;
      }
      const key = `${row.TicketId}:${file.id}`;
      if (existing.has(key)) {
        skipped++;
        continue;
      }
      planned++;
      if (options.dryRun) continue;
      await target.attachFile(row.TicketId, file.id);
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
    failed: 0,
    dryRun: options.dryRun,
  };
}

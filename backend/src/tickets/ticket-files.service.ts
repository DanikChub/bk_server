import { ZipArchive } from 'archiver';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { Prisma } from '../generated/prisma/client';
import { Principal } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';
import { deleteObject, getObject, putObject } from '../storage/s3';
import { TicketFilesQueryDto } from './tickets.dto';
import { TicketUpload } from './ticket-upload';

const hiddenHistory = { isDeleted: false };

function safeFileName(fileName: string | null, fileId: string) {
  return (fileName || fileId).replace(/[\\/\x00-\x1f\x7f]/g, '_');
}

function legacyZipTimestamp(date = new Date()) {
  return date.toISOString().slice(0, 16).replace(/[-T:]/g, '_');
}

export function attachmentDisposition(fileName: string | null, fileId: string) {
  const safe = safeFileName(fileName, fileId);
  const encoded = encodeURIComponent(safe).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="download"; filename*=UTF-8''${encoded}`;
}

@Injectable()
export class TicketFilesService {
  constructor(private readonly prisma: PrismaService) {}

  private async visibleTicket(
    ticketId: string,
    principal: Principal,
    legacyUnscoped = false,
  ) {
    if (!/^\d+$/.test(ticketId)) {
      throw new BadRequestException('Некорректный номер заявки.');
    }
    if (!legacyUnscoped && !principal.permissions.includes('TicketAttachments.Get')) {
      throw new ForbiddenException('Недостаточно прав.');
    }

    const ticket = await this.prisma.tickets.findFirst({
      where: { id: BigInt(ticketId), isDeleted: false },
      select: {
        id: true,
        tenantId: true,
        creatorId: true,
        ticketStatuses: { select: { name: true, isPublic: true } },
      },
    });
    if (!ticket) throw new NotFoundException('Заявка не найдена.');

    if (principal.tenantId && !legacyUnscoped) {
      const visibleStatus =
        ticket.ticketStatuses.isPublic && ticket.ticketStatuses.name !== 'Draft';
      if (
        ticket.tenantId !== principal.tenantId ||
        (!visibleStatus && ticket.creatorId !== principal.id)
      ) {
        throw new NotFoundException('Заявка не найдена.');
      }
    }
    return ticket;
  }

  private visibleHistory(principal: Principal) {
    return {
      ...hiddenHistory,
      ...(principal.tenantId ? { isInternal: false, type: { not: 5 } } : {}),
    };
  }

  private async selectedFiles(
    ticketId: string,
    query: TicketFilesQueryDto,
    principal: Principal,
  ) {
    const ticket = await this.visibleTicket(ticketId, principal);
    const numericTicketId = BigInt(ticketId);
    let where: Prisma.UploadedFilesWhereInput;

    if (query.scope === 'ticket') {
      where = {
        ticketAttachments: { some: { ticketId: numericTicketId } },
      };
    } else if (query.scope === 'history') {
      if (!query.historyId) {
        throw new BadRequestException('Не указан идентификатор сообщения.');
      }
      if (!/^[0-9a-f-]{36}$/i.test(query.historyId)) {
        throw new BadRequestException('Некорректный идентификатор сообщения.');
      }
      const history = await this.prisma.ticketHistory.findFirst({
        where: {
          id: query.historyId,
          ticketId: numericTicketId,
          ...this.visibleHistory(principal),
        },
        select: { id: true },
      });
      if (!history) throw new NotFoundException('Сообщение не найдено.');
      where = {
        ticketHistoryAttachments: {
          some: { ticketHistoryId: query.historyId },
        },
      };
    } else {
      where = {
        OR: [
          { ticketAttachments: { some: { ticketId: numericTicketId } } },
          {
            ticketHistoryAttachments: {
              some: {
                ticketHistory: {
                  is: {
                    ticketId: numericTicketId,
                    ...this.visibleHistory(principal),
                  },
                },
              },
            },
          },
        ],
      };
    }

    const files = await this.prisma.uploadedFiles.findMany({
      where,
      select: {
        id: true,
        fileName: true,
        contentType: true,
        sizeInBytes: true,
        creationTime: true,
      },
      orderBy: [{ creationTime: 'asc' }, { id: 'asc' }],
    });
    return { ticket, files };
  }

  async list(ticketId: string, query: TicketFilesQueryDto, principal: Principal) {
    const { files } = await this.selectedFiles(ticketId, query, principal);
    return files.map((file) => ({
      Id: file.id,
      FileName: file.fileName,
      OriginalFileName: file.fileName,
      ContentType: file.contentType,
      SizeInBytes: file.sizeInBytes.toString(),
      CreationTime: file.creationTime,
    }));
  }

  async upload(
    ticketId: string,
    historyId: string | undefined,
    uploads: TicketUpload[],
    principal: Principal,
    options: { legacyUnscoped?: boolean } = {},
  ) {
    if (!/^\d+$/.test(ticketId)) {
      throw new BadRequestException('Некорректный номер заявки.');
    }
    if (
      !options.legacyUnscoped &&
      !principal.permissions.includes('TicketAttachments.Create')
    ) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (!uploads.length || uploads.length > 30) {
      throw new BadRequestException('Укажите от 1 до 30 файлов.');
    }
    if (historyId && !/^[0-9a-f-]{36}$/i.test(historyId)) {
      throw new BadRequestException('Некорректный идентификатор сообщения.');
    }

    const ticket = await this.visibleTicket(ticketId, principal, options.legacyUnscoped);
    const numericTicketId = BigInt(ticketId);
    if (historyId) {
      const history = await this.prisma.ticketHistory.findFirst({
        where: {
          id: historyId,
          ticketId: numericTicketId,
          ...this.visibleHistory(principal),
        },
        select: { id: true, creatorId: true },
      });
      if (!history) throw new NotFoundException('Сообщение не найдено.');
      if (principal.tenantId && history.creatorId !== principal.id) {
        throw new ForbiddenException('Недоступное сообщение.');
      }
    }

    const incomingBytes = uploads.reduce((sum, file) => sum + file.size, 0);
    if (uploads.some((file) => !file.originalname || file.originalname.length > 1024)) {
      throw new BadRequestException('Недопустимое имя файла.');
    }
    if (incomingBytes > 50 * 1024 * 1024) {
      throw new PayloadTooLargeException('Размер вложений превышает 50 МБ.');
    }

    if (options.legacyUnscoped) {
      if (historyId)
        throw new BadRequestException('Недопустимый идентификатор сообщения.');
      return this.uploadLegacyUnscoped(ticketId, uploads, principal);
    }

    const stored: string[] = [];
    try {
      const results: Array<{
        id: string;
        title: string;
        fileName: string;
        originalFileName: string;
        contentType: string;
        sizeInBytes: bigint;
        creationTime: Date;
        creatorId: string;
        storageProvider: string;
      }> = [];
      for (const upload of uploads) {
        const id = randomUUID();
        const contentType = (upload.mimetype || 'application/octet-stream').slice(
          0,
          1024,
        );
        stored.push(id);
        await putObject('attachments', ticket.tenantId, id, upload.buffer, contentType);
        results.push({
          id,
          title: upload.originalname,
          fileName: upload.originalname,
          originalFileName: upload.originalname,
          contentType,
          sizeInBytes: BigInt(upload.size),
          creationTime: new Date(),
          creatorId: principal.id,
          storageProvider: 'S3',
        });
      }

      await this.prisma.$transaction(async (tx) => {
        for (const file of results) {
          await tx.uploadedFiles.create({ data: file });
          if (historyId) {
            await tx.ticketHistoryAttachments.create({
              data: { ticketHistoryId: historyId, uploadedFileId: file.id },
            });
          } else {
            await tx.ticketAttachments.create({
              data: { ticketId: numericTicketId, uploadedFileId: file.id },
            });
          }
        }
        if (!historyId) {
          await tx.tickets.update({
            where: { id: numericTicketId },
            data: { attachmentsCount: { increment: uploads.length } },
          });
        }
      });
      return results.map((file) => ({
        Id: file.id,
        FileName: file.fileName,
        OriginalFileName: file.originalFileName,
        ContentType: file.contentType,
        SizeInBytes: file.sizeInBytes.toString(),
      }));
    } catch (error) {
      for (const id of stored) {
        try {
          if (
            !(await this.prisma.uploadedFiles.findUnique({
              where: { id },
              select: { id: true },
            }))
          ) {
            await deleteObject('attachments', ticket.tenantId, id);
          }
        } catch {
          // A failed cleanup is recoverable from the uploaded file metadata and storage key.
        }
      }
      throw error;
    }
  }

  private legacyAttachmentTitle(fileName: string) {
    const parts = new Intl.DateTimeFormat('ru-RU', {
      timeZone: 'Europe/Moscow',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const part = (type: string) =>
      parts.find((value) => value.type === type)?.value ?? '';
    return `${fileName} от ${part('day')}.${part('month')}.${part('year')} ${part('hour')}:${part('minute')}`;
  }

  private async uploadLegacyUnscoped(
    ticketId: string,
    uploads: TicketUpload[],
    principal: Principal,
  ) {
    const ticket = await this.prisma.tickets.findFirst({
      where: { id: BigInt(ticketId), isDeleted: false },
      select: { id: true, tenantId: true },
    });
    if (!ticket) throw new NotFoundException('Заявка не найдена.');

    const result = [];
    for (const upload of uploads) {
      if (!upload.originalname || upload.originalname.length > 1024) {
        throw new BadRequestException('Недопустимое имя файла.');
      }
      const id = randomUUID();
      const contentType = upload.mimetype || null;
      try {
        await this.prisma.$transaction(async (tx) => {
          await tx.uploadedFiles.create({
            data: {
              id,
              title: this.legacyAttachmentTitle(upload.originalname),
              fileName: upload.originalname,
              contentType,
              sizeInBytes: BigInt(upload.size),
              creationTime: new Date(),
              creatorId: principal.id,
              originalFileName: null,
              storageProvider: null,
            },
          });
          await tx.ticketAttachments.create({
            data: { ticketId: ticket.id, uploadedFileId: id },
          });
          await tx.tickets.update({
            where: { id: ticket.id },
            data: { attachmentsCount: { increment: 1 } },
          });
          await putObject(
            'attachments',
            ticket.tenantId,
            id,
            upload.buffer,
            contentType ?? 'application/octet-stream',
          );
        });
      } catch (error) {
        try {
          const metadata = await this.prisma.uploadedFiles.findUnique({
            where: { id },
            select: { id: true },
          });
          if (!metadata) {
            await deleteObject('attachments', ticket.tenantId, id);
          }
        } catch {
          console.error('Failed to clean up legacy ticket attachment:', id);
        }
        throw error;
      }
      result.push({
        Id: id,
        FileName: upload.originalname,
        OriginalFileName: null,
        ContentType: contentType,
        SizeInBytes: String(upload.size),
      });
    }
    return result;
  }

  async download(ticketId: string, fileId: string, principal: Principal) {
    if (!/^[0-9a-f-]{36}$/i.test(fileId)) {
      throw new BadRequestException('Некорректный идентификатор файла.');
    }
    const { ticket, files } = await this.selectedFiles(
      ticketId,
      { scope: 'all' },
      principal,
    );
    const file = files.find((item) => item.id === fileId);
    if (!file) throw new NotFoundException('Файл не найден.');
    return {
      file,
      stream: await getObject('attachments', ticket.tenantId, file.id),
      disposition: attachmentDisposition(file.fileName, file.id),
      contentType:
        file.contentType && /^[\w.+-]+\/[\w.+-]+$/.test(file.contentType)
          ? file.contentType
          : 'application/octet-stream',
    };
  }

  async zip(ticketId: string, query: TicketFilesQueryDto, principal: Principal) {
    const { ticket, files } = await this.selectedFiles(ticketId, query, principal);
    const archive = new ZipArchive({ zlib: { level: 5 } });
    const tolerateMissingObjects = !query.scope || query.scope === 'all';

    void (async () => {
      try {
        for (const file of files) {
          const entryName = safeFileName(file.fileName, file.id);
          if (!tolerateMissingObjects) {
            archive.append(await getObject('attachments', ticket.tenantId, file.id), {
              name: entryName,
            });
            continue;
          }

          try {
            const source = await getObject('attachments', ticket.tenantId, file.id);
            const resilientSource = new PassThrough();
            source.once('error', () => resilientSource.end());
            source.pipe(resilientSource);
            archive.append(resilientSource, { name: entryName });
          } catch {
            archive.append(Buffer.alloc(0), { name: entryName });
          }
        }
        await archive.finalize();
      } catch (error) {
        archive.destroy(error as Error);
      }
    })();

    return {
      archive,
      fileName:
        query.scope === 'history'
          ? `attachments_${legacyZipTimestamp()}.zip`
          : `${ticketId}_${legacyZipTimestamp()}.zip`,
    };
  }
}

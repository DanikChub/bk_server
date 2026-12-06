import PDFDocument from 'pdfkit';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PassThrough } from 'node:stream';
import { TicketsService } from './tickets.service';
import { Principal } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';
import { attachmentDisposition } from './ticket-files.service';

const months = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

function printable(value: unknown) {
  return String(value ?? '')
    .replace(/<\/(p|div|li|h[1-6])\s*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, code: string) => {
      const point = Number(code);
      return point <= 0x10ffff ? String.fromCodePoint(point) : '';
    })
    .replace(/&#x([\da-f]+);/gi, (_match, code: string) => {
      const point = Number.parseInt(code, 16);
      return point <= 0x10ffff ? String.fromCodePoint(point) : '';
    })
    .replace(/[\t\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

function formatDate(value: unknown, includeTime = true) {
  if (!value) return '—';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('ru-RU', {
    timeZone: 'Europe/Moscow',
    ...(includeTime
      ? { dateStyle: 'short' as const, timeStyle: 'short' as const }
      : { dateStyle: 'short' as const }),
  });
}

export function legacyPdfServicePackageText(
  serializedPackages: unknown,
  activePackages: Array<Record<string, unknown>>,
) {
  if (typeof serializedPackages !== 'string' || serializedPackages.length === 0) {
    return 'Нет пакетов услуг';
  }

  try {
    const snapshot: unknown = JSON.parse(serializedPackages);
    if (Array.isArray(snapshot) && snapshot.length > 0) {
      const names = snapshot
        .map((item) => {
          if (!item || typeof item !== 'object') return '';
          const value = item as Record<string, unknown>;
          return String(value.Name ?? value.name ?? '').trim();
        })
        .filter(Boolean);
      if (names.length > 0) return names.join(', ');
    }
    return String(activePackages[0]?.Name ?? 'Отсутствует');
  } catch {
    return 'Не удалось отобразить пакеты услуг';
  }
}

@Injectable()
export class TicketPdfService {
  constructor(
    private readonly tickets: TicketsService,
    private readonly prisma: PrismaService,
  ) {}

  async generateFileStream(ticketId: string, fileId: string, principal: Principal) {
    if (!principal.permissions.includes('TicketAttachments.Get')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    const uploadedFile = await this.prisma.uploadedFiles.findUnique({
      where: { id: fileId },
      select: { fileName: true, contentType: true },
    });
    if (!uploadedFile) throw new NotFoundException('Файл не найден.');

    const ticket = (await this.tickets.details(ticketId, principal, {
      legacyAttachmentScope: true,
    })) as Record<string, unknown> & {
      history: Array<Record<string, unknown>>;
      packages: Array<Record<string, unknown>>;
      status: Record<string, unknown> | null;
      type: Record<string, unknown> | null;
      section: Record<string, unknown> | null;
      customer: Record<string, unknown> | null;
      specialist: Record<string, unknown> | null;
      creator: Record<string, unknown> | null;
    };

    const activePackages = await this.activePackages(ticket.TenantId);
    return {
      stream: this.renderPdf(ticket, ticketId, activePackages),
      disposition: attachmentDisposition(uploadedFile.fileName, fileId),
      contentType:
        uploadedFile.contentType && /^[\w.+-]+\/[\w.+-]+$/.test(uploadedFile.contentType)
          ? uploadedFile.contentType
          : 'application/pdf',
    };
  }

  async generate(id: string, principal: Principal) {
    const ticket = (await this.tickets.details(id, principal)) as Record<
      string,
      unknown
    > & {
      history: Array<Record<string, unknown>>;
      packages: Array<Record<string, unknown>>;
      status: Record<string, unknown> | null;
      type: Record<string, unknown> | null;
      section: Record<string, unknown> | null;
      customer: Record<string, unknown> | null;
      specialist: Record<string, unknown> | null;
      creator: Record<string, unknown> | null;
    };
    const activePackages = await this.activePackages(ticket.TenantId);
    return this.renderPdf(ticket, id, activePackages);
  }

  private async activePackages(tenantId: unknown) {
    if (typeof tenantId !== 'string' || !tenantId) return [];
    const links = await this.prisma.contractServicePackages.findMany({
      where: { contracts: { tenantId } },
      select: { servicePackages: { select: { name: true } } },
    });
    const seen = new Set<string>();
    return links.flatMap(({ servicePackages }) => {
      const name = servicePackages.name;
      if (!name || seen.has(name)) return [];
      seen.add(name);
      return [{ Name: name }];
    });
  }

  private renderPdf(
    ticket: Record<string, unknown> & {
      history: Array<Record<string, unknown>>;
      packages: Array<Record<string, unknown>>;
      status: Record<string, unknown> | null;
      type: Record<string, unknown> | null;
      section: Record<string, unknown> | null;
      customer: Record<string, unknown> | null;
      specialist: Record<string, unknown> | null;
      creator: Record<string, unknown> | null;
    },
    id: string,
    activePackages: Array<Record<string, unknown>>,
  ) {
    const document = new PDFDocument({ size: 'A4', margin: 45 });
    const stream = new PassThrough();
    document.pipe(stream);
    document.font(`${process.cwd()}/assets/open-sans.ttf`);

    document.fontSize(18).text(`Заявка № ${id}`, { continued: false }).moveDown(0.7);
    document.fontSize(9);
    const status = ticket.status as Record<string, unknown> | null;
    const type = ticket.type as Record<string, unknown> | null;
    const section = ticket.section as Record<string, unknown> | null;
    const customer = ticket.customer as Record<string, unknown> | null;
    const specialist = ticket.specialist as Record<string, unknown> | null;
    const packages = ticket.packages as Array<Record<string, unknown>>;
    const creator = ticket.creator as Record<string, unknown> | null;
    const facts: Array<[string, unknown]> = [
      ['Клиент', customer?.LongName ?? customer?.ShortName],
      [
        'Автор',
        [creator?.LastName, creator?.FirstName, creator?.MiddleName]
          .filter(Boolean)
          .join(' '),
      ],
      ['Дата создания', formatDate(ticket.CreationTime)],
      ['Дата изменения', formatDate(ticket.LastModificationTime)],
      ['Статус заявки', status?.DisplayName ?? status?.Name],
      [
        'Пакет услуг',
        legacyPdfServicePackageText(ticket.ServicePackages, activePackages),
      ],
      ['Раздел', section?.Name ?? 'Отсутствует'],
      ['Срок исполнения', formatDate(ticket.DueDate, false)],
      ['Тип заявки', type?.Name],
      [
        'Ответственный специалист',
        [
          specialist?.LastName,
          specialist?.FirstName,
          specialist?.MiddleName,
          specialist?.JobPost,
        ]
          .filter(Boolean)
          .join(' '),
      ],
    ];
    for (const [label, value] of facts) {
      document.text(`${label}: `, { continued: true });
      document.text(printable(value) || '—').moveDown(0.25);
    }

    document
      .moveDown(0.5)
      .fontSize(13)
      .text(printable(ticket.Subject) || 'Без темы');
    document
      .moveDown(0.3)
      .fontSize(10)
      .text(printable(ticket.Description) || '');
    let historyDate = '';
    const history = ticket.history as Array<Record<string, unknown>>;
    for (const entry of history) {
      const created = new Date(String(entry.CreationTime));
      const validCreated = !Number.isNaN(created.getTime());
      const dateKey = validCreated
        ? created.toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' })
        : '';
      if (dateKey && dateKey !== historyDate) {
        historyDate = dateKey;
        const parts = new Intl.DateTimeFormat('ru-RU', {
          timeZone: 'Europe/Moscow',
          day: 'numeric',
          month: 'numeric',
          year: 'numeric',
        }).formatToParts(created);
        const part = (type: string) =>
          Number(parts.find((item) => item.type === type)?.value);
        document
          .moveDown()
          .fontSize(9)
          .fillColor('#667085')
          .text(`${part('day')} ${months[part('month') - 1]} ${part('year')}`);
      }
      const description = printable(entry.Description);
      if (!description) continue;
      const time = validCreated
        ? created.toLocaleTimeString('ru-RU', {
            timeZone: 'Europe/Moscow',
            hour: '2-digit',
            minute: '2-digit',
          })
        : '';
      const author = [entry.CreatorSurname, entry.CreatorName].filter(Boolean).join(' ');
      document
        .moveDown(0.4)
        .fontSize(9)
        .fillColor('#667085')
        .text(
          [author, time, entry.IsInternal ? 'Внутренняя запись' : '']
            .filter(Boolean)
            .join(' · '),
        );
      document.fontSize(10).fillColor('#111827').text(description, {
        paragraphGap: 3,
      });
    }

    document.end();
    return stream;
  }
}

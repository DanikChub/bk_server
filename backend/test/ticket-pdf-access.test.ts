import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseService } from '../src/database/database.service';
import { PrismaService } from '../src/database/prisma.service';
import { WorkCalendarService } from '../src/tickets/work-calendar.service';
import { TicketsService } from '../src/tickets/tickets.service';
import { legacyPdfServicePackageText } from '../src/tickets/ticket-pdf.service';

test('PDF service packages follow the legacy ticket snapshot and fallback rules', () => {
  const activePackages = [{ Name: 'Текущий пакет' }];

  assert.equal(
    legacyPdfServicePackageText('[{"Name":"Снимок","Style":"blue"}]', activePackages),
    'Снимок',
  );
  assert.equal(legacyPdfServicePackageText('[]', activePackages), 'Текущий пакет');
  assert.equal(legacyPdfServicePackageText('[]', []), 'Отсутствует');
  assert.equal(legacyPdfServicePackageText('', activePackages), 'Нет пакетов услуг');
  assert.equal(
    legacyPdfServicePackageText('{bad json', activePackages),
    'Не удалось отобразить пакеты услуг',
  );
});

test('legacy PDF details retain the original TicketAttachments.Get permission gate', async () => {
  const reachedDetailsQuery = new Error('details query reached');
  const prisma = {
    tickets: {
      async findFirst() {
        return { id: 42n };
      },
    },
  } as unknown as PrismaService;
  const database = {
    async transaction() {
      throw reachedDetailsQuery;
    },
  } as unknown as DatabaseService;
  const service = new TicketsService(prisma, database, {} as WorkCalendarService);

  await assert.rejects(
    service.details(
      '42',
      {
        id: '00000000-0000-4000-8000-000000000001',
        tenantId: null,
        userName: 'limited-staff',
        email: 'limited-staff@example.test',
        name: null,
        surname: null,
        phoneNumber: null,
        roles: [],
        permissions: ['TicketAttachments.Get'],
        mustChangePassword: false,
      },
      { legacyAttachmentScope: true },
    ),
    (error: unknown) => error === reachedDetailsQuery,
  );
});

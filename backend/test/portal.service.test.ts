import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  orderPortalServicePackages,
  PortalService,
  legacyContractTimeline,
} from '../src/portal/portal.service';
import { PrismaService } from '../src/database/prisma.service';

test('portal contract timeline matches legacy date boundaries and integer truncation', () => {
  const now = Date.UTC(2026, 5, 15);
  assert.deepEqual(legacyContractTimeline(now + 86_400_000, now + 31 * 86_400_000, now), {
    active: false,
    progress: 0,
  });
  assert.deepEqual(legacyContractTimeline(now - 86_400_000, now + 2 * 86_400_000, now), {
    active: true,
    progress: 33,
  });
  assert.deepEqual(legacyContractTimeline(now - 2 * 86_400_000, now, now), {
    active: true,
    progress: 100,
  });
  assert.deepEqual(legacyContractTimeline(now - 31 * 86_400_000, now - 86_400_000, now), {
    active: false,
    progress: 100,
  });
  assert.deepEqual(legacyContractTimeline('invalid', 'invalid', now), {
    active: false,
    progress: 0,
  });
});

test('portal service packages put linked packages first and preserve the Figma priority order', () => {
  const packages = orderPortalServicePackages([
    { id: 'later-active', name: 'Проф', active: true },
    { id: 'earlier-inactive', name: 'Базовый', active: false },
    { id: 'earlier-active', name: 'Стандарт', active: true },
    { id: 'later-inactive', name: '1С: ИТС', active: false },
  ]);

  assert.deepEqual(
    packages.map((item) => item.id),
    ['earlier-active', 'later-active', 'earlier-inactive', 'later-inactive'],
  );
});

test('portal clients create personal calendar events without calendar grants', async () => {
  const statements: Array<{ query: string; values: unknown[] }> = [];
  const transaction = {
    $queryRawUnsafe: async (query: string, ...values: unknown[]) => {
      statements.push({ query, values });
      if (query.includes('FROM "CustomerUserProfiles"')) return [{ Id: 'profile-id' }];
      return [
        {
          Id: 'event-id',
          Title: values[1],
          Description: values[2],
          TenantId: values[3],
          EventDate: values[4],
          CreatorId: values[6],
          EventType: 0,
          ExtraProperties: values[5],
        },
      ];
    },
  };
  const prisma = {
    $transaction: async (work: (client: typeof transaction) => Promise<unknown>) =>
      work(transaction),
  } as unknown as PrismaService;

  const event = await new PortalService(prisma).createEvent(
    { id: 'user-id', tenantId: 'tenant-id', permissions: [] } as never,
    {
      title: 'Проверить срок подачи документов',
      description: 'Напоминание из календаря клиента.',
      eventDate: '2026-09-24T00:00:00.000Z',
    },
  );

  assert.equal(event?.TenantId, 'tenant-id');
  assert.equal(event?.CreatorId, 'user-id');
  assert.match(statements[0]!.query, /WHERE "IdentityUserId"=\$1 AND "TenantId"=\$2/);
  assert.doesNotMatch(statements[0]!.query, /IsDeleted/);
  assert.match(statements[1]!.query, /INSERT INTO "Events"/);
  assert.deepEqual(JSON.parse(String(statements[1]!.values[5])), { completed: false });
});

test('portal snapshot includes the localized legacy contract status title', async () => {
  const contract = {
    Id: 'contract-id',
    Name: 'Договор 17',
    StatusTitle: 'Отменен',
    ContractStartDate: '2026-06-01T00:00:00.000Z',
    ContractFinishDate: '2026-12-01T00:00:00.000Z',
  };
  let contractQuery = '';
  let colleagueQuery = '';
  let servicePackageQuery = '';
  let ticketQuery = '';
  const prisma = {
    $queryRawUnsafe: async (query: string) => {
      if (query.includes('SELECT p.*,u."PhoneNumber"'))
        return [{ Id: 'profile-id', TenantId: 'tenant-id' }];
      if (query.includes('SELECT * FROM "TenantProfiles"'))
        return [{ Id: 'tenant-id', LongName: 'Клиент' }];
      if (query.includes('SELECT t.*,st."Name" AS status')) {
        ticketQuery = query;
        return [
          {
            Id: 'ticket-id',
            SpecialistId: 'specialist-profile-id',
            TicketStatusId: 'ticket-status-id',
            ContractId: contract.Id,
            CreationTime: '2026-06-02T00:00:00.000Z',
          },
        ];
      }
      if (query.includes('SELECT s."Name",count(t."Id")'))
        return [
          { Name: 'New', Count: '2' },
          { Name: 'MoreDetails', Count: '1' },
        ];
      if (query.includes('SELECT count(*)::text AS "Count" FROM "Tickets"'))
        return [{ Count: '8' }];
      if (query.includes('SELECT count(*)::text AS "Count" FROM "TicketClientFavorites"'))
        return [{ Count: '3' }];
      if (query.includes('SELECT c.*,s."Title" AS "StatusTitle"')) {
        contractQuery = query;
        return [contract];
      }
      if (query.includes('SELECT p."Name",l."ContractId"'))
        return [
          { Name: 'Проф', ContractId: contract.Id, ServicePackageId: 'linked-package' },
        ];
      if (query.includes('SELECT sp."Id",sp."Name"')) {
        servicePackageQuery = query;
        return [
          { Id: 'unlinked-package', Name: 'Базовый', Active: false },
          { Id: 'linked-package', Name: 'Проф', Active: true },
        ];
      }
      if (query.includes('SELECT m.*,t."Name"')) return [];
      if (query.includes('SELECT p."Id",p."FirstName",p."LastName"')) {
        colleagueQuery = query;
        return [
          {
            Id: 'colleague-profile-id',
            FirstName: 'Елена',
            LastName: 'Коллега',
            MiddleName: 'Тестовая',
            LastSeenAt: '2026-12-03T08:15:00.000Z',
          },
        ];
      }
      if (query.includes('SELECT * FROM "Events"')) return [];
      if (query.includes('SELECT "Id","Name" FROM "TicketTypes"')) return [];
      if (query.includes('SELECT "Id","Name" FROM "TicketSections"')) return [];
      if (query.includes('SELECT c."Id",c."ContractFinishDate"<now() AS "Expired"'))
        return [{ Id: 'contract-id', Expired: false }];
      throw new Error(`Unexpected portal query: ${query}`);
    },
  } as unknown as PrismaService;

  const result = await new PortalService(prisma).snapshot({
    id: 'identity-id',
    tenantId: 'tenant-id',
    permissions: [],
  } as never);
  assert.equal(result.contracts[0]?.statusTitle, 'Отменен');
  assert.equal(result.tickets[0]?.ticketStatusId, 'ticket-status-id');
  assert.equal(
    result.tickets[0]?.specialistAvatarUrl,
    '/EmployeeAvatar/Avatar?employeeId=specialist-profile-id',
  );
  assert.deepEqual(result.tickets[0]?.attachments, []);
  assert.deepEqual(result.tickets[0]?.messages, []);
  assert.deepEqual(result.tickets[0]?.packages, ['Проф']);
  assert.deepEqual(result.tickets[0]?.packageIds, ['linked-package']);
  assert.deepEqual(result.ticketNavigationCounts, {
    my: 8,
    favorites: 3,
    byStatus: { New: 2, MoreDetails: 1 },
  });
  assert.deepEqual(result.profile.colleagues, [
    {
      id: 'colleague-profile-id',
      name: 'Коллега Елена Тестовая',
      lastSeenAt: '2026-12-03T08:15:00.000Z',
    },
  ]);
  assert.match(colleagueQuery, /p\."Id"<>\$2/);
  assert.match(colleagueQuery, /s\."Action"='LoginSucceeded'/);
  assert.equal(result.ticketEditContractId, 'contract-id');
  assert.equal(result.draftContractsExpired, false);
  assert.deepEqual(result.ticketContracts, []);
  assert.deepEqual(result.servicePackages, [
    { id: 'linked-package', name: 'Проф', active: true },
    { id: 'unlinked-package', name: 'Базовый', active: false },
  ]);
  assert.match(servicePackageQuery, /c\."TenantId"=\$1/);
  assert.match(servicePackageQuery, /NOT c\."IsDeleted"/);
  assert.match(contractQuery, /ORDER BY c\."CreationTime" DESC/);
  assert.match(ticketQuery, /e\."Id" AS "SpecialistId"/);
});

test('portal conversation loads one visible ticket with public ordered history and attachments', async () => {
  const statements: Array<{ query: string; values: unknown[] }> = [];
  const service = new PortalService({
    $queryRawUnsafe: async (query: string, ...values: unknown[]) => {
      statements.push({ query, values });
      if (query.includes('SELECT t."Id" FROM "Tickets"')) return [{ Id: '42' }];
      if (query.includes('SELECT h.*,u."Name"'))
        return [
          {
            Id: 'history-id',
            CreatorId: 'specialist-id',
            FirstName: 'Ирина',
            LastName: 'Ответственная',
            UserName: 'irina',
            Description: 'Ответ по заявке',
            CreationTime: '2026-12-01T10:00:00.000Z',
            Type: 1,
          },
          {
            Id: 'status-history-id',
            CreatorId: 'staff-id',
            FirstName: 'Ольга',
            LastName: 'Менеджер',
            UserName: 'olga',
            Description: 'Статус заявки изменён на «В работе»',
            CreationTime: '2026-12-01T10:01:00.000Z',
            Type: 6,
          },
          {
            Id: 'assignment-history-id',
            CreatorId: 'staff-id',
            FirstName: 'Ольга',
            LastName: 'Менеджер',
            UserName: 'olga',
            Description: 'Заявка назначена на специалиста',
            CreationTime: '2026-12-01T10:02:00.000Z',
            Type: 2,
          },
        ];
      if (query.includes('SELECT f.* FROM "TicketAttachments"'))
        return [{ Id: 'ticket-file', FileName: 'request.pdf', SizeInBytes: 120, ContentType: 'application/pdf' }];
      if (query.includes('SELECT a."TicketHistoryId",f.*'))
        return [{ TicketHistoryId: 'history-id', Id: 'reply-file', FileName: 'answer.docx', SizeInBytes: 240, ContentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }];
      throw new Error(`Unexpected conversation query: ${query}`);
    },
  } as unknown as PrismaService);

  const conversation = await service.ticketConversation('42', {
    id: 'client-id',
    tenantId: 'tenant-id',
    permissions: [],
  } as never);

  assert.deepEqual(conversation.attachments, [
    { id: 'ticket-file', name: 'request.pdf', size: 120, type: 'application/pdf' },
  ]);
  assert.deepEqual(conversation.messages, [
    {
      id: 'history-id',
      kind: 'reply',
      creatorId: 'specialist-id',
      read: false,
      readByClient: false,
      author: 'Ответственная Ирина',
      text: 'Ответ по заявке',
      createdAt: '2026-12-01T10:00:00.000Z',
      attachments: [
        {
          id: 'reply-file',
          name: 'answer.docx',
          size: 240,
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        },
      ],
    },
    {
      id: 'status-history-id',
      kind: 'reply',
      creatorId: 'staff-id',
      read: false,
      readByClient: false,
      author: 'Менеджер Ольга',
      text: 'Статус заявки изменён на «В работе»',
      createdAt: '2026-12-01T10:01:00.000Z',
      attachments: [],
    },
    {
      id: 'assignment-history-id',
      kind: 'event',
      creatorId: 'staff-id',
      read: false,
      readByClient: false,
      author: 'Менеджер Ольга',
      text: 'Заявка назначена на специалиста',
      createdAt: '2026-12-01T10:02:00.000Z',
      attachments: [],
    },
  ]);
  assert.match(statements[0]!.query, /t\."TenantId"=\$2/);
  assert.match(statements[0]!.query, /s\."IsPublic"/);
  assert.deepEqual(statements[0]!.values, ['42', 'tenant-id', 'client-id']);
  assert.match(statements[1]!.query, /NOT h\."IsInternal" AND h\."Type"<>5/);
  assert.match(statements[1]!.query, /ORDER BY h\."CreationTime",h\."Id"/);
  assert.equal(statements[1]!.values[0], '42');
});

test('portal conversation rejects a ticket outside tenant visibility before querying its history', async () => {
  let historyRead = false;
  const service = new PortalService({
    $queryRawUnsafe: async (query: string) => {
      if (query.includes('SELECT t."Id" FROM "Tickets"')) return [];
      if (query.includes('SELECT h.*')) historyRead = true;
      return [];
    },
  } as unknown as PrismaService);

  await assert.rejects(
    service.ticketConversation('99', {
      id: 'client-id',
      tenantId: 'tenant-id',
      permissions: [],
    } as never),
    /Заявка не найдена/,
  );
  assert.equal(historyRead, false);
});

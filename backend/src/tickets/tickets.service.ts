import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '../generated/prisma/client';
import { Principal } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';
import { DatabaseService, SqlClient } from '../database/database.service';
import { deleteObject, putObject } from '../storage/s3';
import {
  AssignTicketDto,
  CreateAdminTicketHistoryDto,
  CreateStandaloneTicketHistoryDto,
  CreateTicketRenewalDto,
  SaveTicketDto,
  SetTicketFavoriteDto,
  SetTicketRatingDto,
  TicketFavoriteListQueryDto,
  TicketListQueryDto,
  TicketSectionListQueryDto,
  TicketSectionDto,
  UpdateTicketHistoryDescriptionDto,
  UpdateTicketDescriptionDto,
  UpdateTicketSectionDto,
  UpdateTicketTypeDto,
  UpdateTicketStatusDto,
  SetTicketConstraintDto,
  UpdateTicketReadDto,
  UpdateTicketDto,
  UpdateTicketPatchDto,
  SpecialistWorkloadQueryDto,
  TicketMessageQueryDto,
  CreateTicketMessageDto,
  TicketHistoryQueryDto,
  LegacyCreateTicketDto,
} from './tickets.dto';
import { TicketUpload } from './ticket-upload';
import { calculateLegacyDeadline } from './ticket-deadline';
import { WorkCalendarService } from './work-calendar.service';
import { ticketClosedAt, ticketClosureHistory } from './ticket-closed-at';

const ticketListInclude = {
  ticketHistory: ticketClosureHistory,
  ticketStatuses: { select: { name: true, displayName: true, style: true } },
  ticketTypes: { select: { name: true } },
  ticketSections: { select: { name: true } },
  tenantProfiles: { select: { shortName: true, longName: true } },
  user: { select: { name: true, surname: true } },
  employeeProfiles: { select: { firstName: true, lastName: true, middleName: true } },
  ticketTags: {
    take: 1,
    orderBy: { tagId: 'asc' },
    include: { tags: { select: { name: true } } },
  },
} satisfies Prisma.TicketsInclude;

type TicketListRow = Prisma.TicketsGetPayload<{ include: typeof ticketListInclude }>;

function ticketListDto(row: TicketListRow, includeHostTagName: boolean) {
  const creatorFullName = `${row.user?.surname ?? ''} ${row.user?.name ?? ''}`;
  const responsibleFullName = `${row.employeeProfiles?.lastName ?? ''} ${row.employeeProfiles?.firstName ?? ''} ${row.employeeProfiles?.middleName ?? ''}`;
  return {
    Id: row.id.toString(),
    Code: `KB-${row.id}`,
    Subject: row.subject,
    CreatorFirstName: row.user?.name ?? null,
    CreatorLastName: row.user?.surname ?? null,
    CreatorFullName: creatorFullName,
    ResponsibleLastName: row.employeeProfiles?.lastName ?? null,
    ResponsibleFullName: responsibleFullName,
    TicketStatusName: row.ticketStatuses.name,
    TicketStatusDisplayName: row.ticketStatuses.displayName,
    StatusDisplayName: row.ticketStatuses.displayName ?? row.ticketStatuses.name,
    TicketStatusStyle: row.ticketStatuses.style,
    TicketTypeName: row.ticketTypes.name,
    TypeName: row.ticketTypes.name,
    SpecialistLastName: row.employeeProfiles?.lastName ?? '',
    SpecialistFirstName: row.employeeProfiles?.firstName ?? '',
    TicketSectionName: row.ticketSections?.name ?? null,
    CustomerShortName: row.tenantProfiles?.shortName ?? null,
    CustomerName: row.tenantProfiles?.shortName ?? row.tenantProfiles?.longName ?? '',
    DueDate: row.dueDate,
    ClosedAt: ticketClosedAt(row.ticketStatuses.name, row.ticketHistory ?? []),
    TenantId: row.tenantId,
    ReadByClientDate: row.readByClientDate,
    ReadBySpecialistDate: row.readBySpecialistDate,
    LastTagName: includeHostTagName ? (row.ticketTags[0]?.tags.name ?? '') : null,
    ServicePackageName: null,
    ServicePackageStyle: null,
    CreationTime: row.creationTime,
    CreatorId: row.creatorId,
    LastModificationTime: row.lastModificationTime,
    LastModifierId: row.lastModifierId,
    DeletionTime: row.deletionTime,
    DeleterId: row.deleterId,
    IsDeleted: row.isDeleted,
  };
}

function safeCustomerBitrixUrl(extraProperties: unknown): string | null {
  if (typeof extraProperties !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(extraProperties);
    if (!parsed || typeof parsed !== 'object') return null;
    const nextUi = (parsed as Record<string, unknown>).NextCustomerUi;
    if (!nextUi || typeof nextUi !== 'object') return null;
    const raw = (nextUi as Record<string, unknown>).bitrixUrl;
    if (typeof raw !== 'string' || !raw.trim()) return null;
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

@Injectable()
export class TicketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly database: DatabaseService,
    private readonly workCalendar: WorkCalendarService,
  ) {}

  async listMessages(
    ticketId: string,
    query: TicketMessageQueryDto,
    principal: Principal,
  ) {
    await this.assertMessageTicketAccess(ticketId, principal);
    if (!principal.permissions.includes('TicketMessage.Get')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    const skip = query.skipCount ?? query.skip;
    const take = query.maxResultCount === 0 ? 10 : (query.maxResultCount ?? query.take);
    const sortMatch = query.sorting
      ?.trim()
      .match(/^(CreationTime|Id|Comment)\s+(ASC|DESC)$/i);
    if (query.sorting?.trim() && !sortMatch)
      throw new BadRequestException('Недопустимая сортировка сообщений.');
    const orderBy = sortMatch
      ? `m."${sortMatch[1]}" ${sortMatch[2]!.toUpperCase()}`
      : 'm."CreationTime" DESC';
    const [page, total] = await Promise.all([
      this.database.query<Record<string, unknown>>(
        `SELECT m."Id",m."Comment",m."CreationTime",m."TicketId",
                p."IdentityUserId" AS "CreatorId",p."FirstName" AS "CreatorFirstName",
                p."LastName" AS "CreatorLastName",p."MiddleName" AS "CreatorMiddleName",
                u."UserName" AS "CreatorUserName",u."Email" AS "CreatorEmail",
                m."CreatorCustomerUserProfileId"
         FROM "TicketMessages" m
         JOIN "CustomerUserProfiles" p ON p."Id"=m."CreatorCustomerUserProfileId"
         LEFT JOIN "AbpUsers" u ON u."Id"=p."IdentityUserId"
         WHERE m."TicketId"=$1
         ORDER BY ${orderBy},m."Id" ASC
         LIMIT $2 OFFSET $3`,
        [ticketId, take, skip],
      ),
      this.database.query<{ totalCount: number }>(
        `SELECT count(*)::integer AS "totalCount" FROM "TicketMessages" WHERE "TicketId"=$1`,
        [ticketId],
      ),
    ]);
    return { items: page.rows, totalCount: total.rows[0]?.totalCount ?? 0 };
  }

  async countMessages(ticketId: string, principal: Principal) {
    await this.assertMessageTicketAccess(ticketId, principal);
    if (!principal.permissions.includes('TicketMessage.Get')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    const result = await this.database.query<{ count: number }>(
      `SELECT count(*)::integer AS count FROM "TicketMessages" WHERE "TicketId"=$1`,
      [ticketId],
    );
    return result.rows[0]?.count ?? 0;
  }

  async hasMessages(ticketId: string, principal: Principal) {
    await this.assertMessageTicketAccess(ticketId, principal);
    const result = await this.database.query<{ exists: boolean }>(
      `SELECT EXISTS(SELECT 1 FROM "TicketMessages" WHERE "TicketId"=$1) AS exists`,
      [ticketId],
    );
    return result.rows[0]?.exists ?? false;
  }

  async createMessage(
    ticketId: string,
    input: CreateTicketMessageDto,
    principal: Principal,
  ) {
    await this.assertMessageTicketAccess(ticketId, principal);
    if (!principal.permissions.includes('TicketMessage.Create')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    const comment = input.comment.trim();
    if (!comment) throw new BadRequestException('Введите сообщение.');
    if (!/^\d+$/.test(ticketId))
      throw new BadRequestException('Некорректный номер заявки.');

    return this.database.transaction(async (db) => {
      const ticketResult = await db.query<Record<string, unknown>>(
        `SELECT * FROM "Tickets" WHERE "Id"=$1 AND NOT "IsDeleted"
         ${principal.tenantId ? 'AND "TenantId"=$2' : ''} FOR UPDATE`,
        principal.tenantId ? [ticketId, principal.tenantId] : [ticketId],
      );
      const ticket = ticketResult.rows[0];
      if (!ticket) throw new NotFoundException('Заявка не найдена.');
      await db.query(`SELECT "Id" FROM "AbpUsers" WHERE "Id"=$1 FOR UPDATE`, [
        principal.id,
      ]);
      let profile = await db.query<{ Id: string }>(
        `SELECT "Id" FROM "CustomerUserProfiles" WHERE "IdentityUserId"=$1`,
        [principal.id],
      );
      if (!profile.rows[0] && !principal.tenantId) {
        const employee = await db.query<Record<string, unknown>>(
          `SELECT * FROM "EmployeeProfiles" WHERE "IdentityUserId"=$1`,
          [principal.id],
        );
        if (employee.rows[0]) {
          const value = employee.rows[0];
          await db.query(
            `INSERT INTO "CustomerUserProfiles"
              ("Id","IdentityUserId","TenantId","FirstName","LastName","MiddleName","Email","JobPost","ExtraProperties","ConcurrencyStamp","CreationTime","CreatorId")
             VALUES ($1,$1,NULL,$2,$3,$4,$5,$6,'{}',$7,now(),$1)
             ON CONFLICT ("Id") DO NOTHING`,
            [
              principal.id,
              value.FirstName,
              value.LastName,
              value.MiddleName,
              value.Email,
              value.JobPost,
              randomUUID(),
            ],
          );
          profile = await db.query<{ Id: string }>(
            `SELECT "Id" FROM "CustomerUserProfiles" WHERE "IdentityUserId"=$1`,
            [principal.id],
          );
        }
      }
      if (!profile.rows[0]) throw new ConflictException('Профиль не найден.');
      const created = await db.query<{ Id: string }>(
        `INSERT INTO "TicketMessages" ("Id","Comment","CreationTime","TicketId","CreatorCustomerUserProfileId")
         VALUES ($1,$2,now(),$3,$4) RETURNING "Id"`,
        [randomUUID(), comment, ticketId, profile.rows[0].Id],
      );
      const creatorId = ticket.CreatorId;
      if (creatorId) {
        const recipient = await db.query<{ TenantId: string | null }>(
          `SELECT "TenantId" FROM "AbpUsers" WHERE "Id"=$1 AND NOT "IsDeleted"`,
          [creatorId],
        );
        const category = await db.query<{ Id: string }>(
          `SELECT "Id" FROM "NotificationCategories" WHERE lower("Name") LIKE '%заявк%' ORDER BY "Id" LIMIT 1`,
        );
        if (recipient.rows[0]) {
          await db.query(
            `INSERT INTO "UserNotifications" ("Id","Title","IdentityUserId","NotificationCategoryId","CreationTime","CreatorId","Url")
             VALUES ($1,$2,$3,$4,now(),$5,$6)`,
            [
              randomUUID(),
              `Сообщение по заявке ${ticketId}`,
              creatorId,
              category.rows[0]?.Id ?? null,
              principal.id,
              recipient.rows[0].TenantId
                ? `/client/ticket?id=${ticketId}`
                : `/tickets/${ticketId}#messages`,
            ],
          );
        }
      }
      const result = await db.query<Record<string, unknown>>(
        `SELECT m."Id",m."Comment",m."CreationTime",m."TicketId",
                p."IdentityUserId" AS "CreatorId",p."FirstName" AS "CreatorFirstName",
                p."LastName" AS "CreatorLastName",p."MiddleName" AS "CreatorMiddleName",
                u."UserName" AS "CreatorUserName",u."Email" AS "CreatorEmail",
                m."CreatorCustomerUserProfileId"
         FROM "TicketMessages" m
         JOIN "CustomerUserProfiles" p ON p."Id"=m."CreatorCustomerUserProfileId"
         LEFT JOIN "AbpUsers" u ON u."Id"=p."IdentityUserId"
         WHERE m."Id"=$1`,
        [created.rows[0]!.Id],
      );
      return result.rows[0];
    });
  }

  private async assertMessageTicketAccess(ticketId: string, principal: Principal) {
    if (!/^\d+$/.test(ticketId))
      throw new BadRequestException('Некорректный номер заявки.');
    const result = await this.database.query<Record<string, unknown>>(
      `SELECT t."Id",t."CreatorId",t."TenantId",t."TicketStatusId",s."IsPublic",s."Name" AS "StatusName"
       FROM "Tickets" t JOIN "TicketStatuses" s ON s."Id"=t."TicketStatusId"
       WHERE t."Id"=$1 AND NOT t."IsDeleted" ${principal.tenantId ? 'AND t."TenantId"=$2' : ''}`,
      principal.tenantId ? [ticketId, principal.tenantId] : [ticketId],
    );
    const ticket = result.rows[0];
    if (!ticket) throw new NotFoundException('Заявка не найдена.');
    if (principal.tenantId) {
      if (
        !(ticket.IsPublic && ticket.StatusName !== 'Draft') &&
        ticket.CreatorId !== principal.id
      )
        throw new NotFoundException('Заявка не найдена.');
    } else if (
      principal.roles.includes('Клиент') ||
      !principal.permissions.includes('Ticket') ||
      !principal.permissions.includes('Ticket.Get')
    ) {
      throw new ForbiddenException('Доступно сотрудникам с правом просмотра заявок.');
    }
    return ticket;
  }

  async specialistWorkload(input: SpecialistWorkloadQueryDto, principal: Principal) {
    if (
      !principal.permissions.includes('Ticket') ||
      !principal.permissions.includes('Ticket.Get')
    ) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    const start = new Date(input.start);
    const end = new Date(input.end);
    if (end < start) throw new BadRequestException('Проверьте период.');

    // The legacy method selects specialists with an InProgress ticket created
    // strictly inside the requested period, then counts all their current
    // InProgress tickets (including tickets created before that period).
    const result = await this.database.query<Record<string, unknown>>(
      `WITH in_progress AS (
         SELECT "Id" FROM "TicketStatuses" WHERE "Name"='InProgress' LIMIT 1
       ), recent_owners AS (
         SELECT DISTINCT recent."ResponsibleId", status."Id" AS "StatusId"
         FROM "Tickets" recent CROSS JOIN in_progress status
         WHERE recent."ResponsibleId" IS NOT NULL AND NOT recent."IsDeleted"
           AND recent."TicketStatusId"=status."Id"
           AND recent."CreationTime">$1 AND recent."CreationTime"<$2
       )
       SELECT employee."Id",employee."FirstName",employee."LastName",employee."MiddleName",
              count(current_ticket."Id")::integer AS "CountTicketTake"
       FROM recent_owners
       JOIN "EmployeeProfiles" employee ON employee."Id"=recent_owners."ResponsibleId"
       JOIN "Tickets" current_ticket
         ON current_ticket."ResponsibleId"=recent_owners."ResponsibleId"
        AND current_ticket."TicketStatusId"=recent_owners."StatusId"
        AND NOT current_ticket."IsDeleted"
       GROUP BY employee."Id"
       ORDER BY "CountTicketTake" DESC,employee."LastName",employee."FirstName",employee."Id"`,
      [start, end],
    );
    return result.rows;
  }

  async ticketSpecialists() {
    const employees = await this.prisma.employeeProfile.findMany({
      where: { user: { is: { tenantId: null } } },
      select: { id: true, firstName: true, lastName: true, middleName: true },
      orderBy: [{ lastName: 'asc' }, { id: 'asc' }],
    });
    return employees.map((employee) => ({
      Id: employee.id,
      FirstName: employee.firstName,
      LastName: employee.lastName,
      MiddleName: employee.middleName,
    }));
  }

  async createLegacyTicket(input: LegacyCreateTicketDto, principal: Principal) {
    if (!principal.permissions.includes('Ticket.Create')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (input.contractId === '00000000-0000-0000-0000-000000000000') {
      throw new BadRequestException('Нет действующего договора');
    }
    const result = await this.database.query<Record<string, unknown>>(
      `INSERT INTO "Tickets" ("Subject","Description","AttachmentsCount","TicketTypeId","TicketStatusId","TenantId","CreationTime","CreatorId","DueDate","Rating","ContractId","TicketSectionId") VALUES ($1,$2,0,$3,$4,$5,now(),$6,now()+interval '60 hours',0,$7,$8) RETURNING *`,
      [
        input.subject,
        input.description,
        input.ticketTypeId,
        input.ticketStatusId,
        input.tenantId ?? null,
        input.creatorId,
        input.contractId,
        input.ticketSectionId ?? null,
      ],
    );
    const ticket = result.rows[0]!;
    return {
      Id: String(ticket.Id),
      Subject: ticket.Subject,
      Description: ticket.Description,
      CreatorId: ticket.CreatorId,
      TenantId: ticket.TenantId,
      ContractId: ticket.ContractId,
      TicketTypeId: ticket.TicketTypeId,
      TicketStatusId: ticket.TicketStatusId,
      TicketSectionId: ticket.TicketSectionId,
      ResponsibleId: ticket.ResponsibleId,
      CreationTime: ticket.CreationTime,
      LastModificationTime: ticket.LastModificationTime,
      LastModifierId: ticket.LastModifierId,
      IsDeleted: ticket.IsDeleted,
      DeleterId: ticket.DeleterId,
      DeletionTime: ticket.DeletionTime,
      DueDate: ticket.DueDate,
      AttachmentsCount: ticket.AttachmentsCount,
      Rating: ticket.Rating,
      Code: `KB-${ticket.Id}`,
      CreatorEmail: null,
      CreatorFirstName: null,
      CreatorLastName: null,
      CreatorMiddleName: null,
      CreatorPhoneNumber: null,
      CreatorUserName: null,
      CreatorJobPost: null,
      ResponsibleJobPost: null,
      ResponsibleEmail: null,
      ResponsibleFirstName: null,
      ResponsibleLastName: null,
      ResponsibleMiddleName: null,
      ResponsiblePhoneNumber: null,
      ResponsibleUserName: null,
      ResponsibleFileNameAvatar: null,
      ResponsibleAvatarId: null,
      ClientCompanyShortName: null,
      TicketStatusDisplayName: null,
      TicketStatusName: null,
      TicketStatusStyle: null,
      TicketTypeName: null,
      TicketSection: null,
      ServicePackages: null,
      Tags: null,
      ReadBySpecialistDate: ticket.ReadBySpecialistDate,
      ReadByClientDate: ticket.ReadByClientDate,
    };
  }

  async saveTicket(
    input: SaveTicketDto,
    principal: Principal,
    files: TicketUpload[] = [],
    ticketId?: string,
    allowExpiredContract = false,
  ) {
    const isTenant = principal.tenantId !== null;
    if (!isTenant && !principal.permissions.includes('Ticket.Create')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (files.length && !principal.permissions.includes('TicketAttachments.Create')) {
      throw new ForbiddenException('Недостаточно прав для загрузки вложений.');
    }
    if (!input.subject.trim()) throw new BadRequestException('Укажите тему заявки.');
    if (files.length > 30 || files.some((file) => file.size > 50 * 1024 * 1024)) {
      throw new BadRequestException('Превышен допустимый размер вложений.');
    }
    if (files.reduce((size, file) => size + file.size, 0) > 50 * 1024 * 1024) {
      throw new BadRequestException('Размер вложений превышает 50 МБ.');
    }
    const storedFileIds: string[] = [];
    let tenantId: string | null = principal.tenantId;
    try {
      const saved = await this.database.transaction(async (db) => {
        let current: Record<string, unknown> | undefined;
        if (ticketId) {
          if (!/^\d+$/.test(ticketId))
            throw new BadRequestException('Некорректный номер заявки.');
          const result = await db.query<Record<string, unknown>>(
            `SELECT * FROM "Tickets" WHERE "Id"=$1 AND NOT "IsDeleted" FOR UPDATE`,
            [ticketId],
          );
          current = result.rows[0];
          if (!current) throw new NotFoundException('Заявка не найдена.');
          if (
            current.CreatorId !== principal.id ||
            current.TenantId !== principal.tenantId
          ) {
            throw new NotFoundException('Заявка не найдена.');
          }
          const draft = await db.query<{ Id: string }>(
            `SELECT "Id" FROM "TicketStatuses" WHERE lower("Name")=lower('Draft') LIMIT 1`,
          );
          if (!draft.rows[0] || current.TicketStatusId !== draft.rows[0].Id) {
            throw new ForbiddenException('Можно изменять только собственный черновик.');
          }
          tenantId = current.TenantId ? String(current.TenantId) : null;
        }

        const type = await db.query<{ Id: string; seconds: string }>(
          `SELECT "Id",extract(epoch FROM "SLATime")::text AS seconds FROM "TicketTypes" WHERE "Id"=$1`,
          [input.ticketTypeId],
        );
        if (!type.rows[0]) throw new BadRequestException('Неизвестный тип заявки.');
        if (input.ticketSectionId) {
          const section = await db.query(`SELECT 1 FROM "TicketSections" WHERE "Id"=$1`, [
            input.ticketSectionId,
          ]);
          if (!section.rowCount)
            throw new BadRequestException('Неизвестный раздел заявки.');
        }

        const requestedContractId = input.contractId ?? null;
        let contract:
          { Id: string; TenantId: string | null; IsActive: boolean } | undefined;
        const autoSelectedContract = !requestedContractId;
        if (requestedContractId) {
          const result = await db.query<{
            Id: string;
            TenantId: string | null;
            IsActive: boolean;
          }>(
            `SELECT c."Id",c."TenantId",c."ContractFinishDate">=now() AS "IsActive" FROM "Contracts" c LEFT JOIN "ContractStatuses" status ON status."Id"=c."StatusId" WHERE c."Id"=$1 AND NOT c."IsDeleted" ${tenantId ? `AND c."TenantId"=$2` : ''} ${tenantId && !allowExpiredContract ? (current ? `AND c."ContractFinishDate">=now()` : `AND c."ContractStartDate"<=now() AND c."ContractFinishDate">=now() AND status."Code"='in progress'`) : ''}`,
            tenantId ? [requestedContractId, tenantId] : [requestedContractId],
          );
          contract = result.rows[0];
        } else if (tenantId) {
          const result = await db.query<{
            Id: string;
            TenantId: string | null;
            IsActive: boolean;
          }>(
            `SELECT "Id","TenantId","ContractFinishDate">=now() AS "IsActive" FROM "Contracts" WHERE "TenantId"=$1 AND NOT "IsDeleted" ORDER BY "ContractFinishDate" DESC LIMIT 1`,
            [tenantId],
          );
          contract = result.rows[0];
        }
        if (tenantId && (!contract || (!contract.IsActive && !allowExpiredContract)))
          throw new ConflictException('Нет действующего договора.');

        let id: string;
        if (current) {
          id = String(current.Id);
          // Legacy UpdateTicketDraftAsync only accepts a DTO whose status is Draft,
          // then always publishes it as New. Its contract counters are updated on
          // that path regardless of how the client labels the save action.
          if (autoSelectedContract && contract && tenantId) {
            await this.incrementContractMonthlyCounters(
              db,
              contract.Id,
              input.ticketTypeId,
              input.ticketSectionId,
            );
          }
          const previousStatus = await db.query<{
            DisplayName: string | null;
            Name: string;
          }>(`SELECT "DisplayName","Name" FROM "TicketStatuses" WHERE "Id"=$1`, [
            current.TicketStatusId,
          ]);
          await db.query(
            `UPDATE "Tickets" SET "Subject"=$2,"Description"=$3,"TicketTypeId"=$4,"TicketSectionId"=$5,"ContractId"=$6,"DueDate"=now()+($7::text||' seconds')::interval,"AttachmentsCount"=(SELECT count(*) FROM "TicketAttachments" WHERE "TicketId"=$1),"LastModificationTime"=now(),"LastModifierId"=$8 WHERE "Id"=$1`,
            [
              id,
              input.subject.trim(),
              input.description,
              input.ticketTypeId,
              input.ticketSectionId ?? null,
              contract?.Id ?? null,
              type.rows[0].seconds,
              principal.id,
            ],
          );
          const next = await db.query<{
            Id: string;
            DisplayName: string | null;
            Name: string;
          }>(
            `SELECT "Id","DisplayName","Name" FROM "TicketStatuses" WHERE lower("Name")=lower('New') LIMIT 1`,
          );
          if (!next.rows[0])
            throw new ConflictException('Статус новой заявки не настроен.');
          await db.query(`UPDATE "Tickets" SET "TicketStatusId"=$2 WHERE "Id"=$1`, [
            id,
            next.rows[0].Id,
          ]);
          await db.query(
            `INSERT INTO "TicketHistory" ("Id","Description","TicketId","CreationTime","CreatorId","TicketStatusId","Type") VALUES ($1,$2,$3,now(),NULL,$4,6)`,
            [
              randomUUID(),
              `Статус заявки изменён на "${previousStatus.rows[0]?.DisplayName ?? previousStatus.rows[0]?.Name ?? 'Черновик'}"`,
              id,
              next.rows[0].Id,
            ],
          );
        } else {
          const statusName = input.draft ? 'Draft' : 'New';
          const status = await db.query<{ Id: string; IsPublic: boolean }>(
            `SELECT "Id","IsPublic" FROM "TicketStatuses" WHERE lower("Name")=lower($1) LIMIT 1`,
            [statusName],
          );
          if (!status.rows[0]) throw new ConflictException('Статус заявки не настроен.');
          const profile = tenantId
            ? await db.query<{ Id: string }>(
                `SELECT "Id" FROM "CustomerUserProfiles" WHERE "IdentityUserId"=$1 AND "TenantId"=$2 LIMIT 1`,
                [principal.id, tenantId],
              )
            : null;
          if (tenantId && !profile?.rows[0])
            throw new ConflictException('Профиль клиента не найден.');
          if (contract && autoSelectedContract && status.rows[0].IsPublic) {
            await this.incrementContractMonthlyCounters(
              db,
              contract.Id,
              input.ticketTypeId,
              input.ticketSectionId,
            );
          }
          const result = await db.query<{ Id: string }>(
            `INSERT INTO "Tickets" ("Subject","Description","AttachmentsCount","ResponsibleId","TicketTypeId","TicketStatusId","TenantId","CreationTime","CreatorId","DueDate","Rating","ContractId","TicketSectionId","CustomerUserProfileId") VALUES ($1,$2,0,NULL,$3,$4,$5,now(),$6,now()+($7::text||' seconds')::interval,0,$8,$9,$10) RETURNING "Id"`,
            [
              input.subject.trim(),
              input.description,
              input.ticketTypeId,
              status.rows[0].Id,
              tenantId,
              principal.id,
              type.rows[0].seconds,
              contract?.Id ?? null,
              input.ticketSectionId ?? null,
              profile?.rows[0]?.Id ?? null,
            ],
          );
          id = String(result.rows[0]!.Id);
        }

        for (const file of files) {
          if (!file.originalname || file.originalname.length > 1024)
            throw new BadRequestException('Недопустимое имя файла.');
          const fileId = randomUUID();
          storedFileIds.push(fileId);
          const contentType = (file.mimetype || 'application/octet-stream').slice(
            0,
            1024,
          );
          await putObject('attachments', tenantId, fileId, file.buffer, contentType);
          await db.query(
            `INSERT INTO "UploadedFiles" ("Id","Title","FileName","OriginalFileName","ContentType","SizeInBytes","CreationTime","CreatorId","StorageProvider") VALUES ($1,$2,$3,$3,$4,$5,now(),$6,'S3')`,
            [
              fileId,
              file.originalname,
              file.originalname,
              contentType,
              file.size,
              principal.id,
            ],
          );
          await db.query(
            `INSERT INTO "TicketAttachments" ("TicketId","UploadedFileId") VALUES ($1,$2)`,
            [id, fileId],
          );
        }
        if (files.length) {
          await db.query(
            `UPDATE "Tickets" SET "AttachmentsCount"=(SELECT count(*) FROM "TicketAttachments" WHERE "TicketId"=$1) WHERE "Id"=$1`,
            [id],
          );
        }
        return { Id: id };
      });

      return saved;
    } catch (error) {
      for (const fileId of storedFileIds) {
        try {
          const metadata = await this.database.query(
            `SELECT 1 FROM "UploadedFiles" WHERE "Id"=$1`,
            [fileId],
          );
          if (!metadata.rowCount) await deleteObject('attachments', tenantId, fileId);
        } catch {
          console.error('Failed to remove unattached ticket file from S3:', fileId);
        }
      }
      throw error;
    }
  }

  async createRenewal(
    input: CreateTicketRenewalDto,
    principal: Principal,
    files: TicketUpload[] = [],
  ) {
    if (!principal.tenantId) {
      throw new ForbiddenException('Продление доступно только клиенту.');
    }
    if (!principal.permissions.includes('Ticket.Create')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    const description = input.description.trim();
    if (!description) throw new BadRequestException('Введите описание заявки.');
    const [contract, type] = await Promise.all([
      this.database.query<{ Id: string; Name: string }>(
        `SELECT "Id","Name" FROM "Contracts" WHERE "Id"=$1 AND "TenantId"=$2 AND NOT "IsDeleted"`,
        [input.contractId, principal.tenantId],
      ),
      this.database.query<{ Id: string }>(
        `SELECT "Id" FROM "TicketTypes" WHERE "Name"='Письменная' LIMIT 1`,
      ),
    ]);
    if (!contract.rows[0]) throw new NotFoundException('Договор не найден.');
    if (!type.rows[0]) throw new ConflictException('Тип письменной заявки не настроен.');
    return this.saveTicket(
      {
        subject: `Продление договора ${contract.rows[0].Name}`,
        description,
        ticketTypeId: type.rows[0].Id,
        contractId: input.contractId,
        draft: false,
      },
      principal,
      files,
      undefined,
      true,
    );
  }

  private async visibleTicketRecord(
    id: string,
    principal: Principal,
    db: SqlClient,
    permission = 'Ticket.Get',
  ) {
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');
    if (!principal.tenantId && !principal.permissions.includes(permission)) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    const result = await db.query<Record<string, unknown>>(
      `SELECT t.*,s."Name" AS "StatusName",s."IsPublic" AS "StatusPublic" FROM "Tickets" t JOIN "TicketStatuses" s ON s."Id"=t."TicketStatusId" WHERE t."Id"=$1 AND NOT t."IsDeleted"`,
      [id],
    );
    const ticket = result.rows[0];
    if (!ticket) throw new NotFoundException('Заявка не найдена.');
    if (principal.tenantId) {
      if (
        ticket.TenantId !== principal.tenantId ||
        (!(ticket.StatusPublic && ticket.StatusName !== 'Draft') &&
          ticket.CreatorId !== principal.id)
      ) {
        throw new NotFoundException('Заявка не найдена.');
      }
    }
    return ticket;
  }

  async assertTicketVisible(
    id: string,
    principal: Principal,
    db: SqlClient = this.database as unknown as SqlClient,
    permission = 'Ticket.Get',
  ) {
    return this.visibleTicketRecord(id, principal, db, permission);
  }

  async markRead(id: string, principal: Principal, input?: UpdateTicketReadDto) {
    return this.database.transaction(async (db) => {
      const ticket = await this.visibleTicketRecord(id, principal, db);
      if (input) {
        const updated = await db.query<Record<string, unknown>>(
          `UPDATE "Tickets" SET "ReadByClientDate"=$2,"ReadBySpecialistDate"=$3 WHERE "Id"=$1 RETURNING *`,
          [id, input.ReadByClientDate ?? null, input.ReadBySpecialistDate ?? null],
        );
        return updated.rows[0];
      }
      const isClient = principal.tenantId !== null;
      const readColumn = isClient ? 'ReadByClientDate' : 'ReadBySpecialistDate';
      if (!isClient) {
        const responsible = ticket.ResponsibleId
          ? await db.query(
              `SELECT 1 FROM "EmployeeProfiles" WHERE "Id"=$1 AND "IdentityUserId"=$2`,
              [ticket.ResponsibleId, principal.id],
            )
          : null;
        if (!responsible?.rowCount) return ticket;
      }
      await db.query(
        `UPDATE "TicketHistory" SET "${readColumn}"=COALESCE("${readColumn}",now()) WHERE "TicketId"=$1 AND NOT "IsDeleted"`,
        [id],
      );
      const updated = await db.query<Record<string, unknown>>(
        `UPDATE "Tickets" SET "${readColumn}"=COALESCE("${readColumn}",now()) WHERE "Id"=$1 RETURNING *`,
        [id],
      );
      return updated.rows[0];
    });
  }

  async updateDescription(
    id: string,
    input: UpdateTicketDescriptionDto,
    principal: Principal,
  ) {
    if (
      !principal.permissions.includes('Ticket') ||
      !principal.permissions.includes('Ticket.Edit')
    ) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');
    return this.database.transaction(async (db) => {
      await this.visibleTicketRecord(id, principal, db, 'Ticket.Edit');
      const result = await db.query<Record<string, unknown>>(
        `UPDATE "Tickets" SET "Description"=$2,"LastModificationTime"=now(),"LastModifierId"=$3 WHERE "Id"=$1 RETURNING "Id","Description"`,
        [id, input.description, principal.id],
      );
      return result.rows[0];
    });
  }

  async updateTicket(id: string, input: UpdateTicketDto, principal: Principal) {
    if (
      !principal.permissions.includes('Ticket') ||
      !principal.permissions.includes('Ticket.Edit')
    ) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');

    // TicketsAppService.UpdateTicketAsync recalculates the SLA deadline from
    // Clock.Now and the selected ticket type before mapping the full DTO.
    const calendarStart = new Date();
    const holidays = await this.workCalendar.holidays(
      calendarStart,
      new Date(calendarStart.getTime() + 30 * 86_400_000),
    );
    const now = new Date();
    return this.database.transaction(async (db) => {
      await this.visibleTicketRecord(id, principal, db, 'Ticket.Edit');
      const type = await db.query<{ seconds: string }>(
        `SELECT extract(epoch FROM "SLATime")::text AS seconds FROM "TicketTypes" WHERE "Id"=$1`,
        [input.ticketTypeId],
      );
      if (!type.rows[0]) throw new BadRequestException('Неизвестный тип заявки.');
      const status = await db.query(`SELECT 1 FROM "TicketStatuses" WHERE "Id"=$1`, [
        input.ticketStatusId,
      ]);
      if (!status.rowCount) throw new BadRequestException('Неизвестный статус заявки.');
      const sectionId = input.ticketSectionId ?? null;
      if (sectionId) {
        const section = await db.query(`SELECT 1 FROM "TicketSections" WHERE "Id"=$1`, [
          sectionId,
        ]);
        if (!section.rowCount) throw new BadRequestException('Раздел заявки не найден.');
      }
      const dueDate = calculateLegacyDeadline(
        now,
        Number(type.rows[0].seconds),
        holidays,
      );
      const updated = await db.query<Record<string, unknown>>(
        `UPDATE "Tickets" SET "Subject"=$2,"Description"=$3,"TicketTypeId"=$4,"TenantId"=$5,"TicketStatusId"=$6,"TicketSectionId"=$7,"CreatorId"=$8,"ContractId"=$9,"ReadByClientDate"=$10,"ReadBySpecialistDate"=$11,"DueDate"=$12,"LastModificationTime"=now(),"LastModifierId"=$13 WHERE "Id"=$1 AND NOT "IsDeleted" RETURNING *`,
        [
          id,
          input.subject,
          input.description,
          input.ticketTypeId,
          input.tenantId ?? null,
          input.ticketStatusId,
          sectionId,
          input.creatorId,
          input.contractId,
          input.readByClientDate ?? null,
          input.readBySpecialistDate ?? null,
          dueDate,
          principal.id,
        ],
      );
      if (!updated.rows[0]) throw new NotFoundException('Заявка не найдена.');
      return updated.rows[0];
    });
  }

  async patchTicket(id: string, input: UpdateTicketPatchDto, principal: Principal) {
    if (
      !principal.permissions.includes('Ticket') ||
      !principal.permissions.includes('Ticket.Edit')
    ) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (principal.tenantId) {
      throw new ForbiddenException('Изменение заявки доступно сотрудникам.');
    }
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');
    if (!Object.values(input).some((value) => value !== undefined)) {
      throw new BadRequestException('Нет изменений.');
    }
    if (input.subject !== undefined && !input.subject.trim()) {
      throw new BadRequestException('Тема заявки не может быть пустой.');
    }

    // The legacy adapter's partial update recalculates the deadline only when
    // ticketTypeId is supplied and does not run the C# monthly-counter path.
    const now = new Date();
    const holidays = input.ticketTypeId
      ? await this.workCalendar.holidays(now, new Date(now.getTime() + 30 * 86_400_000))
      : [];

    return this.database.transaction(async (db) => {
      const ticket = await this.visibleTicketRecord(id, principal, db, 'Ticket.Edit');
      if (input.contractId) {
        const contract = await db.query(
          `SELECT 1 FROM "Contracts" WHERE "Id"=$1 AND "TenantId" IS NOT DISTINCT FROM $2::uuid AND NOT "IsDeleted"`,
          [input.contractId, ticket.TenantId ?? null],
        );
        if (!contract.rowCount) throw new BadRequestException('Договор не найден.');
      }
      if (input.ticketSectionId) {
        const section = await db.query(`SELECT 1 FROM "TicketSections" WHERE "Id"=$1`, [
          input.ticketSectionId,
        ]);
        if (!section.rowCount) throw new BadRequestException('Раздел не найден.');
      }

      let dueDate: Date | undefined;
      if (input.ticketTypeId) {
        const type = await db.query<{ seconds: string }>(
          `SELECT extract(epoch FROM "SLATime")::text AS seconds FROM "TicketTypes" WHERE "Id"=$1`,
          [input.ticketTypeId],
        );
        if (!type.rows[0]) throw new BadRequestException('Неизвестный тип заявки.');
        dueDate = calculateLegacyDeadline(now, Number(type.rows[0].seconds), holidays);
      }

      let targetStatus: { Id: string; DisplayName: string | null } | undefined;
      if (input.statusId && input.statusId !== String(ticket.TicketStatusId)) {
        const status = await db.query<{
          Id: string;
          DisplayName: string | null;
        }>(`SELECT "Id","DisplayName" FROM "TicketStatuses" WHERE "Id"=$1`, [
          input.statusId,
        ]);
        targetStatus = status.rows[0];
        if (!targetStatus) throw new BadRequestException('Неизвестный статус.');
      }

      const values: unknown[] = [id];
      const assignments: string[] = [];
      const set = (column: string, value: unknown) => {
        values.push(value);
        assignments.push(`"${column}"=$${values.length}`);
      };
      if (input.subject !== undefined) set('Subject', input.subject.trim());
      if (input.description !== undefined) set('Description', input.description);
      if (input.ticketTypeId !== undefined) {
        set('TicketTypeId', input.ticketTypeId);
        set('DueDate', dueDate);
      }
      if (input.ticketSectionId !== undefined)
        set('TicketSectionId', input.ticketSectionId);
      if (input.contractId !== undefined) set('ContractId', input.contractId);
      if (targetStatus) set('TicketStatusId', targetStatus.Id);
      values.push(principal.id);
      assignments.push('"LastModificationTime"=now()');
      assignments.push(`"LastModifierId"=$${values.length}`);

      const updated = await db.query<Record<string, unknown>>(
        `UPDATE "Tickets" SET ${assignments.join(',')} WHERE "Id"=$1 AND NOT "IsDeleted" RETURNING *`,
        values,
      );
      const row = updated.rows[0];
      if (!row) throw new NotFoundException('Заявка не найдена.');

      if (targetStatus) {
        await db.query(
          `INSERT INTO "TicketHistory" ("Id","Description","TicketId","TicketStatusId","Type","CreatorId","CreationTime") VALUES ($1,$2,$3,$4,6,$5,now())`,
          [
            randomUUID(),
            `Статус заявки изменён на "${targetStatus.DisplayName ?? ''}"`,
            id,
            targetStatus.Id,
            principal.id,
          ],
        );
      }
      return row;
    });
  }

  async updateTicketSection(
    id: string,
    input: UpdateTicketSectionDto,
    principal: Principal,
  ) {
    if (
      !principal.permissions.includes('Ticket') ||
      !principal.permissions.includes('Ticket.Edit')
    ) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');
    return this.database.transaction(async (db) => {
      const ticket = await this.visibleTicketRecord(id, principal, db, 'Ticket.Edit');
      const sectionId = input.sectionId ?? null;
      if (sectionId) {
        const section = await db.query(`SELECT 1 FROM "TicketSections" WHERE "Id"=$1`, [
          sectionId,
        ]);
        if (!section.rowCount) throw new BadRequestException('Раздел заявки не найден.');
      }
      const oldSectionId = ticket.TicketSectionId ? String(ticket.TicketSectionId) : null;
      await db.query(
        `UPDATE "Tickets" SET "TicketSectionId"=$2,"LastModificationTime"=now(),"LastModifierId"=$3 WHERE "Id"=$1`,
        [id, sectionId, principal.id],
      );

      let contractId = ticket.ContractId ? String(ticket.ContractId) : null;
      if (!contractId && ticket.TenantId) {
        const activeContract = await db.query<{ Id: string }>(
          `SELECT "Id" FROM "Contracts" WHERE "TenantId"=$1 AND NOT "IsDeleted" ORDER BY "ContractFinishDate" DESC LIMIT 1`,
          [ticket.TenantId],
        );
        if (activeContract.rows[0]) {
          const isActive = await db.query<{ active: boolean }>(
            `SELECT "ContractFinishDate">now() AS active FROM "Contracts" WHERE "Id"=$1`,
            [activeContract.rows[0].Id],
          );
          if (isActive.rows[0]?.active) contractId = activeContract.rows[0].Id;
        }
      }
      // Runtime statistics migration 005 refreshes both groups from the ticket
      // row on UPDATE. Keep the legacy decrement only for tickets without a
      // ContractId, whose counter update uses the service's fallback contract.
      if (
        !ticket.ContractId &&
        contractId &&
        oldSectionId &&
        oldSectionId !== sectionId
      ) {
        await db.query(
          `UPDATE "ContractTicketsByTicketSectionByMonths" SET "Count"="Count"-1 WHERE "ContractId"=$1 AND "TicketSectionId"=$2 AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int`,
          [contractId, oldSectionId],
        );
      }
      return { Id: id, TicketSectionId: sectionId };
    });
  }

  async updateTicketStatus(
    id: string,
    input: UpdateTicketStatusDto,
    principal: Principal,
  ) {
    if (
      !principal.permissions.includes('Ticket') ||
      !principal.permissions.includes('Ticket.Edit')
    ) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');
    return this.database.transaction(async (db) => {
      const ticket = await this.visibleTicketRecord(id, principal, db, 'Ticket.Edit');
      if (String(ticket.TicketStatusId) === input.statusId) {
        return { Id: id, TicketStatusId: input.statusId, changed: false };
      }
      const status = await db.query<{
        Id: string;
        Name: string;
        DisplayName: string | null;
      }>(`SELECT "Id","Name","DisplayName" FROM "TicketStatuses" WHERE "Id"=$1`, [
        input.statusId,
      ]);
      if (!status.rows[0]) throw new NotFoundException('Статус заявки не найден.');
      await db.query(
        `UPDATE "Tickets" SET "TicketStatusId"=$2,"LastModificationTime"=now(),"LastModifierId"=$3 WHERE "Id"=$1`,
        [id, input.statusId, principal.id],
      );
      const historyId = randomUUID();
      await db.query(
        `INSERT INTO "TicketHistory" ("Id","Description","TicketId","CreationTime","CreatorId","TicketStatusId","Type") VALUES ($1,$2,$3,now(),NULL,$4,6)`,
        [
          historyId,
          `Статус заявки изменён на "${status.rows[0].DisplayName ?? ''}"`,
          id,
          input.statusId,
        ],
      );
      return {
        Id: id,
        TicketStatusId: input.statusId,
        TicketHistoryId: historyId,
        changed: true,
      };
    });
  }

  async updateTicketType(id: string, input: UpdateTicketTypeDto, principal: Principal) {
    if (
      !principal.permissions.includes('Ticket') ||
      !principal.permissions.includes('Ticket.Edit')
    ) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');

    // The old application asks the configured production calendar for a
    // thirty-day window before recalculating the SLA deadline.
    const calendarStart = new Date();
    const holidays = await this.workCalendar.holidays(
      calendarStart,
      new Date(calendarStart.getTime() + 30 * 86_400_000),
    );
    const now = new Date();
    return this.database.transaction(async (db) => {
      const ticket = await this.visibleTicketRecord(id, principal, db, 'Ticket.Edit');
      const type = await db.query<{ Id: string; seconds: string }>(
        `SELECT "Id",extract(epoch FROM "SLATime")::text AS seconds FROM "TicketTypes" WHERE "Id"=$1`,
        [input.typeId],
      );
      if (!type.rows[0]) throw new BadRequestException('Неизвестный тип заявки.');

      const oldTypeId = ticket.TicketTypeId ? String(ticket.TicketTypeId) : null;
      const dueDate = calculateLegacyDeadline(
        now,
        Number(type.rows[0].seconds),
        holidays,
      );
      await db.query(
        `UPDATE "Tickets" SET "TicketTypeId"=$2,"DueDate"=$3,"LastModificationTime"=now(),"LastModifierId"=$4 WHERE "Id"=$1`,
        [id, input.typeId, dueDate, principal.id],
      );

      let contractId = ticket.ContractId ? String(ticket.ContractId) : null;
      if (!contractId && ticket.TenantId) {
        const contract = await db.query<{ Id: string; active: boolean }>(
          `SELECT "Id","ContractFinishDate">$2 AS active FROM "Contracts" WHERE "TenantId"=$1 AND NOT "IsDeleted" ORDER BY "ContractFinishDate" DESC LIMIT 1`,
          [ticket.TenantId, now],
        );
        if (contract.rows[0]?.active) contractId = contract.rows[0].Id;
      }
      // Tickets with a ContractId are recalculated by migration 005's trigger.
      // For legacy tickets without one, the old service still decrements the
      // fallback contract's old group after the update.
      if (!ticket.ContractId && contractId && oldTypeId && oldTypeId !== input.typeId) {
        await db.query(
          `UPDATE "ContractTicketsByTicketTypeByMonths" SET "Count"="Count"-1 WHERE "ContractId"=$1 AND "TicketTypeId"=$2 AND "Year"=extract(year FROM $3::timestamptz)::int AND "Month"=extract(month FROM $3::timestamptz)::int`,
          [contractId, oldTypeId, now],
        );
      }
      const updated = await db.query<Record<string, unknown>>(
        `SELECT "Id","TicketTypeId","DueDate" FROM "Tickets" WHERE "Id"=$1`,
        [id],
      );
      return updated.rows[0];
    });
  }

  async setTicketConstraint(
    id: string,
    input: SetTicketConstraintDto,
    principal: Principal,
  ) {
    if (
      !principal.permissions.includes('Ticket') ||
      !principal.permissions.includes('Ticket.Edit')
    ) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');
    return this.database.transaction(async (db) => {
      // UpdateTicketConstraintByTicketIdAsync disables IMultiTenant; the
      // legacy operation authorizes by Ticket + Ticket.Edit, then loads by ID
      // globally without applying the caller's tenant visibility filter.
      const ticketResult = await db.query<{
        ContractId: string | null;
        TicketStatusId: string;
      }>(
        `SELECT "ContractId","TicketStatusId" FROM "Tickets" WHERE "Id"=$1 AND NOT "IsDeleted"`,
        [id],
      );
      const ticket = ticketResult.rows[0];
      if (!ticket) throw new NotFoundException('Заявка не найдена.');
      if (!ticket.ContractId) throw new ConflictException('Нет действующего договора.');

      const zeroUuid = '00000000-0000-0000-0000-000000000000';
      if (input.constraintTypeId.toLowerCase() === zeroUuid) {
        return { Id: id, ignored: true };
      }
      const constraint = await db.query<{ Name: string | null }>(
        `SELECT "Name" FROM "ConstraintTypes" WHERE "Id"=$1`,
        [input.constraintTypeId],
      );
      if (!constraint.rows[0])
        throw new BadRequestException('Неизвестный тип ограничения.');

      const historyId = randomUUID();
      await db.query(
        `INSERT INTO "TicketHistory" ("Id","Description","TicketId","CreationTime","CreatorId","TicketStatusId","Type") VALUES ($1,'',$2,now(),$3,$4,1)`,
        [historyId, id, principal.id, ticket.TicketStatusId],
      );
      let limitHistoryId: string | null = null;
      if (input.value !== 0) {
        limitHistoryId = randomUUID();
        await db.query(
          `INSERT INTO "TicketHistory" ("Id","Description","TicketId","CreationTime","CreatorId","TicketStatusId","Type") VALUES ($1,$2,$3,now(),$4,$5,4)`,
          [
            limitHistoryId,
            `Установлено ограничение типа "${constraint.rows[0].Name ?? ''}" в размере ${input.value}`,
            id,
            principal.id,
            ticket.TicketStatusId,
          ],
        );
      }
      const spentHistoryId = randomUUID();
      await db.query(
        `INSERT INTO "TicketHoursSpentHistories" ("Id","Spent","ConstraintTypeId","TicketHistoryId","CreationTime","CreatorId") VALUES ($1,$2,$3,$4,now(),$5)`,
        [spentHistoryId, input.value, input.constraintTypeId, historyId, principal.id],
      );
      return {
        Id: spentHistoryId,
        Spent: input.value,
        ConstraintTypeId: input.constraintTypeId,
        TicketHistoryId: historyId,
        LimitHistoryId: limitHistoryId,
      };
    });
  }

  async assign(id: string, input: AssignTicketDto, principal: Principal) {
    if (!principal.permissions.includes('SpecialistManagement.Create')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');
    return this.database.transaction(async (db) => {
      const ticket = await this.visibleTicketRecord(id, principal, db);
      const newSpecialistId = input.specialistId ?? null;
      if (!ticket.ResponsibleId && !newSpecialistId) return null;
      if (ticket.ResponsibleId === newSpecialistId) {
        if (!newSpecialistId) return null;
        const same = await db.query<Record<string, unknown>>(
          `SELECT e."Id",e."FirstName",e."LastName",e."MiddleName",e."JobPost",e."Phone" FROM "EmployeeProfiles" e WHERE e."Id"=$1`,
          [newSpecialistId],
        );
        return same.rows[0] ?? null;
      }

      const inProgress = await db.query<{ Id: string }>(
        `SELECT "Id" FROM "TicketStatuses" WHERE lower("Name")=lower('InProgress') LIMIT 1`,
      );
      if (!inProgress.rows[0])
        throw new ConflictException('Статус «В работе» не настроен.');
      let specialist: Record<string, unknown> | null = null;
      let specialistName = '';
      if (newSpecialistId) {
        const found = await db.query<Record<string, unknown>>(
          `SELECT e."Id",e."FirstName",e."LastName",e."MiddleName",e."JobPost",e."Phone",u."Surname",u."UserName" FROM "EmployeeProfiles" e LEFT JOIN "AbpUsers" u ON u."Id"=e."IdentityUserId" WHERE e."Id"=$1`,
          [newSpecialistId],
        );
        specialist = found.rows[0] ?? null;
        if (!specialist) throw new BadRequestException('Сотрудник не найден.');
        specialistName = String(
          specialist.LastName ?? specialist.Surname ?? specialist.UserName ?? '',
        );
      }
      const description = !newSpecialistId
        ? 'Заявка снята со специалиста'
        : !ticket.ResponsibleId
          ? `Заявка назначена на сотрудника ${specialistName}`
          : `Заявка переназначена на сотрудника ${specialistName}`;
      await db.query(
        `INSERT INTO "TicketHistory" ("Id","Description","TicketId","CreationTime","CreatorId","TicketStatusId","Type") VALUES ($1,$2,$3,now(),$4,$5,2)`,
        [randomUUID(), description, id, principal.id, inProgress.rows[0].Id],
      );
      await db.query(
        `UPDATE "Tickets" SET "ResponsibleId"=$2,"LastModificationTime"=now(),"LastModifierId"=$3 WHERE "Id"=$1`,
        [id, newSpecialistId, principal.id],
      );
      return specialist;
    });
  }

  async removeAssignedSpecialist(
    id: string,
    input: AssignTicketDto,
    principal: Principal,
  ) {
    if (!principal.permissions.includes('SpecialistManagement.Delete')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');
    return this.database.transaction(async (db) => {
      const ticket = await this.visibleTicketRecord(id, principal, db);
      const employeeProfileId = input.specialistId ?? null;
      if (ticket.ResponsibleId !== employeeProfileId) return { removed: false };
      const employee = employeeProfileId
        ? await db.query<{ IdentityUserId: string }>(
            `SELECT "IdentityUserId" FROM "EmployeeProfiles" WHERE "Id"=$1`,
            [employeeProfileId],
          )
        : { rows: [] as { IdentityUserId: string }[] };
      await db.query(
        `INSERT INTO "TicketHistory" ("Id","Description","TicketId","CreationTime","CreatorId","TicketStatusId","Type") VALUES ($1,'Снят специалист по заявки',$2,now(),$3,$4,2)`,
        [
          randomUUID(),
          id,
          employee.rows[0]?.IdentityUserId ?? null,
          ticket.TicketStatusId,
        ],
      );
      await db.query(
        `UPDATE "Tickets" SET "ResponsibleId"=NULL,"LastModificationTime"=now(),"LastModifierId"=$2 WHERE "Id"=$1`,
        [id, principal.id],
      );
      return { removed: true };
    });
  }

  async createNotPickUp(id: string, principal: Principal) {
    if (!principal.permissions.includes('TicketHistory.Create')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');
    return this.database.transaction(async (db) => {
      // TicketHistoryAppService.CreateNotPickUpTicketHistoryAsync disables the
      // tenant filter and is authorized by TicketHistory.Create only.
      const ticketResult = await db.query<{
        Id: string;
        CreatorId: string | null;
        TicketStatusId: string;
        ResponsibleId: string | null;
      }>(
        `SELECT "Id","CreatorId","TicketStatusId","ResponsibleId" FROM "Tickets" WHERE "Id"=$1 AND NOT "IsDeleted"`,
        [id],
      );
      const ticket = ticketResult.rows[0];
      if (!ticket) throw new NotFoundException('Заявка не найдена.');
      if (!ticket.ResponsibleId) {
        throw new ConflictException(
          'Нет исполнителя заявки. Укажите исполнителя сначала.',
        );
      }
      const specialist = await db.query<{ Phone: string | null }>(
        `SELECT "Phone" FROM "EmployeeProfiles" WHERE "Id"=$1`,
        [ticket.ResponsibleId],
      );
      if (!specialist.rows[0]) {
        throw new ConflictException('Исполнитель заявки не найден.');
      }
      const time = new Date().toISOString().slice(11, 16);
      // The C# conditional checks the already non-null profile, not Phone;
      // retain the "с номера  " fragment even when the phone is null.
      const description = `Специалист не смог вам дозвониться с номера ${specialist.rows[0].Phone ?? ''} в ${time}`;
      const result = await db.query<Record<string, unknown>>(
        `INSERT INTO "TicketHistory" ("Id","Description","TicketId","CreationTime","CreatorId","TicketStatusId","Type") VALUES ($1,$2,$3,now(),$4,$5,3) RETURNING *`,
        [randomUUID(), description, id, ticket.CreatorId, ticket.TicketStatusId],
      );
      // The subsequent legacy Ticket.UpdateStatus call receives the same
      // status ID and is therefore a no-op; no second status-history row exists.
      return result.rows[0];
    });
  }

  async createStandaloneHistory(
    input: CreateStandaloneTicketHistoryDto,
    principal: Principal,
  ) {
    if (!principal.permissions.includes('TicketHistory.Create')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    return this.database.transaction(async (db) => {
      const ticketResult = await db.query<{
        Id: string;
        TicketStatusId: string;
        ResponsibleId: string | null;
      }>(
        `SELECT "Id","TicketStatusId","ResponsibleId" FROM "Tickets" WHERE "Id"=$1 AND NOT "IsDeleted"`,
        [input.ticketId],
      );
      const ticket = ticketResult.rows[0];
      if (!ticket) throw new NotFoundException('Заявка не найдена.');

      const currentStatusResult = await db.query<{
        Name: string;
        DisplayName: string | null;
      }>(`SELECT "Name","DisplayName" FROM "TicketStatuses" WHERE "Id"=$1`, [
        ticket.TicketStatusId,
      ]);
      const currentStatus = currentStatusResult.rows[0];
      if (!currentStatus) throw new NotFoundException('Статус заявки не найден.');

      const responsibleProfile = ticket.ResponsibleId
        ? await db.query<{ IdentityUserId: string }>(
            `SELECT "IdentityUserId" FROM "CustomerUserProfiles" WHERE "Id"=$1`,
            [ticket.ResponsibleId],
          )
        : null;
      const responsibleIdentityId = responsibleProfile?.rows[0]?.IdentityUserId ?? null;
      const type = responsibleIdentityId === (input.creatorId ?? null) ? 1 : 0;
      const historyId = randomUUID();
      const history = await db.query<Record<string, unknown>>(
        `INSERT INTO "TicketHistory" ("Id","Description","TicketId","TicketStatusId","Type","CreatorId","CreationTime") VALUES ($1,$2,$3,$4,$5,$6,now()) RETURNING *`,
        [
          historyId,
          input.description,
          input.ticketId,
          input.ticketStatusId,
          type,
          input.creatorId ?? null,
        ],
      );

      if (ticket.TicketStatusId !== input.ticketStatusId) {
        await db.query(
          `INSERT INTO "TicketHistory" ("Id","Description","TicketId","TicketStatusId","Type","CreatorId","CreationTime") VALUES ($1,$2,$3,$4,6,NULL,now())`,
          [
            randomUUID(),
            `Статус заявки изменён на "${currentStatus.DisplayName ?? ''}"`,
            input.ticketId,
            input.ticketStatusId,
          ],
        );
      }
      // The legacy service calls repository UpdateAsync even when UpdateStatus
      // was a same-status no-op, so retain the ticket's modification audit.
      await db.query(
        `UPDATE "Tickets" SET "TicketStatusId"=$2,"LastModificationTime"=now(),"LastModifierId"=$3 WHERE "Id"=$1`,
        [input.ticketId, input.ticketStatusId, principal.id],
      );
      // The legacy method maps dto.Attachments into a local variable but never
      // persists or links those files. TicketHistoryId and Type are also ignored.
      const dto = await db.query<Record<string, unknown>>(
        `SELECT h.*,u."Name" AS "FirstName",u."Surname" AS "LastName",NULL::text AS "MiddleName",u."UserName",(h."Type"<>0) AS "IsSpecialistMessage",NULL::jsonb AS "Attachments" FROM "TicketHistory" h LEFT JOIN "AbpUsers" u ON u."Id"=h."CreatorId" WHERE h."Id"=$1`,
        [historyId],
      );
      return dto.rows[0] ?? history.rows[0];
    });
  }

  async createAdminHistory(input: CreateAdminTicketHistoryDto, principal: Principal) {
    if (!principal.permissions.includes('TicketHistory.Create')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    const zeroGuid = '00000000-0000-0000-0000-000000000000';
    return this.database.transaction(async (db) => {
      const ticketResult = await db.query<{
        Id: string;
        TicketStatusId: string;
        ResponsibleId: string | null;
        ContractId: string | null;
      }>(
        `SELECT "Id","TicketStatusId","ResponsibleId","ContractId" FROM "Tickets" WHERE "Id"=$1 AND NOT "IsDeleted"`,
        [input.ticketId],
      );
      const ticket = ticketResult.rows[0];
      if (!ticket) throw new NotFoundException('Заявка не найдена.');

      const template = input.answerTemplateId
        ? await db.query<{ Description: string | null }>(
            `SELECT "Description" FROM "AnswerTemplates" WHERE "Id"=$1`,
            [input.answerTemplateId],
          )
        : null;
      const description = `${template?.rows[0]?.Description ?? ''} ${input.description ?? ''}`;
      const historyId = randomUUID();
      const type = input.isInternal ? 5 : 1;
      const history = await db.query<Record<string, unknown>>(
        `INSERT INTO "TicketHistory" ("Id","Description","TicketId","TicketStatusId","Type","CreatorId","IsInternal","CreationTime") VALUES ($1,$2,$3,$4,$5,$6,$7,now()) RETURNING *`,
        [
          historyId,
          description,
          input.ticketId,
          input.ticketStatusId ?? zeroGuid,
          type,
          input.creatorId ?? null,
          Boolean(input.isInternal),
        ],
      );

      const statusId = input.ticketStatusId ?? zeroGuid;
      if (statusId !== zeroGuid) {
        const statusResult = await db.query<{ DisplayName: string | null }>(
          `SELECT "DisplayName" FROM "TicketStatuses" WHERE "Id"=$1`,
          [statusId],
        );
        if (!statusResult.rows[0])
          throw new NotFoundException('Статус заявки не найден.');
        if (ticket.TicketStatusId !== statusId) {
          await db.query(
            `INSERT INTO "TicketHistory" ("Id","Description","TicketId","TicketStatusId","Type","CreatorId","CreationTime") VALUES ($1,$2,$3,$4,6,NULL,now())`,
            [
              randomUUID(),
              `Статус заявки изменён на "${statusResult.rows[0].DisplayName ?? ''}"`,
              input.ticketId,
              statusId,
            ],
          );
        }
        // The C# service calls UpdateAsync whenever a non-empty status was
        // submitted, even when Ticket.UpdateStatus leaves the value unchanged.
        await db.query(
          `UPDATE "Tickets" SET "TicketStatusId"=$2,"LastModificationTime"=now(),"LastModifierId"=$3 WHERE "Id"=$1`,
          [input.ticketId, statusId, principal.id],
        );
      }

      const constraintId = input.constraintTypeId ?? zeroGuid;
      if (
        (ticket.ContractId === null || ticket.ContractId !== zeroGuid) &&
        constraintId !== zeroGuid
      ) {
        await db.query(
          `INSERT INTO "TicketHoursSpentHistories" ("Id","Spent","ConstraintTypeId","TicketHistoryId","CreationTime","CreatorId") VALUES ($1,$2,$3,$4,now(),$5)`,
          [
            randomUUID(),
            input.ticketHoursSpentHistoryCount ?? 0,
            constraintId,
            historyId,
            principal.id,
          ],
        );
        const lastSettingResult = await db.query<{
          Max: number;
          Month: number;
          CurrentMonth: number;
        }>(
          `SELECT "Max",extract(month FROM "CreationTime")::int AS "Month",extract(month FROM now())::int AS "CurrentMonth" FROM "ContractSettings" ORDER BY "CreationTime" DESC LIMIT 1`,
        );
        const lastSetting = lastSettingResult.rows[0];
        if (!lastSetting || lastSetting.Month !== lastSetting.CurrentMonth) {
          await db.query(
            `INSERT INTO "ContractSettings" ("Id","Max","ConstraintTypeId","ContractId","CreationTime","CreatorId") VALUES ($1,$2,$3,$4,now(),$5)`,
            [
              randomUUID(),
              lastSetting?.Max ?? (input.ticketHoursSpentHistoryCount ?? 0) + 10,
              constraintId,
              ticket.ContractId ?? zeroGuid,
              principal.id,
            ],
          );
        }
      }

      const dto = await db.query<Record<string, unknown>>(
        `SELECT h.*,u."Name" AS "FirstName",u."Surname" AS "LastName",NULL::text AS "MiddleName",u."UserName",(h."Type"<>0) AS "IsSpecialistMessage",NULL::jsonb AS "Attachments" FROM "TicketHistory" h LEFT JOIN "AbpUsers" u ON u."Id"=h."CreatorId" WHERE h."Id"=$1`,
        [historyId],
      );
      return dto.rows[0] ?? history.rows[0];
    });
  }

  async markHistoryRead(
    ticketId: string,
    historyId: string,
    principal: Principal,
    input?: UpdateTicketReadDto,
  ) {
    return this.database.transaction(async (db) => {
      await this.visibleTicketRecord(ticketId, principal, db);
      if (input) {
        const updated = await db.query<Record<string, unknown>>(
          `UPDATE "TicketHistory" SET "ReadByClientDate"=$3,"ReadBySpecialistDate"=$4 WHERE "Id"=$1 AND "TicketId"=$2 AND NOT "IsDeleted" RETURNING *`,
          [
            historyId,
            ticketId,
            input.ReadByClientDate ?? null,
            input.ReadBySpecialistDate ?? null,
          ],
        );
        if (!updated.rows[0]) throw new NotFoundException('Сообщение не найдено.');
        return updated.rows[0];
      }
      const readColumn = principal.tenantId ? 'ReadByClientDate' : 'ReadBySpecialistDate';
      const visibility = principal.tenantId ? 'AND NOT "IsInternal" AND "Type"<>5' : '';
      const result = await db.query<Record<string, unknown>>(
        `UPDATE "TicketHistory" SET "${readColumn}"=COALESCE("${readColumn}",now()) WHERE "Id"=$1 AND "TicketId"=$2 AND NOT "IsDeleted" ${visibility} RETURNING *`,
        [historyId, ticketId],
      );
      if (!result.rows[0]) throw new NotFoundException('Сообщение не найдено.');
      return result.rows[0];
    });
  }

  async historyPage(
    ticketId: string,
    query: TicketHistoryQueryDto,
    principal: Principal,
    historyId?: string,
  ) {
    let values: unknown[];
    let where: string[];
    if (historyId) {
      // TicketHistoryAppService.GetTicketHistoryAsync has only the
      // TicketHistory.Get grant and disables the tenant filter. Its contract
      // is a global lookup by history ID; the Razor page applies ticket-read
      // access separately before exposing this action.
      if (!principal.permissions.includes('TicketHistory.Get')) {
        throw new ForbiddenException('Недостаточно прав.');
      }
      values = [historyId];
      where = ['h."Id"=$1', 'NOT h."IsDeleted"'];
    } else {
      await this.visibleTicketRecord(
        ticketId,
        principal,
        this.database.pool,
        'Ticket.Get',
      );
      values = [ticketId];
      where = ['h."TicketId"=$1', 'NOT h."IsDeleted"'];
      if (principal.tenantId) where.push('NOT h."IsInternal" AND h."Type"<>5');
    }
    if (query.type !== undefined) {
      values.push(query.type);
      where.push(`h."Type"=$${values.length}`);
    }
    const abpPaging =
      query.skipCount !== undefined ||
      query.maxResultCount !== undefined ||
      query.sorting !== undefined;
    const skip = query.skipCount ?? query.skip;
    const take =
      query.maxResultCount === 0
        ? 10
        : (query.maxResultCount ?? (abpPaging ? 10 : query.take));
    const sortMatch = query.sorting
      ?.trim()
      .match(/^(CreationTime|Id|Type)\s+(ASC|DESC)$/i);
    if (query.sorting?.trim() && !sortMatch)
      throw new BadRequestException('Недопустимая сортировка истории.');
    const direction = sortMatch
      ? sortMatch[2]!.toUpperCase()
      : (query.direction ?? (abpPaging ? 'desc' : 'asc')).toUpperCase();
    const orderBy = sortMatch
      ? `h."${sortMatch[1]}" ${direction}`
      : `h."CreationTime" ${direction}`;
    const from = `FROM "TicketHistory" h LEFT JOIN "AbpUsers" u ON u."Id"=h."CreatorId" WHERE ${where.join(' AND ')}`;
    const page = await this.database.query<Record<string, unknown>>(
      `SELECT h.*,u."Name" AS "FirstName",u."Surname" AS "LastName",NULL::text AS "MiddleName",
              u."UserName",u."Name" AS "CreatorName",u."Surname" AS "CreatorSurname",
              (h."Type"<>0) AS "IsSpecialistMessage",NULL::jsonb AS "Attachments"
       ${from} ORDER BY ${orderBy},h."Id" ASC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, historyId ? 1 : take, historyId ? 0 : skip],
    );
    if (historyId) {
      if (!page.rows[0]) throw new NotFoundException('Сообщение не найдено.');
      return page.rows[0];
    }
    const count = await this.database.query<{ totalCount: number }>(
      `SELECT count(*)::integer AS "totalCount" ${from}`,
      values,
    );
    return { items: page.rows, totalCount: count.rows[0]?.totalCount ?? 0 };
  }

  async updateHistoryDescription(
    _ticketId: string,
    historyId: string,
    input: UpdateTicketHistoryDescriptionDto,
    principal: Principal,
  ) {
    // TicketHistoryAppService.UpdateTicketHistoryDescriptionAsync is authorized
    // by its leaf grant only, disables the tenant filter and updates by history ID.
    if (!principal.permissions.includes('TicketHistory.Edit')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    return this.database.transaction(async (db) => {
      const result = await db.query<Record<string, unknown>>(
        `UPDATE "TicketHistory" SET "Description"=$2,"LastModificationTime"=now(),"LastModifierId"=$3 WHERE "Id"=$1 AND NOT "IsDeleted" RETURNING *`,
        [historyId, input.description, principal.id],
      );
      if (!result.rows[0]) throw new NotFoundException('Сообщение не найдено.');
      return result.rows[0];
    });
  }

  async deleteHistory(_ticketId: string, historyId: string, principal: Principal) {
    // TicketsAppService.DeleteTicketHistoryRecordByIdAsync is class-authorized
    // by Ticket and method-authorized by Ticket.Delete. TicketHistory.Delete
    // gates the Razor button only; the C# API disables the tenant filter and
    // deletes by history ID without loading its parent ticket.
    if (
      !principal.permissions.includes('Ticket') ||
      !principal.permissions.includes('Ticket.Delete')
    ) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    return this.database.transaction(async (db) => {
      const result = await db.query<Record<string, unknown>>(
        `UPDATE "TicketHistory" SET "IsDeleted"=true,"DeleterId"=$2,"DeletionTime"=now(),"LastModificationTime"=now(),"LastModifierId"=$2 WHERE "Id"=$1 AND NOT "IsDeleted" RETURNING *`,
        [historyId, principal.id],
      );
      if (!result.rows[0]) throw new NotFoundException('Сообщение не найдено.');
      return result.rows[0];
    });
  }

  private assertStaffHistoryMutationAccess(
    principal: Principal,
    permission: 'TicketHistory.Edit' | 'TicketHistory.Delete',
  ) {
    if (
      principal.tenantId ||
      principal.roles.includes('Клиент') ||
      !principal.permissions.includes('Ticket') ||
      !principal.permissions.includes('Ticket.Get') ||
      !principal.permissions.includes(permission)
    ) {
      throw new ForbiddenException('Недостаточно прав.');
    }
  }

  async deleteTicket(id: string, principal: Principal) {
    if (
      !principal.permissions.includes('Ticket') ||
      !principal.permissions.includes('Ticket.Delete')
    ) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (
      !principal.roles.some(
        (role) => role === 'admin' || role === 'Руководитель отдела продаж',
      )
    ) {
      throw new ForbiddenException('Удаление заявки недоступно.');
    }
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');
    return this.database.transaction(async (db) => {
      await this.visibleTicketRecord(id, principal, db, 'Ticket.Delete');
      const result = await db.query<Record<string, unknown>>(
        `UPDATE "Tickets" SET "IsDeleted"=true,"DeletionTime"=now(),"DeleterId"=$2,"LastModificationTime"=now(),"LastModifierId"=$2 WHERE "Id"=$1 AND NOT "IsDeleted" RETURNING "Id","IsDeleted","DeletionTime","DeleterId"`,
        [id, principal.id],
      );
      if (!result.rows[0]) throw new NotFoundException('Заявка не найдена.');
      return result.rows[0];
    });
  }

  async setFavorite(id: string, input: SetTicketFavoriteDto, principal: Principal) {
    return this.database.transaction(async (db) => {
      await this.visibleTicketRecord(id, principal, db);
      if (
        !principal.tenantId &&
        !input.favorite &&
        !principal.permissions.includes('Ticket.Delete')
      ) {
        throw new ForbiddenException('Недостаточно прав.');
      }
      let ownerId = principal.id;
      let table: string;
      let column: string;
      if (principal.tenantId) {
        const profile = await db.query<{ Id: string }>(
          `SELECT "Id" FROM "CustomerUserProfiles" WHERE "IdentityUserId"=$1 AND "TenantId"=$2 LIMIT 1`,
          [principal.id, principal.tenantId],
        );
        ownerId = profile.rows[0]?.Id ?? '';
        table = 'TicketClientFavorites';
        column = 'ClientId';
      } else {
        table = 'TicketSpecialistFavorites';
        column = 'SpecialistId';
      }
      if (!ownerId) throw new ConflictException('Профиль клиента не найден.');
      if (input.favorite) {
        await db.query(
          `INSERT INTO "${table}" ("TicketId","${column}") VALUES ($1,$2) ON CONFLICT DO NOTHING`,
          [id, ownerId],
        );
      } else {
        await db.query(`DELETE FROM "${table}" WHERE "TicketId"=$1 AND "${column}"=$2`, [
          id,
          ownerId,
        ]);
      }
      return { favorite: input.favorite };
    });
  }

  async favoriteList(query: TicketFavoriteListQueryDto, principal: Principal) {
    if (!principal.tenantId && !principal.permissions.includes('Ticket.Get')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    return this.database.transaction(async (db) => {
      const skip = query.skipCount ?? 0;
      const take = query.maxResultCount ?? 10;
      if (principal.tenantId) {
        const profile = await db.query<{ Id: string }>(
          `SELECT "Id" FROM "CustomerUserProfiles" WHERE "IdentityUserId"=$1 AND "TenantId"=$2 LIMIT 1`,
          [principal.id, principal.tenantId],
        );
        const profileId = profile.rows[0]?.Id;
        if (!profileId) throw new ConflictException('Профиль клиента не найден.');
        const count = await db.query<{ totalCount: string }>(
          `SELECT count(*)::text AS "totalCount" FROM "TicketClientFavorites" WHERE "ClientId"=$1`,
          [profileId],
        );
        const result = await db.query<Record<string, unknown>>(
          `SELECT "ClientId" AS "CustomerUserProfileId","TicketId" FROM "TicketClientFavorites" WHERE "ClientId"=$1 ORDER BY "TicketId" DESC LIMIT $2 OFFSET $3`,
          [profileId, take, skip],
        );
        return { totalCount: Number(count.rows[0]?.totalCount ?? 0), items: result.rows };
      }
      const count = await db.query<{ totalCount: string }>(
        `SELECT count(*)::text AS "totalCount" FROM "TicketSpecialistFavorites" WHERE "SpecialistId"=$1`,
        [principal.id],
      );
      const result = await db.query<Record<string, unknown>>(
        `SELECT "CustomerUserProfileId","TicketId" FROM "TicketSpecialistFavorites" WHERE "SpecialistId"=$1 ORDER BY "TicketId" DESC LIMIT $2 OFFSET $3`,
        [principal.id, take, skip],
      );
      return { totalCount: Number(count.rows[0]?.totalCount ?? 0), items: result.rows };
    });
  }

  async setRating(id: string, input: SetTicketRatingDto, principal: Principal) {
    if (!principal.tenantId) throw new ForbiddenException('Оценка доступна клиенту.');
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');
    const ticketId = BigInt(id);
    return this.prisma.$transaction(async (transaction) => {
      const ticket = await transaction.tickets.findFirst({
        where: {
          id: ticketId,
          isDeleted: false,
          tenantId: principal.tenantId,
          OR: [
            {
              ticketStatuses: {
                is: { isPublic: true, name: { not: 'Draft' } },
              },
            },
            { creatorId: principal.id },
          ],
        },
        select: {
          id: true,
          employeeProfiles: { select: { identityUserId: true } },
        },
      });
      if (!ticket) throw new NotFoundException('Заявка не найдена.');

      const comment = input.comment?.trim() || null;
      const now = new Date();
      const updated = await transaction.tickets.update({
        where: { id: ticket.id },
        data: {
          rating: input.rating,
          ratingComment: comment,
          lastModificationTime: now,
          lastModifierId: principal.id,
        },
        select: { id: true, rating: true, ratingComment: true },
      });

      if (ticket.employeeProfiles?.identityUserId) {
        const category = await transaction.notificationCategories.findFirst({
          where: { name: { contains: 'Оценка ответа', mode: 'insensitive' } },
          select: { id: true },
        });
        await transaction.userNotifications.create({
          data: {
            id: randomUUID(),
            title: `оценил(а) ответ по заявке ${ticket.id}`,
            url: `/tickets/details/${ticket.id}`,
            identityUserId: ticket.employeeProfiles.identityUserId,
            notificationCategoryId: category?.id ?? null,
            creationTime: now,
            creatorId: principal.id,
            rating: input.rating,
            ratingComment: comment,
          },
        });
      }

      return {
        Id: updated.id.toString(),
        Rating: updated.rating,
        Comment: updated.ratingComment,
      };
    });
  }

  async getRating(id: string, principal: Principal) {
    if (!principal.tenantId && !principal.permissions.includes('Ticket.Get')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');
    const ticket = await this.prisma.tickets.findFirst({
      where: {
        id: BigInt(id),
        isDeleted: false,
        ...(principal.tenantId
          ? {
              tenantId: principal.tenantId,
              OR: [
                {
                  ticketStatuses: {
                    is: { isPublic: true, name: { not: 'Draft' } },
                  },
                },
                { creatorId: principal.id },
              ],
            }
          : {}),
      },
      select: { rating: true, ratingComment: true },
    });
    if (!ticket) throw new NotFoundException('Заявка не найдена.');
    return { Rating: ticket.rating, Comment: ticket.ratingComment };
  }

  async list(query: TicketListQueryDto, principal: Principal) {
    if (!principal.tenantId && !principal.permissions.includes('Ticket.Get')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    const where: Prisma.TicketsWhereInput = { isDeleted: false };
    const hostListFilter = principal.tenantId === null;
    if (principal.tenantId) {
      where.tenantId = principal.tenantId;
      where.OR = [
        { ticketStatuses: { is: { isPublic: true, name: { not: 'Draft' } } } },
        { creatorId: principal.id },
      ];
    } else if (query.tenantId) {
      where.tenantId = query.tenantId;
    }

    const addAnd = (filter: Prisma.TicketsWhereInput) => {
      where.AND = [...(Array.isArray(where.AND) ? where.AND : []), filter];
    };

    if (query.identityUserId) where.creatorId = query.identityUserId;
    if (query.managerId) {
      addAnd({
        tenantProfiles: {
          is: {
            OR: [
              { responsibleManagerId: query.managerId },
              { tenantProfileManagers: { some: { managerId: query.managerId } } },
            ],
          },
        },
      });
    }
    if (query.servicePackageId ?? query.searchServicePackageId) {
      addAnd({
        contracts: {
          is: {
            contractServicePackages: {
              some: {
                servicePackageId: query.servicePackageId ?? query.searchServicePackageId,
              },
            },
          },
        },
      });
    }

    if (query.favoritesOnly === 'true') {
      if (principal.tenantId) {
        const profile = await this.prisma.customerProfile.findFirst({
          where: { identityUserId: principal.id, tenantId: principal.tenantId },
          select: { id: true },
        });
        if (!profile) throw new ConflictException('Профиль клиента не найден.');
        where.ticketClientFavorites = { some: { clientId: profile.id } };
      } else {
        where.ticketSpecialistFavorites = { some: { specialistId: principal.id } };
      }
    }

    if (query.responsibleId) where.responsibleId = query.responsibleId;
    const requestedTicketId = query.ticketId ?? query.searchTicketId;
    if (requestedTicketId && /^\d+$/.test(requestedTicketId))
      where.id = BigInt(requestedTicketId);
    const statusId =
      query.statusId ?? (!hostListFilter ? query.searchTicketStatusId : undefined);
    if (statusId && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(statusId))
      where.ticketStatusId = statusId;
    else if (query.status) {
      where.ticketStatuses = {
        is: { name: { equals: query.status, mode: 'insensitive' } },
      };
    }
    if (query.statusGroup === 'closed') {
      addAnd({
        ticketStatuses: { is: { name: { equals: 'Answered', mode: 'insensitive' } } },
      });
    } else if (query.statusGroup === 'active') {
      addAnd({
        ticketStatuses: { is: { name: { not: 'Answered', mode: 'insensitive' } } },
      });
    }
    const typeId =
      query.typeId ?? (!hostListFilter ? query.searchTicketTypeId : undefined);
    if (typeId) where.ticketTypeId = typeId;
    const sectionId =
      query.sectionId ?? (!hostListFilter ? query.searchTicketSectionId : undefined);
    if (sectionId) where.ticketSectionId = sectionId;

    const searchCreationTime = query.searchCreationTime
      ? new Date(query.searchCreationTime)
      : undefined;
    const searchDueDate = query.searchDueDate ? new Date(query.searchDueDate) : undefined;
    if (hostListFilter) {
      if (query.searchResponsibleFullName?.trim()) {
        addAnd({
          employeeProfiles: {
            is: {
              lastName: {
                contains: query.searchResponsibleFullName.trim().replaceAll('.', ''),
                mode: 'insensitive',
              },
            },
          },
        });
      }

      if (query.searchCreatorFullName?.trim()) {
        const creatorName = query.searchCreatorFullName.trim().replaceAll('.', '');
        const nameParts = creatorName.split(/\s+/).filter(Boolean);
        const creatorFilters: Prisma.TicketsWhereInput[] = [
          { user: { is: { surname: { contains: creatorName, mode: 'insensitive' } } } },
          { user: { is: { name: { contains: creatorName, mode: 'insensitive' } } } },
        ];
        if (nameParts.length > 1) {
          creatorFilters.push({
            AND: [
              {
                user: {
                  is: { surname: { contains: nameParts[0]!, mode: 'insensitive' } },
                },
              },
              {
                user: {
                  is: {
                    name: {
                      contains: nameParts[nameParts.length - 1]!,
                      mode: 'insensitive',
                    },
                  },
                },
              },
            ],
          });
        }
        addAnd({ OR: creatorFilters });
      } else if (query.searchSubject?.trim()) {
        const subject = query.searchSubject.trim();
        const matches: Prisma.TicketsWhereInput[] = [
          { subject: { contains: subject, mode: 'insensitive' } },
        ];
        if (/^\d+$/.test(subject)) matches.push({ id: BigInt(subject) });
        addAnd({ OR: matches });
      } else if (query.searchCustomerLongName?.trim()) {
        addAnd({
          tenantProfiles: {
            is: {
              longName: {
                contains: query.searchCustomerLongName.trim(),
                mode: 'insensitive',
              },
            },
          },
        });
      } else if (searchCreationTime) {
        addAnd({ creationTime: { gte: searchCreationTime } });
      } else if (query.searchTicketId?.trim()) {
        if (/^\d+$/.test(query.searchTicketId.trim()))
          where.id = BigInt(query.searchTicketId.trim());
      } else if (query.searchTicketTypeId) {
        where.ticketTypeId = query.searchTicketTypeId;
      } else if (query.searchTagId) {
        addAnd({ ticketTags: { some: { tagId: query.searchTagId } } });
      } else if (query.searchTicketSectionId) {
        where.ticketSectionId = query.searchTicketSectionId;
      } else if (searchDueDate) {
        addAnd({ dueDate: { gte: searchDueDate } });
      } else if (query.searchTicketStatusId) {
        if (query.searchTicketStatusId.toLowerCase() === 'infavorite') {
          if (principal.tenantId) {
            const profile = await this.prisma.customerProfile.findFirst({
              where: { identityUserId: principal.id, tenantId: principal.tenantId },
              select: { id: true },
            });
            if (!profile) throw new ConflictException('Профиль клиента не найден.');
            where.ticketClientFavorites = { some: { clientId: profile.id } };
          } else {
            where.ticketSpecialistFavorites = { some: { specialistId: principal.id } };
          }
        } else {
          const employee = await this.prisma.employeeProfile.findFirst({
            where: { identityUserId: query.searchTicketStatusId },
            select: { id: true },
          });
          if (employee) where.responsibleId = employee.id;
          else if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(query.searchTicketStatusId))
            where.ticketStatusId = query.searchTicketStatusId;
          else throw new BadRequestException('Некорректный фильтр статуса заявки.');
        }
      }
    } else {
      if (query.searchSubject?.trim()) {
        const subject = query.searchSubject.trim();
        const matches: Prisma.TicketsWhereInput[] = [
          { subject: { contains: subject, mode: 'insensitive' } },
        ];
        if (/^\d+$/.test(subject)) matches.push({ id: BigInt(subject) });
        addAnd({ OR: matches });
      }
      if (searchCreationTime) addAnd({ creationTime: { gt: searchCreationTime } });
      if (query.searchTicketStatusId) {
        if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(query.searchTicketStatusId))
          throw new BadRequestException('Некорректный фильтр статуса заявки.');
        where.ticketStatusId = query.searchTicketStatusId;
      }
    }

    if (query.searchCustomerShortName?.trim()) {
      addAnd({
        tenantProfiles: {
          is: {
            shortName: {
              contains: query.searchCustomerShortName.trim(),
              mode: 'insensitive',
            },
          },
        },
      });
    }

    if (query.searchStr?.trim()) {
      const search = query.searchStr.trim();
      const matches: Prisma.TicketsWhereInput[] = [
        {
          tenantProfiles: {
            is: { shortName: { contains: search, mode: 'insensitive' } },
          },
        },
      ];
      if (!hostListFilter)
        matches.push({ subject: { contains: search, mode: 'insensitive' } });
      if (/^\d+$/.test(search)) matches.push({ id: BigInt(search) });
      addAnd({ OR: matches });
    }

    if (query.ticketStatusId) {
      const specialStatus = query.ticketStatusId.toLowerCase();
      if (specialStatus === 'infavorite') {
        if (principal.tenantId) {
          const profile = await this.prisma.customerProfile.findFirst({
            where: { identityUserId: principal.id, tenantId: principal.tenantId },
            select: { id: true },
          });
          if (!profile) throw new ConflictException('Профиль клиента не найден.');
          where.ticketClientFavorites = { some: { clientId: profile.id } };
        } else {
          where.ticketSpecialistFavorites = { some: { specialistId: principal.id } };
        }
      } else if (specialStatus === 'inprogressnew') {
        if (principal.tenantId) {
          where.tenantId = principal.tenantId;
        } else {
          const customerProfile = await this.prisma.customerProfile.findFirst({
            where: { identityUserId: principal.id },
            select: { id: true },
          });
          if (customerProfile) {
            addAnd({
              responsibleId: customerProfile.id,
              ticketStatuses: { is: { name: { not: 'Answered' } } },
            });
          }
        }
      } else if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(query.ticketStatusId)) {
        where.ticketStatusId = query.ticketStatusId;
        if (principal.tenantId) {
          const draftStatus = await this.prisma.ticketStatuses.findFirst({
            where: {
              id: query.ticketStatusId,
              name: { equals: 'Draft', mode: 'insensitive' },
            },
            select: { id: true },
          });
          if (draftStatus) where.creatorId = principal.id;
        }
      } else {
        throw new BadRequestException('Некорректный фильтр статуса заявки.');
      }
    }

    const search = query.search?.trim();
    if (search) {
      const or: Prisma.TicketsWhereInput[] = [
        { subject: { contains: search, mode: 'insensitive' } },
        {
          tenantProfiles: {
            is: { shortName: { contains: search, mode: 'insensitive' } },
          },
        },
      ];
      if (/^\d+$/.test(search)) or.push({ id: BigInt(search) });
      where.AND = [...(Array.isArray(where.AND) ? where.AND : []), { OR: or }];
    }

    const sorting = query.sorting ?? '';
    const [sortField, sortDirection] = sorting.trim().split(/\s+/);
    const direction = sortDirection === 'asc' ? 'asc' : 'desc';
    const orderBy: Prisma.TicketsOrderByWithRelationInput = !sortField
      ? { creationTime: 'desc' }
      : sortField === 'id' || sortField === 'code'
        ? { id: direction }
        : sortField === 'subject'
          ? { subject: direction }
          : sortField === 'dueDate'
            ? { dueDate: direction }
            : sortField === 'creationTime'
              ? { creationTime: direction }
              : sortField === 'responsibleFullName' || sortField === 'responsibleLastName'
                ? {
                    employeeProfiles: {
                      lastName:
                        sortField === 'responsibleLastName' && direction === 'desc'
                          ? 'asc'
                          : direction,
                    },
                  }
                : sortField === 'creatorFullName'
                  ? { user: { surname: direction } }
                  : sortField === 'ticketStatusDisplayName'
                    ? {
                        ticketStatuses: {
                          [principal.tenantId ? 'displayName' : 'name']: direction,
                        },
                      }
                    : sortField === 'ticketTypeName'
                      ? { ticketTypes: { name: direction } }
                      : sortField === 'ticketSectionName'
                        ? { ticketSections: { name: direction } }
                        : sortField === 'customerShortName'
                          ? { tenantProfiles: { shortName: direction } }
                          : { creationTime: 'desc' };
    const skip = query.skip || query.skipCount;
    const take = query.maxResultCount ?? query.take;
    if (hostListFilter && sortField === 'lastTagName') {
      const candidates = await this.prisma.tickets.findMany({
        where,
        select: { id: true },
      });
      const totalCount = candidates.length;
      const candidateIds = candidates.map((ticket) => ticket.id.toString());
      const ordered = candidateIds.length
        ? await this.database.query<{ Id: string }>(
            `SELECT ticket."Id"
             FROM public."Tickets" ticket
             LEFT JOIN LATERAL (
               SELECT link."TagId"
               FROM public."TicketTags" link
               WHERE link."TicketId"=ticket."Id"
               ORDER BY link."TagId" ASC
               LIMIT 1
             ) first_tag ON true
             WHERE ticket."Id"=ANY($1::bigint[])
             ORDER BY first_tag."TagId" ${direction.toUpperCase()},ticket."Id" ASC
             LIMIT $2 OFFSET $3`,
            [candidateIds, take, skip],
          )
        : { rows: [] as { Id: string }[] };
      const pageIds = ordered.rows.map((row) => BigInt(row.Id));
      const page = pageIds.length
        ? await this.prisma.tickets.findMany({
            where: { id: { in: pageIds } },
            include: ticketListInclude,
          })
        : [];
      const pageById = new Map(page.map((row) => [row.id.toString(), row]));
      return {
        totalCount,
        items: pageIds
          .map((id) => pageById.get(id.toString()))
          .filter((row): row is TicketListRow => row !== undefined)
          .map((row) => ticketListDto(row, true)),
      };
    }
    if (!hostListFilter && sortField === 'servicePackageName') {
      const candidates = await this.prisma.tickets.findMany({
        where,
        select: { id: true },
      });
      const totalCount = candidates.length;
      const candidateIds = candidates.map((ticket) => ticket.id.toString());
      const packageDirection =
        direction === 'asc'
          ? Prisma.raw('ASC NULLS FIRST')
          : Prisma.raw('DESC NULLS LAST');
      const ordered = candidateIds.length
        ? await this.prisma.$queryRaw<Array<{ id: bigint }>>(Prisma.sql`
            SELECT selected."Id" AS id
            FROM unnest(${candidateIds}::bigint[]) AS selected("Id")
            LEFT JOIN public."Tickets" ticket ON ticket."Id"=selected."Id"
            LEFT JOIN LATERAL (
              SELECT service_package."Name"
              FROM public."ContractServicePackages" link
              JOIN public."ServicePackages" service_package
                ON service_package."Id"=link."ServicePackageId"
              WHERE link."ContractId"=ticket."ContractId"
              ORDER BY link."ServicePackageId" ASC
              LIMIT 1
            ) first_package ON true
            ORDER BY first_package."Name" ${packageDirection},selected."Id" ASC
            LIMIT ${take} OFFSET ${skip}
          `)
        : [];
      const pageIds = ordered.map((row) => row.id);
      const page = pageIds.length
        ? await this.prisma.tickets.findMany({
            where: { id: { in: pageIds } },
            include: ticketListInclude,
          })
        : [];
      const pageById = new Map(page.map((row) => [row.id.toString(), row]));
      return {
        totalCount,
        items: pageIds
          .map((id) => pageById.get(id.toString()))
          .filter((row): row is TicketListRow => row !== undefined)
          .map((row) => ticketListDto(row, false)),
      };
    }
    const [totalCount, rows] = await this.prisma.$transaction([
      this.prisma.tickets.count({ where }),
      this.prisma.tickets.findMany({
        where,
        include: ticketListInclude,
        orderBy,
        skip,
        take,
      }),
    ]);
    return {
      totalCount,
      items: rows.map((row) => ticketListDto(row, hostListFilter)),
    };
  }

  async specialistByTicketId(id: string, includeLogin = false) {
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');
    const result = await this.database.query<Record<string, unknown>>(
      `SELECT e."Id",e."CreationTime",e."CreatorId",e."LastModificationTime",e."LastModifierId",e."FirstName",e."LastName",e."MiddleName",e."JobPost",e."Phone",e."Email",e."Birthday",e."UserAvatarFileId",e."IdentityUserId",u."UserName" AS "Login" FROM "Tickets" t LEFT JOIN "EmployeeProfiles" e ON e."Id"=t."ResponsibleId" LEFT JOIN "AbpUsers" u ON u."Id"=e."IdentityUserId" WHERE t."Id"=$1 AND NOT t."IsDeleted"`,
      [id],
    );
    const specialist = result.rows[0];
    if (!specialist?.Id) return null;
    if (!includeLogin) specialist.Login = null;
    return specialist;
  }

  async details(
    id: string,
    principal: Principal,
    options: { legacyAttachmentScope?: boolean } = {},
  ): Promise<Record<string, unknown>> {
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');
    if (options.legacyAttachmentScope) {
      if (!principal.permissions.includes('TicketAttachments.Get')) {
        throw new ForbiddenException('Недостаточно прав.');
      }
      const ticket = await this.prisma.tickets.findFirst({
        where: {
          id: BigInt(id),
          tenantId: principal.tenantId,
          isDeleted: false,
        },
        select: { id: true },
      });
      if (!ticket) throw new NotFoundException('Заявка не найдена.');
    }
    if (!principal.tenantId && !principal.permissions.includes('Ticket.Get')) {
      if (
        !options.legacyAttachmentScope ||
        !principal.permissions.includes('TicketAttachments.Get')
      ) {
        throw new ForbiddenException('Недостаточно прав.');
      }
    }
    return this.database.transaction(async (db) => {
      const ticketResult = await db.query<Record<string, unknown>>(
        `SELECT t.* FROM "Tickets" t WHERE t."Id"=$1 AND NOT t."IsDeleted"`,
        [id],
      );
      const ticket = ticketResult.rows[0];
      if (!ticket) throw new NotFoundException('Заявка не найдена.');

      // The legacy staff details page separately calls GetSpecialistByTicketIdAsync,
      // which is guarded by SpecialistManagement.Get. Keep that gate on the unified
      // details endpoint because it includes the responsible employee profile.
      // Check after ticket visibility so deleted IDs still return the legacy 404.
      if (
        !options.legacyAttachmentScope &&
        !principal.tenantId &&
        !principal.permissions.includes('SpecialistManagement.Get')
      ) {
        throw new ForbiddenException('Недостаточно прав.');
      }

      if (principal.tenantId) {
        if (ticket.TenantId !== principal.tenantId)
          throw new NotFoundException('Заявка не найдена.');
        if (!options.legacyAttachmentScope) {
          const status = await db.query<{ IsPublic: boolean; Name: string }>(
            `SELECT "IsPublic","Name" FROM "TicketStatuses" WHERE "Id"=$1`,
            [ticket.TicketStatusId],
          );
          if (
            !(status.rows[0]?.IsPublic && status.rows[0]?.Name !== 'Draft') &&
            ticket.CreatorId !== principal.id
          ) {
            throw new NotFoundException('Заявка не найдена.');
          }
        }
      }

      const historyFilter = principal.tenantId
        ? 'AND NOT h."IsInternal" AND h."Type"<>5'
        : '';
      const readRows = async (sql: string, values: unknown[] = []) =>
        (await db.query<Record<string, unknown>>(sql, values)).rows;
      const history = await readRows(
        `SELECT h.*,u."Name" AS "CreatorName",u."Surname" AS "CreatorSurname" FROM "TicketHistory" h LEFT JOIN "AbpUsers" u ON u."Id"=h."CreatorId" WHERE h."TicketId"=$1 AND NOT h."IsDeleted" ${historyFilter} ORDER BY h."CreationTime",h."Id"`,
        [id],
      );
      const attachments = await readRows(
        `SELECT f.* FROM "UploadedFiles" f JOIN "TicketAttachments" a ON a."UploadedFileId"=f."Id" WHERE a."TicketId"=$1`,
        [id],
      );
      const historyAttachments = await readRows(
        `SELECT a."TicketHistoryId",f.* FROM "TicketHistoryAttachments" a JOIN "UploadedFiles" f ON f."Id"=a."UploadedFileId" JOIN "TicketHistory" h ON h."Id"=a."TicketHistoryId" WHERE h."TicketId"=$1 AND NOT h."IsDeleted" ${historyFilter}`,
        [id],
      );
      const statusRecord =
        (
          await readRows(`SELECT * FROM "TicketStatuses" WHERE "Id"=$1`, [
            ticket.TicketStatusId,
          ])
        )[0] ?? null;
      const typeRecord =
        (
          await readRows(`SELECT * FROM "TicketTypes" WHERE "Id"=$1`, [
            ticket.TicketTypeId,
          ])
        )[0] ?? null;
      const sectionRecord = ticket.TicketSectionId
        ? ((
            await readRows(`SELECT * FROM "TicketSections" WHERE "Id"=$1`, [
              ticket.TicketSectionId,
            ])
          )[0] ?? null)
        : null;
      const creatorRecord =
        (
          await readRows(
            `SELECT u."Id",u."Email",u."PhoneNumber",u."UserName",u."Name" AS "IdentityFirstName",u."Surname" AS "IdentityLastName",e."Id" AS "EmployeeProfileId",e."FirstName" AS "EmployeeFirstName",e."LastName" AS "EmployeeLastName",e."MiddleName" AS "EmployeeMiddleName",e."JobPost" AS "EmployeeJobPost",c."JobPost" AS "CustomerJobPost",c."MiddleName" AS "CustomerMiddleName" FROM "AbpUsers" u LEFT JOIN "CustomerUserProfiles" c ON c."IdentityUserId"=u."Id" LEFT JOIN "EmployeeProfiles" e ON e."IdentityUserId"=u."Id" WHERE u."Id"=$1`,
            [ticket.CreatorId],
          )
        )[0] ?? null;
      const staffCreatorProfileById =
        !principal.tenantId && !creatorRecord?.EmployeeProfileId && ticket.CreatorId
          ? ((
              await readRows(
                `SELECT "FirstName","LastName","MiddleName","JobPost" FROM "CustomerUserProfiles" WHERE "Id"=$1`,
                [ticket.CreatorId],
              )
            )[0] ?? null)
          : null;
      const customerRecord = ticket.TenantId
        ? ((
            await readRows(
              `SELECT "Id","ShortName","LongName","ExtraProperties" FROM "TenantProfiles" WHERE "Id"=$1 AND NOT "IsDeleted"`,
              [ticket.TenantId],
            )
          )[0] ?? null)
        : null;
      const specialistRecord = ticket.ResponsibleId
        ? ((
            await readRows(
              `SELECT e."Id",e."FirstName",e."LastName",e."MiddleName",e."JobPost",e."Phone",u."Email" AS "IdentityEmail",u."UserName",e."UserAvatarFileId",f."FileName" AS "AvatarFileName" FROM "EmployeeProfiles" e LEFT JOIN "AbpUsers" u ON u."Id"=e."IdentityUserId" LEFT JOIN "UploadedFiles" f ON f."Id"=e."UserAvatarFileId" WHERE e."Id"=$1`,
              [ticket.ResponsibleId],
            )
          )[0] ?? null)
        : null;
      const limits = ticket.ContractId
        ? await readRows(
            `SELECT c."Id",c."Name",coalesce(m."Sum",0) AS used,coalesce(m."MaxCount",s."Max",0) AS max FROM "ConstraintTypes" c LEFT JOIN LATERAL (SELECT x."Max" FROM "ContractSettings" x WHERE x."ConstraintTypeId"=c."Id" AND x."ContractId"=$1 ORDER BY x."CreationTime" DESC,x."Id" DESC LIMIT 1) s ON true LEFT JOIN "ContractConstraintsByMonths" m ON m."ConstraintTypeId"=c."Id" AND m."ContractId"=$1 AND m."Year"=extract(year FROM now()) AND m."Month"=extract(month FROM now())`,
            [ticket.ContractId],
          )
        : [];
      const packages = ticket.ContractId
        ? await readRows(
            `SELECT p."Id",p."Name",p."Style" FROM "ContractServicePackages" l JOIN "ServicePackages" p ON p."Id"=l."ServicePackageId" WHERE l."ContractId"=$1 ORDER BY p."Name"`,
            [ticket.ContractId],
          )
        : [];
      const tags = await readRows(
        `SELECT t."Id",t."Name" FROM "TicketTags" l JOIN "Tags" t ON t."Id"=l."TagId" WHERE l."TicketId"=$1 ORDER BY t."Name"`,
        [id],
      );
      const ownerId = principal.tenantId
        ? (
            await db.query<{ Id: string }>(
              `SELECT "Id" FROM "CustomerUserProfiles" WHERE "IdentityUserId"=$1 AND "TenantId"=$2`,
              [principal.id, principal.tenantId],
            )
          ).rows[0]?.Id
        : principal.id;
      let favorite = false;
      if (ownerId) {
        const table = principal.tenantId
          ? 'TicketClientFavorites'
          : 'TicketSpecialistFavorites';
        const column = principal.tenantId ? 'ClientId' : 'SpecialistId';
        const favoriteResult = await db.query(
          principal.tenantId
            ? `SELECT 1 FROM "${table}" WHERE "TicketId"=$1 AND "${column}"=$2`
            : `SELECT 1 FROM "${table}" WHERE "TicketId"=$1`,
          principal.tenantId ? [id, ownerId] : [id],
        );
        favorite = (favoriteResult.rowCount ?? 0) > 0;
      }
      const creatorFirstName = principal.tenantId
        ? creatorRecord?.IdentityFirstName
        : creatorRecord?.EmployeeProfileId
          ? creatorRecord.EmployeeFirstName
          : staffCreatorProfileById?.FirstName;
      const creatorLastName = principal.tenantId
        ? creatorRecord?.IdentityLastName
        : creatorRecord?.EmployeeProfileId
          ? creatorRecord.EmployeeLastName
          : staffCreatorProfileById?.LastName;
      const creatorMiddleName = principal.tenantId
        ? creatorRecord?.CustomerMiddleName
        : creatorRecord?.EmployeeProfileId
          ? creatorRecord.EmployeeMiddleName
          : staffCreatorProfileById?.MiddleName;
      const creatorJobPost = principal.tenantId
        ? creatorRecord?.CustomerJobPost
        : creatorRecord?.EmployeeProfileId
          ? creatorRecord.EmployeeJobPost
          : staffCreatorProfileById?.JobPost;
      return {
        ...ticket,
        Code: `KB-${ticket.Id}`,
        CreatorEmail: creatorRecord?.Email ?? null,
        CreatorFirstName: creatorFirstName ?? null,
        CreatorLastName: creatorLastName ?? null,
        CreatorMiddleName: creatorMiddleName ?? null,
        CreatorPhoneNumber: creatorRecord?.PhoneNumber ?? null,
        CreatorUserName: creatorRecord?.UserName ?? null,
        CreatorJobPost: creatorJobPost ?? null,
        ResponsibleJobPost: specialistRecord?.JobPost ?? null,
        ResponsibleEmail: specialistRecord?.IdentityEmail ?? null,
        ResponsibleFirstName: specialistRecord?.FirstName ?? null,
        ResponsibleLastName: specialistRecord?.LastName ?? null,
        ResponsibleMiddleName: specialistRecord?.MiddleName ?? null,
        ResponsiblePhoneNumber: specialistRecord?.Phone ?? null,
        ResponsibleUserName: specialistRecord?.UserName ?? null,
        ResponsibleFileNameAvatar: specialistRecord?.AvatarFileName ?? null,
        ResponsibleAvatarId: specialistRecord?.UserAvatarFileId ?? null,
        ClientCompanyShortName: customerRecord?.ShortName ?? null,
        AttachmentsCount: ticket.AttachmentsCount,
        Rating: ticket.Rating,
        TicketStatusDisplayName: statusRecord?.DisplayName ?? null,
        TicketStatusName: statusRecord?.Name ?? null,
        TicketStatusStyle: statusRecord?.Style ?? null,
        TicketTypeName: typeRecord?.Name ?? null,
        TicketSection: sectionRecord?.Name ?? null,
        TicketTypeId: ticket.TicketTypeId,
        TicketSectionId: ticket.TicketSectionId,
        ReadBySpecialistDate: ticket.ReadBySpecialistDate,
        ReadByClientDate: ticket.ReadByClientDate,
        DueDate: ticket.DueDate,
        ServicePackages: ticket.ServicePackages,
        Tags: tags,
        TenantId: ticket.TenantId,
        ResponsibleId: ticket.ResponsibleId,
        TicketStatusId: ticket.TicketStatusId,
        history,
        attachments,
        historyAttachments,
        status: statusRecord,
        type: typeRecord,
        section: sectionRecord,
        creator: creatorRecord,
        customer: customerRecord
          ? {
              Id: customerRecord.Id,
              ShortName: customerRecord.ShortName,
              LongName: customerRecord.LongName,
              bitrixUrl: principal.tenantId
                ? null
                : safeCustomerBitrixUrl(customerRecord.ExtraProperties),
            }
          : null,
        specialist: specialistRecord,
        limits,
        packages,
        tags,
        favorite,
      };
    });
  }

  async reply(
    id: string,
    input: import('./tickets.dto').ReplyTicketDto,
    principal: Principal,
    files: TicketUpload[] = [],
  ) {
    if (!/^\d+$/.test(id)) throw new BadRequestException('Некорректный номер заявки.');
    const isTenant = principal.tenantId !== null;
    if (!isTenant && !principal.permissions.includes('TicketHistory.Create')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    if (files.length && !principal.permissions.includes('TicketAttachments.Create')) {
      throw new ForbiddenException('Недостаточно прав для загрузки вложений.');
    }
    if (
      isTenant &&
      (input.internal ||
        input.templateId ||
        input.constraintTypeId ||
        input.spent ||
        input.statusId)
    ) {
      throw new ForbiddenException('Недоступные поля ответа.');
    }
    if (!input.description.trim() && !input.templateId) {
      throw new BadRequestException('Введите сообщение.');
    }

    if (files.length > 30 || files.some((file) => file.size > 50 * 1024 * 1024)) {
      throw new BadRequestException('Превышен допустимый размер вложений.');
    }
    if (files.reduce((size, file) => size + file.size, 0) > 50 * 1024 * 1024) {
      throw new BadRequestException('Размер вложений превышает 50 МБ.');
    }

    const storedFileIds: string[] = [];
    let ticketTenantId: string | null = null;
    try {
      return await this.database.transaction(async (db) => {
        const ticketResult = await db.query<Record<string, unknown>>(
          `SELECT * FROM "Tickets" WHERE "Id"=$1 AND NOT "IsDeleted" ${principal.tenantId ? 'AND "TenantId"=$2' : ''} FOR UPDATE`,
          principal.tenantId ? [id, principal.tenantId] : [id],
        );
        let ticket = ticketResult.rows[0];
        if (!ticket) throw new NotFoundException('Заявка не найдена.');
        ticketTenantId = ticket.TenantId ? String(ticket.TenantId) : null;
        let currentTicketStatusId = String(ticket.TicketStatusId);
        if (principal.tenantId) {
          const statusResult = await db.query<{ IsPublic: boolean; Name: string }>(
            `SELECT "IsPublic","Name" FROM "TicketStatuses" WHERE "Id"=$1`,
            [ticket.TicketStatusId],
          );
          if (
            !(statusResult.rows[0]?.IsPublic && statusResult.rows[0].Name !== 'Draft') &&
            ticket.CreatorId !== principal.id
          ) {
            throw new NotFoundException('Заявка не найдена.');
          }
        }

        let description = input.description;
        if (input.templateId) {
          const template = await db.query<{ Description: string | null }>(
            `SELECT "Description" FROM "AnswerTemplates" WHERE "Id"=$1`,
            [input.templateId],
          );
          // The old CreateAdminTicketHistoryAsync interpolates both values
          // unconditionally; a missing template therefore contributes an
          // empty string plus the separating space.
          description = `${template.rows[0]?.Description ?? ''} ${input.description}`;
        } else {
          description = ` ${input.description}`;
        }
        if (!description.trim()) throw new BadRequestException('Введите сообщение.');

        if (input.statusId) {
          const status = await db.query(`SELECT 1 FROM "TicketStatuses" WHERE "Id"=$1`, [
            input.statusId,
          ]);
          if (!status.rowCount) throw new BadRequestException('Неизвестный статус.');
        }

        const writeStatusChange = async (
          statusId: string,
          messageStatusDisplayName?: string,
        ) => {
          if (currentTicketStatusId === statusId) {
            // CreateAdminTicketHistoryAsync still calls UpdateAsync after the
            // domain method's same-status early return.
            await db.query(
              `UPDATE "Tickets" SET "LastModificationTime"=now(),"LastModifierId"=$2 WHERE "Id"=$1`,
              [id, principal.id],
            );
            return;
          }
          const next = await db.query<{
            Id: string;
            DisplayName: string | null;
            Name: string;
          }>(`SELECT "Id","DisplayName","Name" FROM "TicketStatuses" WHERE "Id"=$1`, [
            statusId,
          ]);
          if (!next.rows[0]) throw new BadRequestException('Неизвестный статус.');
          await db.query(
            `UPDATE "Tickets" SET "TicketStatusId"=$2,"LastModificationTime"=now(),"LastModifierId"=$3 WHERE "Id"=$1`,
            [id, statusId, principal.id],
          );
          await db.query(
            `INSERT INTO "TicketHistory" ("Id","Description","TicketId","CreationTime","CreatorId","TicketStatusId","Type") VALUES ($1,$2,$3,now(),NULL,$4,6)`,
            [
              randomUUID(),
              `Статус заявки изменён на "${messageStatusDisplayName ?? next.rows[0].DisplayName ?? next.rows[0].Name}"`,
              id,
              statusId,
            ],
          );
          currentTicketStatusId = statusId;
        };

        if (isTenant) {
          const currentStatus = await db.query<{
            Name: string;
            DisplayName: string | null;
          }>(`SELECT "Name","DisplayName" FROM "TicketStatuses" WHERE "Id"=$1`, [
            currentTicketStatusId,
          ]);
          if (currentStatus.rows[0]?.Name === 'Answered') {
            const renewed = await db.query<{ Id: string }>(
              `SELECT "Id" FROM "TicketStatuses" WHERE lower("Name")=lower('Renewed') LIMIT 1`,
            );
            if (!renewed.rows[0])
              throw new ConflictException('Статус повторного открытия не настроен.');
            await writeStatusChange(
              renewed.rows[0].Id,
              currentStatus.rows[0].DisplayName ?? '',
            );
          }
        }

        const nextStatusId = input.statusId ?? currentTicketStatusId;
        const historyId = randomUUID();
        const internal = !isTenant && Boolean(input.internal);
        const type = internal ? 5 : isTenant ? 0 : 1;
        await db.query(
          `INSERT INTO "TicketHistory" ("Id","Description","TicketId","CreationTime","CreatorId","TicketStatusId","Type","IsInternal") VALUES ($1,$2,$3,now(),$4,$5,$6,$7)`,
          [historyId, description, id, principal.id, nextStatusId, type, internal],
        );

        for (const file of files) {
          if (!file.originalname || file.originalname.length > 1024) {
            throw new BadRequestException('Недопустимое имя файла.');
          }
          const fileId = randomUUID();
          storedFileIds.push(fileId);
          const contentType = (file.mimetype || 'application/octet-stream').slice(
            0,
            1024,
          );
          await putObject(
            'attachments',
            ticketTenantId,
            fileId,
            file.buffer,
            contentType,
          );
          await db.query(
            `INSERT INTO "UploadedFiles" ("Id","Title","FileName","OriginalFileName","ContentType","SizeInBytes","CreationTime","CreatorId","StorageProvider") VALUES ($1,$2,$3,$3,$4,$5,now(),$6,'S3')`,
            [
              fileId,
              file.originalname,
              file.originalname,
              contentType,
              file.size,
              principal.id,
            ],
          );
          await db.query(
            `INSERT INTO "TicketHistoryAttachments" ("TicketHistoryId","UploadedFileId") VALUES ($1,$2)`,
            [historyId, fileId],
          );
        }

        if (input.constraintTypeId) {
          if (!ticket.ContractId)
            throw new ConflictException('Нет действующего договора.');
          const constraint = await db.query(
            `SELECT 1 FROM "ConstraintTypes" WHERE "Id"=$1`,
            [input.constraintTypeId],
          );
          if (!constraint.rowCount)
            throw new BadRequestException('Неизвестный тип ограничения.');
          await db.query(
            `INSERT INTO "TicketHoursSpentHistories" ("Id","Spent","ConstraintTypeId","TicketHistoryId","CreationTime","CreatorId") VALUES ($1,$2,$3,$4,now(),$5)`,
            [
              randomUUID(),
              input.spent ?? 0,
              input.constraintTypeId,
              historyId,
              principal.id,
            ],
          );
          // CreateAdminTicketHistoryAsync runs this after inserting the spent
          // row. The legacy lookup is global (not contract/type scoped) and
          // compares only the month number, so preserve those rollover rules.
          const lastContractSetting = await db.query<{
            Max: number;
            Month: number;
            CurrentMonth: number;
          }>(
            `SELECT "Max",extract(month FROM "CreationTime")::int AS "Month",extract(month FROM now())::int AS "CurrentMonth" FROM "ContractSettings" ORDER BY "CreationTime" DESC LIMIT 1`,
          );
          const lastSetting = lastContractSetting.rows[0];
          if (!lastSetting || lastSetting.Month !== lastSetting.CurrentMonth) {
            await db.query(
              `INSERT INTO "ContractSettings" ("Id","Max","ConstraintTypeId","ContractId","CreationTime","CreatorId") VALUES ($1,$2,$3,$4,now(),$5)`,
              [
                randomUUID(),
                lastSetting?.Max ?? (input.spent ?? 0) + 10,
                input.constraintTypeId,
                ticket.ContractId,
                principal.id,
              ],
            );
          }
        } else if ((input.spent ?? 0) > 0) {
          throw new BadRequestException('Для списания выберите ограничение.');
        }

        if (input.statusId) await writeStatusChange(input.statusId);
        if (ticket.CreatorId && ticket.CreatorId !== principal.id) {
          const category = await db.query<{ Id: string }>(
            `SELECT "Id" FROM "NotificationCategories" WHERE lower("Name") LIKE '%заявк%' ORDER BY "Id" LIMIT 1`,
          );
          const recipient = await db.query<{ TenantId: string | null }>(
            `SELECT "TenantId" FROM "AbpUsers" WHERE "Id"=$1 AND NOT "IsDeleted"`,
            [ticket.CreatorId],
          );
          if (recipient.rows[0]) {
            await db.query(
              `INSERT INTO "UserNotifications" ("Id","Title","Url","IdentityUserId","NotificationCategoryId","CreationTime","CreatorId") VALUES ($1,$2,$3,$4,$5,now(),$6)`,
              [
                randomUUID(),
                `Ответ по заявке ${id}`,
                recipient.rows[0].TenantId ? `/client/ticket?id=${id}` : `/tickets/${id}`,
                ticket.CreatorId,
                category.rows[0]?.Id ?? null,
                principal.id,
              ],
            );
          }
        }
        const inserted = await db.query<Record<string, unknown>>(
          `SELECT h.*,u."Name" AS "CreatorName",u."Surname" AS "CreatorSurname" FROM "TicketHistory" h LEFT JOIN "AbpUsers" u ON u."Id"=h."CreatorId" WHERE h."Id"=$1`,
          [historyId],
        );
        return inserted.rows[0];
      });
    } catch (error) {
      for (const fileId of storedFileIds) {
        try {
          const metadata = await this.database.query(
            `SELECT 1 FROM "UploadedFiles" WHERE "Id"=$1`,
            [fileId],
          );
          if (!metadata.rowCount) {
            await deleteObject('attachments', ticketTenantId, fileId);
          }
        } catch {
          console.error('Failed to remove unattached ticket file from S3:', fileId);
        }
      }
      throw error;
    }
  }

  private async incrementContractMonthlyCounters(
    db: SqlClient,
    contractId: string,
    ticketTypeId: string,
    ticketSectionId: string | null | undefined,
  ) {
    const now = new Date();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth() + 1;
    await db.query(
      `INSERT INTO "ContractTicketsByTicketTypeByMonths" ("ContractId","TicketTypeId","Year","Month","Count") VALUES ($1,$2,$3,$4,1) ON CONFLICT ("ContractId","TicketTypeId","Year","Month") DO UPDATE SET "Count"="ContractTicketsByTicketTypeByMonths"."Count"+1`,
      [contractId, ticketTypeId, year, month],
    );
    if (ticketSectionId) {
      await db.query(
        `INSERT INTO "ContractTicketsByTicketSectionByMonths" ("ContractId","TicketSectionId","Year","Month","Count") VALUES ($1,$2,$3,$4,1) ON CONFLICT ("ContractId","TicketSectionId","Year","Month") DO UPDATE SET "Count"="ContractTicketsByTicketSectionByMonths"."Count"+1`,
        [contractId, ticketSectionId, year, month],
      );
    }
  }

  async statuses() {
    const items = await this.prisma.ticketStatuses.findMany({ orderBy: { name: 'asc' } });
    return {
      totalCount: items.length,
      items: items.map((item) => ({
        Id: item.id,
        Name: item.name,
        DisplayName: item.displayName,
        DisplayNameMany: item.displayNameMany,
        Style: item.style,
        Icon: item.icon,
        IsPublic: item.isPublic,
      })),
    };
  }

  async listLegacyStatuses() {
    const items = await this.prisma.ticketStatuses.findMany();
    return items.map((item) => ({
      Id: item.id,
      Name: item.name,
      DisplayName: item.displayName,
      DisplayNameMany: item.displayNameMany,
      Style: item.style,
      Icon: item.icon,
      IsPublic: item.isPublic,
    }));
  }

  async getLegacyStatus(id: string) {
    const item = await this.prisma.ticketStatuses.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Статус заявки не найден.');
    return {
      Id: item.id,
      Name: item.name,
      DisplayName: item.displayName,
      DisplayNameMany: item.displayNameMany,
      Style: item.style,
      Icon: item.icon,
      IsPublic: item.isPublic,
    };
  }

  async statusCountsByCreator(creatorId: string | null, principal: Principal) {
    const statuses = await this.prisma.ticketStatuses.findMany();
    const tenantScope = principal.tenantId ?? null;
    return Promise.all(
      statuses.map(async (status) => {
        const count = await this.prisma.tickets.count({
          where: {
            isDeleted: false,
            tenantId: tenantScope,
            ticketStatusId: status.id,
            ...(status.isPublic ? {} : { creatorId }),
          },
        });
        return {
          Id: status.id,
          Name: status.name,
          DisplayName: status.displayName,
          DisplayNameMany: status.displayNameMany,
          Icon: status.icon,
          Style: status.style,
          IsPublic: status.isPublic,
          Count: count,
        };
      }),
    );
  }

  async myTicketStatus(responsibleId: string | null, principal: Principal) {
    const result = {
      Id: '00000000-0000-0000-0000-000000000000',
      Count: 0,
      Name: 'InProgressNew',
      Icon: 'fa fa-bookmark',
      Style: 'color: #FFF; background-color: #7D8AA7',
      IsPublic: true,
    };
    if (!responsibleId || responsibleId === '00000000-0000-0000-0000-000000000000') {
      return result;
    }

    if (principal.tenantId) {
      result.Count = await this.prisma.tickets.count({
        where: { isDeleted: false, tenantId: principal.tenantId },
      });
      return result;
    }

    const answered = await this.prisma.ticketStatuses.findFirst({
      where: { name: { equals: 'Answered', mode: 'insensitive' } },
      select: { id: true },
    });
    result.Count = await this.prisma.tickets.count({
      where: {
        isDeleted: false,
        tenantId: null,
        responsibleId,
        ...(answered ? { ticketStatusId: { not: answered.id } } : {}),
      },
    });
    return result;
  }

  async favoriteTicketStatus(principal: Principal) {
    let count = 0;
    if (!principal.tenantId) {
      count = await this.prisma.ticketSpecialistFavorites.count({
        where: { specialistId: principal.id },
      });
    } else {
      const profile = await this.prisma.customerProfile.findFirst({
        where: {
          identityUserId: principal.id,
          tenantId: principal.tenantId,
        },
        select: { id: true },
      });
      if (profile) {
        count = await this.prisma.ticketClientFavorites.count({
          where: { clientId: profile.id },
        });
      }
    }
    return {
      Id: '00000000-0000-0000-0000-000000000000',
      Count: count,
      Name: 'InFavorite',
      Icon: 'fas fa-star',
      Style: 'color: #FFF; background-color: #008AA7',
      IsPublic: true,
    };
  }

  countByStatus(statusId: string | null, principal: Principal) {
    return this.prisma.tickets.count({
      where: {
        isDeleted: false,
        tenantId: principal.tenantId ?? null,
        ...(statusId ? { ticketStatusId: statusId } : {}),
      },
    });
  }

  async types() {
    const items = await this.prisma.ticketTypes.findMany({ orderBy: { name: 'asc' } });
    return {
      totalCount: items.length,
      items: items.map((item) => ({ Id: item.id, Name: item.name })),
    };
  }

  async sections() {
    const items = await this.prisma.ticketSections.findMany();
    return items.map((item) => ({ Id: item.id, Name: item.name }));
  }

  async managementSections(query: TicketSectionListQueryDto) {
    const orderBy = this.sectionCatalogOrder(query.sorting);
    const [totalCount, items] = await this.prisma.$transaction([
      this.prisma.ticketSections.count(),
      this.prisma.ticketSections.findMany({
        orderBy,
        skip: query.skipCount,
        take: query.maxResultCount,
      }),
    ]);
    return {
      totalCount,
      items: items.map((item) => ({ Id: item.id, Name: item.name })),
    };
  }

  private sectionCatalogOrder(sorting: string | undefined) {
    const value = sorting?.trim() || 'Id asc';
    const entries = value.split(',').map((entry) => entry.trim());
    if (!entries.length || entries.some((entry) => !entry)) {
      throw new BadRequestException('Некорректная сортировка разделов.');
    }
    return entries.map((entry) => {
      const [rawField, rawDirection, ...extra] = entry.split(/\s+/);
      const field = rawField?.toLowerCase();
      const direction = rawDirection?.toLowerCase() || 'asc';
      if (
        extra.length ||
        !['id', 'name'].includes(field ?? '') ||
        !['asc', 'desc'].includes(direction)
      ) {
        throw new BadRequestException('Некорректная сортировка разделов.');
      }
      return { [field!]: direction };
    });
  }

  async getSection(id: string) {
    const item = await this.prisma.ticketSections.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Раздел заявок не найден.');
    return { Id: item.id, Name: item.name };
  }

  async createSection(input: TicketSectionDto) {
    const item = await this.prisma.ticketSections.create({
      data: { id: randomUUID(), name: input.name ?? null },
    });
    return { Id: item.id, Name: item.name };
  }

  async updateSection(id: string, input: TicketSectionDto) {
    if (
      !(await this.prisma.ticketSections.findUnique({
        where: { id },
        select: { id: true },
      }))
    ) {
      throw new NotFoundException('Раздел заявок не найден.');
    }
    const item = await this.prisma.ticketSections.update({
      where: { id },
      data: { name: input.name ?? null },
    });
    return { Id: item.id, Name: item.name };
  }

  async deleteSection(id: string) {
    if (
      !(await this.prisma.ticketSections.findUnique({
        where: { id },
        select: { id: true },
      }))
    ) {
      throw new NotFoundException('Раздел заявок не найден.');
    }
    try {
      await this.prisma.ticketSections.delete({ where: { id } });
    } catch {
      throw new ConflictException(
        'Раздел используется в заявках и не может быть удалён.',
      );
    }
    return { success: true };
  }
}

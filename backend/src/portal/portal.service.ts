import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { Principal } from '../auth/auth.types';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { deleteObject, getObject, putObject } from '../storage/s3';

type Row = Record<string, unknown>;

export interface PortalAvatarUpload {
  originalname: string;
  size: number;
  buffer: Buffer;
}
const value = (input: unknown) => String(input ?? '');
const date = (input: unknown) => {
  if (!input) return '';
  const parsed = new Date(input as string | Date);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
};
const fullName = (row: Row) =>
  [row.LastName, row.FirstName, row.MiddleName].filter(Boolean).join(' ');

const servicePackagePriority = [
  'Базовый',
  'Стандарт',
  'Проф',
  'Премиум',
  'Сайт',
  'IT',
  'Претензии',
  'Бухучет',
  'Иные услуги',
  'РГУ',
  '1С: ИТС',
].map((name) => name.toLocaleLowerCase('ru'));

export function orderPortalServicePackages<T extends { name: string; active: boolean }>(
  items: T[],
) {
  return [...items].sort((left, right) => {
    if (left.active !== right.active) return left.active ? -1 : 1;
    const leftPriority = servicePackagePriority.indexOf(
      left.name.toLocaleLowerCase('ru'),
    );
    const rightPriority = servicePackagePriority.indexOf(
      right.name.toLocaleLowerCase('ru'),
    );
    const leftRank = leftPriority < 0 ? Number.MAX_SAFE_INTEGER : leftPriority;
    const rightRank = rightPriority < 0 ? Number.MAX_SAFE_INTEGER : rightPriority;
    return leftRank - rightRank || left.name.localeCompare(right.name, 'ru');
  });
}

export function legacyContractTimeline(
  startValue: unknown,
  endValue: unknown,
  now = Date.now(),
) {
  const starts = new Date(startValue as string | Date).getTime();
  const ends = new Date(endValue as string | Date).getTime();
  const percent = (100 * (now - starts)) / (ends - starts);
  return {
    active: starts < now && ends >= now,
    progress: Number.isFinite(percent)
      ? Math.max(0, Math.min(100, Math.trunc(percent)))
      : 0,
  };
}

@Injectable()
export class PortalService {
  constructor(private readonly prisma: PrismaService) {}

  async snapshot(principal: Principal) {
    if (!principal.tenantId)
      throw new ForbiddenException('Кабинет доступен пользователю организации.');
    const profileRows = await this.prisma.$queryRawUnsafe<Row[]>(
      `SELECT p.*,u."PhoneNumber" FROM "CustomerUserProfiles" p JOIN "AbpUsers" u ON u."Id"=p."IdentityUserId" WHERE p."IdentityUserId"=$1 AND p."TenantId"=$2`,
      principal.id,
      principal.tenantId,
    );
    const profile = profileRows[0];
    if (!profile) throw new NotFoundException('Профиль не найден.');
    const organizations = await this.prisma.$queryRawUnsafe<Row[]>(
      `SELECT * FROM "TenantProfiles" WHERE "Id"=$1 AND NOT "IsDeleted"`,
      principal.tenantId,
    );
    const organization = organizations[0];
    if (!organization) throw new NotFoundException('Организация не найдена.');

    const [
      tickets,
      ticketNavigationStatusRows,
      myTicketCountRows,
      favoriteCountRows,
      contracts,
      packages,
      servicePackageCatalog,
      limits,
      colleagues,
      events,
      ticketTypes,
      ticketSections,
      ticketContracts,
      ticketEditContracts,
    ] = await Promise.all([
      this.prisma.$queryRawUnsafe<Row[]>(
        `SELECT t.*,st."Name" AS status,se."Name" AS section,e."Id" AS "SpecialistId",e."FirstName",e."LastName",e."MiddleName",e."JobPost" AS "SpecialistJob",e."Phone" AS "SpecialistPhone",tt."Name" AS "TypeName",concat_ws(' ',author."Surname",author."Name") AS "AuthorName",EXISTS(SELECT 1 FROM "TicketClientFavorites" f WHERE f."TicketId"=t."Id" AND f."ClientId"=$2) AS favorite FROM "Tickets" t JOIN "TicketStatuses" st ON st."Id"=t."TicketStatusId" LEFT JOIN "TicketSections" se ON se."Id"=t."TicketSectionId" LEFT JOIN "EmployeeProfiles" e ON e."Id"=t."ResponsibleId" LEFT JOIN "TicketTypes" tt ON tt."Id"=t."TicketTypeId" LEFT JOIN "AbpUsers" author ON author."Id"=t."CreatorId" WHERE t."TenantId"=$1 AND NOT t."IsDeleted" AND ((st."IsPublic" AND st."Name"<>'Draft') OR t."CreatorId"=$3) ORDER BY t."CreationTime" DESC`,
        principal.tenantId,
        profile.Id,
        principal.id,
      ),
      this.prisma.$queryRawUnsafe<Row[]>(
        `SELECT s."Name",count(t."Id")::text AS "Count" FROM "TicketStatuses" s LEFT JOIN "Tickets" t ON t."TicketStatusId"=s."Id" AND t."TenantId"=$1 AND NOT t."IsDeleted" AND (s."IsPublic" OR t."CreatorId"=$2) GROUP BY s."Id",s."Name"`,
        principal.tenantId,
        principal.id,
      ),
      this.prisma.$queryRawUnsafe<Row[]>(
        `SELECT count(*)::text AS "Count" FROM "Tickets" WHERE "TenantId"=$1 AND NOT "IsDeleted"`,
        principal.tenantId,
      ),
      this.prisma.$queryRawUnsafe<Row[]>(
        `SELECT count(*)::text AS "Count" FROM "TicketClientFavorites" WHERE "ClientId"=$1`,
        profile.Id,
      ),
      this.prisma.$queryRawUnsafe<Row[]>(
        `SELECT c.*,s."Title" AS "StatusTitle" FROM "Contracts" c JOIN "ContractStatuses" s ON s."Id"=c."StatusId" WHERE c."TenantId"=$1 AND NOT c."IsDeleted" ORDER BY c."CreationTime" DESC`,
        principal.tenantId,
      ),
      this.prisma.$queryRawUnsafe<Row[]>(
        `SELECT p."Name",l."ContractId",l."ServicePackageId" FROM "ContractServicePackages" l JOIN "ServicePackages" p ON p."Id"=l."ServicePackageId" JOIN "Contracts" c ON c."Id"=l."ContractId" WHERE c."TenantId"=$1 AND NOT c."IsDeleted"`,
        principal.tenantId,
      ),
      this.prisma.$queryRawUnsafe<Row[]>(
        `SELECT sp."Id",sp."Name",EXISTS(SELECT 1 FROM "ContractServicePackages" l JOIN "Contracts" c ON c."Id"=l."ContractId" WHERE l."ServicePackageId"=sp."Id" AND c."TenantId"=$1 AND NOT c."IsDeleted") AS "Active" FROM "ServicePackages" sp`,
        principal.tenantId,
      ),
      this.prisma.$queryRawUnsafe<Row[]>(
        `SELECT m.*,t."Name" FROM "ContractConstraintsByMonths" m JOIN "ConstraintTypes" t ON t."Id"=m."ConstraintTypeId" JOIN "Contracts" c ON c."Id"=m."ContractId" WHERE c."TenantId"=$1 AND NOT c."IsDeleted" ORDER BY m."Year" DESC,m."Month" DESC`,
        principal.tenantId,
      ),
      this.prisma.$queryRawUnsafe<Row[]>(
        `SELECT p."Id",p."FirstName",p."LastName",p."MiddleName",last_login."LastSeenAt"
         FROM "CustomerUserProfiles" p
         JOIN "AbpUsers" u ON u."Id"=p."IdentityUserId"
         LEFT JOIN LATERAL (
           SELECT to_char(MAX(s."CreationTime"), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "LastSeenAt"
           FROM "AbpSecurityLogs" s
           WHERE s."UserId"=p."IdentityUserId" AND s."Action"='LoginSucceeded'
         ) last_login ON true
         WHERE p."TenantId"=$1 AND p."Id"<>$2 AND u."IsActive" AND NOT u."IsDeleted"
         ORDER BY p."LastName"`,
        principal.tenantId,
        profile.Id,
      ),
      this.prisma.$queryRawUnsafe<Row[]>(
        `SELECT * FROM "Events" WHERE "TenantId"=$1 AND "CreatorId"=$2 AND NOT "IsDeleted" ORDER BY "EventDate"`,
        principal.tenantId,
        principal.id,
      ),
      this.prisma.$queryRawUnsafe<Row[]>(`SELECT "Id","Name" FROM "TicketTypes"`),
      this.prisma.$queryRawUnsafe<Row[]>(
        `SELECT "Id","Name" FROM "TicketSections" ORDER BY "Name"`,
      ),
      principal.permissions.includes('Contract.Get')
        ? this.prisma.$queryRawUnsafe<Row[]>(
            `SELECT c."Id",c."Name",c."ContractStartDate",c."ContractFinishDate"
         FROM "Contracts" c
         JOIN "ContractStatuses" s ON s."Id"=c."StatusId"
         WHERE c."TenantId"=$1 AND NOT c."IsDeleted"
           AND c."ContractStartDate"<=now() AND c."ContractFinishDate">=now()
           AND s."Code"='in progress'
         ORDER BY c."ContractStartDate" DESC`,
            principal.tenantId,
          )
        : Promise.resolve([]),
      this.prisma.$queryRawUnsafe<Row[]>(
        `SELECT c."Id",c."ContractFinishDate"<now() AS "Expired" FROM "Contracts" c WHERE c."TenantId"=$1 AND NOT c."IsDeleted" ORDER BY c."ContractFinishDate"`,
        principal.tenantId,
      ),
    ]);
    const statusNames: Record<string, string> = {
      New: 'Новая',
      InProgress: 'В работе',
      MoreDetails: 'Требует уточнения',
      Draft: 'Черновик',
      Answered: 'Закрыта',
      Renewed: 'Возобновленная',
      WaitingForSpecialistResponse: 'Ожидание ответа',
    };
    const contractPackageRows = (id: unknown) =>
      packages.filter((item) => item.ContractId === id);
    const contractPackages = (id: unknown) =>
      contractPackageRows(id).map((item) => value(item.Name));
    const contractPackageIds = (id: unknown) =>
      contractPackageRows(id).map((item) => value(item.ServicePackageId));

    return {
      profile: {
        id: value(profile.Id),
        name: fullName(profile),
        firstName: value(profile.FirstName),
        lastName: value(profile.LastName),
        middleName: value(profile.MiddleName),
        position: value(profile.JobPost),
        phone: value(profile.PhoneNumber),
        email: value(profile.Email),
        birthDate: date(profile.DateOfBirthDay),
        avatarUrl: profile.UserAvatarFileId ? '/api/nest/portal/avatar' : undefined,
        organization: {
          name: value(organization.LongName),
          address: value(organization.Address),
          inn: value(organization.INNNumber),
          kpp: value(organization.KPPNumber),
          active: Boolean(organization.IsActive),
        },
        colleagues: colleagues.map((item) => ({
          id: value(item.Id),
          name: fullName(item),
          lastSeenAt: item.LastSeenAt ? date(item.LastSeenAt) : null,
        })),
      },
      tickets: tickets.map((ticket) => ({
        id: value(ticket.Id),
        ticketStatusId: value(ticket.TicketStatusId),
        readByClient: Boolean(ticket.ReadByClientDate),
        subject: value(ticket.Subject),
        description: value(ticket.Description),
        status: statusNames[value(ticket.status)] ?? 'В работе',
        section: value(ticket.section),
        createdAt: date(ticket.CreationTime),
        updatedAt: date(ticket.LastModificationTime ?? ticket.CreationTime),
        dueDate: date(ticket.DueDate),
        type: value(ticket.TypeName),
        ticketTypeId: value(ticket.TicketTypeId),
        ticketSectionId: ticket.TicketSectionId ? value(ticket.TicketSectionId) : null,
        contractId: ticket.ContractId ? value(ticket.ContractId) : null,
        authorName: value(ticket.AuthorName),
        specialistJob: value(ticket.SpecialistJob),
        specialistPhone: value(ticket.SpecialistPhone),
        specialistAvatarUrl: ticket.SpecialistId
          ? `/EmployeeAvatar/Avatar?employeeId=${encodeURIComponent(value(ticket.SpecialistId))}`
          : undefined,
        packages: contractPackages(ticket.ContractId),
        packageIds: contractPackageIds(ticket.ContractId),
        specialist: fullName(ticket) || 'Не назначен',
        favorite: Boolean(ticket.favorite),
        rating:
          ticket.Rating == null || !Number.isFinite(Number(ticket.Rating))
            ? null
            : Number(ticket.Rating),
        ratingComment: ticket.RatingComment == null ? null : value(ticket.RatingComment),
        attachments: [],
        messages: [],
      })),
      servicePackages: orderPortalServicePackages(
        servicePackageCatalog.map((item) => ({
          id: value(item.Id),
          name: value(item.Name),
          active: Boolean(item.Active),
        })),
      ),
      ticketNavigationCounts: {
        my: Number(myTicketCountRows[0]?.Count ?? 0),
        favorites: Number(favoriteCountRows[0]?.Count ?? 0),
        byStatus: Object.fromEntries(
          ticketNavigationStatusRows.map((item) => [
            value(item.Name),
            Number(item.Count ?? 0),
          ]),
        ),
      },
      contracts: contracts.map((contract) => {
        const contractLimits = limits.filter((item) => item.ContractId === contract.Id);
        const months = [
          ...new Set(
            contractLimits.map(
              (item) => `${item.Year}-${String(item.Month).padStart(2, '0')}`,
            ),
          ),
        ];
        const timeline = legacyContractTimeline(
          contract.ContractStartDate as string | Date,
          contract.ContractFinishDate as string | Date,
        );
        return {
          id: value(contract.Id),
          number: value(contract.Name),
          statusTitle: value(contract.StatusTitle),
          package: contractPackages(contract.Id).join(', '),
          packages: contractPackages(contract.Id),
          startsAt: date(contract.ContractStartDate),
          endsAt: date(contract.ContractFinishDate),
          active: timeline.active,
          progress: timeline.progress,
          months: months.map((month) => ({
            month,
            limits: contractLimits
              .filter(
                (item) => `${item.Year}-${String(item.Month).padStart(2, '0')}` === month,
              )
              .map((item) => ({
                title: value(item.Name),
                total: Number(item.MaxCount),
                used: Number(item.Sum),
              })),
          })),
        };
      }),
      ticketTypes: ticketTypes.map((item) => ({
        id: value(item.Id),
        name: value(item.Name),
      })),
      ticketSections: ticketSections.map((item) => ({
        id: value(item.Id),
        name: value(item.Name),
      })),
      ticketContracts: ticketContracts.map((item) => ({
        id: value(item.Id),
        number: value(item.Name),
        startsAt: date(item.ContractStartDate),
        endsAt: date(item.ContractFinishDate),
        packages: contractPackages(item.Id),
      })),
      ticketEditContractId:
        ticketEditContracts.length === 1 ? value(ticketEditContracts[0]!.Id) : null,
      draftContractsExpired:
        ticketEditContracts.length > 0 && Boolean(ticketEditContracts.at(-1)?.Expired),
      events: events.map((event) => {
        let extra: Row = {};
        try {
          extra = JSON.parse(value(event.ExtraProperties) || '{}');
        } catch {
          /* malformed legacy metadata */
        }
        return {
          id: value(event.Id),
          title: value(event.Title),
          date: date(event.EventDate),
          completed: Boolean(extra.completed),
          important: Number(event.EventType) === 1,
        };
      }),
      content: { news: [], articles: [] },
    };
  }

  async ticketConversation(ticketId: string, principal: Principal) {
    if (!principal.tenantId)
      throw new ForbiddenException('Кабинет доступен пользователю организации.');
    if (!/^\d+$/.test(ticketId))
      throw new BadRequestException('Некорректный номер заявки.');
    const visible = await this.prisma.$queryRawUnsafe<Row[]>(
      `SELECT t."Id" FROM "Tickets" t JOIN "TicketStatuses" s ON s."Id"=t."TicketStatusId"
       WHERE t."Id"=$1 AND t."TenantId"=$2 AND NOT t."IsDeleted"
         AND ((s."IsPublic" AND s."Name"<>'Draft') OR t."CreatorId"=$3)`,
      ticketId,
      principal.tenantId,
      principal.id,
    );
    if (!visible[0]) throw new NotFoundException('Заявка не найдена.');
    const history = await this.prisma.$queryRawUnsafe<Row[]>(
      `SELECT h.*,u."Name" AS "FirstName",u."Surname" AS "LastName",u."UserName"
       FROM "TicketHistory" h LEFT JOIN "AbpUsers" u ON u."Id"=h."CreatorId"
       WHERE h."TicketId"=$1 AND NOT h."IsDeleted" AND NOT h."IsInternal" AND h."Type"<>5
       ORDER BY h."CreationTime",h."Id"`,
      ticketId,
    );
    const ticketAttachments = await this.prisma.$queryRawUnsafe<Row[]>(
      `SELECT f.* FROM "TicketAttachments" a JOIN "UploadedFiles" f ON f."Id"=a."UploadedFileId" WHERE a."TicketId"=$1`,
      ticketId,
    );
    const historyIds = history.map((item) => String(item.Id));
    const historyFiles = historyIds.length
      ? await this.prisma.$queryRawUnsafe<Row[]>(
          `SELECT a."TicketHistoryId",f.* FROM "TicketHistoryAttachments" a JOIN "UploadedFiles" f ON f."Id"=a."UploadedFileId" WHERE a."TicketHistoryId"=ANY($1::uuid[])`,
          historyIds,
        )
      : [];
    const attachment = (file: Row) => ({
      id: value(file.Id),
      name: value(file.FileName),
      size: Number(file.SizeInBytes),
      type: value(file.ContentType),
    });
    return {
      attachments: ticketAttachments.map(attachment),
      messages: history.map((item) => ({
        id: value(item.Id),
        kind: ([2, 3, 4].includes(Number(item.Type))
          ? 'event'
          : Number(item.Type) === 0
            ? 'client'
            : 'reply') as 'event' | 'client' | 'reply',
        creatorId: value(item.CreatorId),
        read: Boolean(item.ReadBySpecialistDate),
        readByClient: Boolean(item.ReadByClientDate),
        author: fullName(item) || value(item.UserName) || 'Система',
        text: value(item.Description),
        createdAt: date(item.CreationTime),
        attachments: historyFiles
          .filter((file) => String(file.TicketHistoryId) === value(item.Id))
          .map(attachment),
      })),
    };
  }

  async updateProfile(
    principal: Principal,
    input: {
      firstName: string;
      lastName: string;
      middleName: string;
      position: string;
      phone: string;
      email: string;
      birthDate: string;
    },
  ) {
    if (!principal.tenantId) throw new ForbiddenException('Кабинет клиента недоступен.');
    const birthDate = input.birthDate ? new Date(input.birthDate) : null;
    if (birthDate && Number.isNaN(birthDate.getTime()))
      throw new BadRequestException('Некорректная дата рождения.');
    const profiles = await this.prisma.$queryRawUnsafe<Row[]>(
      `SELECT "Id" FROM "CustomerUserProfiles" WHERE "IdentityUserId"=$1 AND "TenantId"=$2`,
      principal.id,
      principal.tenantId,
    );
    const profile = profiles[0];
    if (!profile) throw new NotFoundException('Профиль не найден.');
    await this.prisma.$transaction(async (transaction) => {
      await transaction.$executeRawUnsafe(
        `UPDATE "CustomerUserProfiles" SET "FirstName"=$2,"LastName"=$3,"MiddleName"=$4,"JobPost"=$5,"Email"=$6,"DateOfBirthDay"=$7,"LastModificationTime"=now(),"LastModifierId"=$8 WHERE "Id"=$1`,
        profile.Id,
        input.firstName,
        input.lastName,
        input.middleName,
        input.position,
        input.email,
        birthDate,
        principal.id,
      );
      await transaction.$executeRawUnsafe(
        `UPDATE "AbpUsers" SET "Email"=$2,"NormalizedEmail"=upper($2::varchar(256)),"PhoneNumber"=$3,"LastModificationTime"=now(),"LastModifierId"=$4 WHERE "Id"=$1`,
        principal.id,
        input.email,
        input.phone,
        principal.id,
      );
    });
    return (await this.snapshot(principal)).profile;
  }

  async completeEvent(principal: Principal, id: string, completed: boolean) {
    if (!principal.tenantId) throw new ForbiddenException('Кабинет клиента недоступен.');
    const events = await this.prisma.$queryRawUnsafe<Row[]>(
      `SELECT "ExtraProperties" FROM "Events" WHERE "Id"=$1 AND "CreatorId"=$2 AND "TenantId"=$3 AND NOT "IsDeleted"`,
      id,
      principal.id,
      principal.tenantId,
    );
    const event = events[0];
    if (!event) throw new NotFoundException('Событие не найдено.');
    let extra: Row = {};
    try {
      extra = JSON.parse(value(event.ExtraProperties) || '{}');
    } catch {
      throw new BadRequestException('У события повреждены дополнительные данные.');
    }
    extra.completed = completed;
    await this.prisma.$executeRawUnsafe(
      `UPDATE "Events" SET "ExtraProperties"=$2,"LastModificationTime"=now(),"LastModifierId"=$3 WHERE "Id"=$1`,
      id,
      JSON.stringify(extra),
      principal.id,
    );
    return (await this.snapshot(principal)).events.find((item) => item.id === id);
  }

  async createEvent(
    principal: Principal,
    input: { title: string; description: string; eventDate: string },
  ) {
    if (!principal.tenantId) throw new ForbiddenException('Кабинет клиента недоступен.');
    const eventDate = new Date(input.eventDate);
    if (!Number.isFinite(eventDate.getTime()))
      throw new BadRequestException('Некорректная дата события.');

    return this.prisma.$transaction(async (transaction) => {
      const profiles = await transaction.$queryRawUnsafe<Row[]>(
        `SELECT "Id" FROM "CustomerUserProfiles"
         WHERE "IdentityUserId"=$1 AND "TenantId"=$2
         FOR SHARE`,
        principal.id,
        principal.tenantId,
      );
      if (!profiles[0]) throw new ForbiddenException('Кабинет клиента недоступен.');

      const rows = await transaction.$queryRawUnsafe<Row[]>(
        `INSERT INTO "Events"
           ("Id","Title","Description","EventType","TenantId","EventDate",
            "ExtraProperties","CreationTime","CreatorId","IsDeleted")
         VALUES ($1,$2,$3,0,$4,$5,$6,now(),$7,false)
         RETURNING *`,
        randomUUID(),
        input.title,
        input.description,
        principal.tenantId,
        eventDate,
        JSON.stringify({ completed: false }),
        principal.id,
      );
      return rows[0];
    });
  }

  async uploadAvatar(principal: Principal, file: PortalAvatarUpload) {
    if (!principal.tenantId) throw new ForbiddenException('Кабинет клиента недоступен.');
    if (!file?.buffer?.length) throw new BadRequestException('Изображение отсутствует.');
    if (file.size > 5 * 1024 * 1024)
      throw new BadRequestException('Изображение больше 5 МБ.');
    const bytes = file.buffer;
    const contentType = bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      ? 'image/png'
      : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        ? 'image/jpeg'
        : bytes.subarray(0, 4).toString() === 'RIFF' &&
            bytes.subarray(8, 12).toString() === 'WEBP'
          ? 'image/webp'
          : null;
    if (!contentType) throw new BadRequestException('Поддерживаются PNG, JPEG и WebP.');
    if (!file.originalname || file.originalname.length > 1024)
      throw new BadRequestException('Недопустимое имя файла.');

    const id = randomUUID();
    await putObject('public', principal.tenantId, id, bytes, contentType);
    try {
      await this.prisma.$transaction(async (transaction) => {
        const profiles = await transaction.$queryRawUnsafe<Row[]>(
          `SELECT p."Id",p."UserAvatarFileId" FROM "CustomerUserProfiles" p JOIN "AbpUsers" u ON u."Id"=p."IdentityUserId" WHERE p."IdentityUserId"=$1 AND p."TenantId"=$2 AND NOT u."IsDeleted" FOR UPDATE OF p`,
          principal.id,
          principal.tenantId,
        );
        const profile = profiles[0];
        if (!profile) throw new NotFoundException('Профиль не найден.');
        await transaction.uploadedFiles.create({
          data: {
            id,
            title: file.originalname,
            fileName: file.originalname,
            originalFileName: file.originalname,
            contentType,
            sizeInBytes: BigInt(file.size),
            creationTime: new Date(),
            creatorId: principal.id,
            storageProvider: 'S3',
          },
        });
        await transaction.customerProfile.update({
          where: { id: String(profile.Id) },
          data: {
            userAvatarFileId: id,
            lastModificationTime: new Date(),
            lastModifierId: principal.id,
          },
        });
        if (profile.UserAvatarFileId) {
          const jobId = randomUUID();
          await transaction.$executeRawUnsafe(
            `INSERT INTO "NextJobs" ("Id","Kind","Payload","DedupeKey") VALUES ($1,'file.delete-if-unreferenced',$2::jsonb,$3) ON CONFLICT ("DedupeKey") DO NOTHING`,
            jobId,
            JSON.stringify({
              id: profile.UserAvatarFileId,
              tenantId: principal.tenantId,
              container: 'public',
            }),
            `avatar-replaced:${profile.UserAvatarFileId}:${id}`,
          );
        }
      });
    } catch (error) {
      try {
        const stored = await this.prisma.uploadedFiles.findUnique({
          where: { id },
          select: { id: true },
        });
        if (!stored) {
          await deleteObject('public', principal.tenantId, id);
        }
      } catch {
        // The orphan cleanup job is attempted separately if S3 is temporarily unavailable.
        try {
          await this.prisma.$executeRawUnsafe(
            `INSERT INTO "NextJobs" ("Id","Kind","Payload","DedupeKey") VALUES ($1,'file.delete-if-unreferenced',$2::jsonb,$3) ON CONFLICT ("DedupeKey") DO NOTHING`,
            randomUUID(),
            JSON.stringify({ id, tenantId: principal.tenantId, container: 'public' }),
            `avatar-upload-rollback:${id}`,
          );
        } catch {
          // Keep the original persistence error as the request failure.
        }
      }
      throw error;
    }
    return { id, url: '/api/nest/portal/avatar' };
  }

  async avatar(principal: Principal) {
    if (!principal.tenantId) throw new ForbiddenException('Кабинет клиента недоступен.');
    const profiles = await this.prisma.$queryRawUnsafe<Row[]>(
      `SELECT f."Id",f."ContentType" FROM "CustomerUserProfiles" p JOIN "AbpUsers" u ON u."Id"=p."IdentityUserId" JOIN "UploadedFiles" f ON f."Id"=p."UserAvatarFileId" WHERE p."IdentityUserId"=$1 AND p."TenantId"=$2 AND NOT u."IsDeleted"`,
      principal.id,
      principal.tenantId,
    );
    const file = profiles[0];
    if (!file) throw new NotFoundException('Изображение отсутствует.');
    return {
      stream: await getObject('public', principal.tenantId, String(file.Id)),
      contentType: value(file.ContentType) || 'image/jpeg',
    };
  }
}

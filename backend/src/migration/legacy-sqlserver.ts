import { randomUUID } from 'node:crypto';
import { ConnectionPool } from 'mssql';
import { DatabaseService } from '../database/database.service';
import { LegacyRegion, LegacyRegionSource, RegionStore } from './regions';
import {
  LegacyServicePackage,
  LegacyTicketStatus,
  NamedRowStore,
  ServicePackageRow,
  TicketStatusRow,
} from './reference-data';
import { TicketTypeStore } from './ticket-type';
import { ContractStatusStore } from './contract-status';
import {
  LegacyAspNetUser,
  LegacyTenantProfileUser,
  LegacyTenantSource,
  LegacyTenantStore,
  MigratedTenantData,
} from './tenants';
import {
  LegacyCustomerProfile,
  LegacyCustomerProfileSource,
  LegacyCustomerProfileStore,
  MigratedCustomerProfile,
} from './customer-profiles';
import { LegacyTicketRow, MigratedTicket, TicketStore } from './tickets';
import { ContractStore, ContractTarget, LegacyContractRow } from './contracts';
import { LegacyMediaFile, MigratedUploadedFile, UploadedFileStore } from './files';
import { LegacyTicketAttachment, TicketAttachmentStore } from './ticket-attachments';
import { LegacyTicketHistory, TicketHistoryStore } from './ticket-history';
import {
  LegacyTicketHistoryAttachment,
  TicketHistoryAttachmentStore,
} from './ticket-history-attachments';

export function createLegacySqlServerPool(connectionString: string) {
  const pool = new ConnectionPool(connectionString);
  pool.on('error', () => {
    console.error('Legacy SQL Server connection failed; connection details omitted.');
  });
  return pool;
}

export function createLegacyRegionSource(pool: ConnectionPool): LegacyRegionSource {
  return {
    async listRegions() {
      const result = await pool.query<LegacyRegion>(
        'SELECT [Id], [Code], [Title] FROM [dbo].[Regions]',
      );
      return result.recordset;
    },
  };
}

export function createPostgresRegionStore(database: DatabaseService): RegionStore {
  return {
    async listNames() {
      const result = await database.query<{ Name: string }>(
        'SELECT "Name" FROM public."Regions"',
      );
      return result.rows.map((row) => row.Name);
    },
    async insert(id, name, code) {
      await database.query(
        'INSERT INTO public."Regions" ("Id", "Name", "Code") VALUES ($1, $2, $3)',
        [id, name, code],
      );
    },
  };
}

export function createLegacyTicketStatusSource(pool: ConnectionPool) {
  return {
    async listTicketStatuses() {
      const result = await pool.query<LegacyTicketStatus>(
        'SELECT [Id], [Name], [DisplayName], [IsPublic] FROM [dbo].[HdticketStatuses]',
      );
      return result.recordset;
    },
  };
}

export function createPostgresTicketStatusStore(
  database: DatabaseService,
): NamedRowStore<TicketStatusRow> {
  return {
    async listNames() {
      const result = await database.query<{ Name: string | null }>(
        'SELECT "Name" FROM public."TicketStatuses"',
      );
      return result.rows.map((row) => row.Name);
    },
    async insert(row) {
      await database.query(
        'INSERT INTO public."TicketStatuses" ("Id", "Name", "DisplayName", "IsPublic") VALUES ($1, $2, $3, $4)',
        [row.id, row.name, row.displayName, row.isPublic],
      );
    },
  };
}

export function createLegacyServicePackageSource(pool: ConnectionPool) {
  return {
    async listServicePackages() {
      const result = await pool.query<LegacyServicePackage>(
        'SELECT [Id], [Name] FROM [dbo].[HdservicePackages]',
      );
      return result.recordset;
    },
  };
}

export function createPostgresServicePackageStore(
  database: DatabaseService,
): NamedRowStore<ServicePackageRow> {
  return {
    async listNames() {
      const result = await database.query<{ Name: string | null }>(
        'SELECT "Name" FROM public."ServicePackages"',
      );
      return result.rows.map((row) => row.Name);
    },
    async insert(row) {
      await database.query(
        'INSERT INTO public."ServicePackages" ("Id", "Name") VALUES ($1, $2)',
        [row.id, row.name],
      );
    },
  };
}

export function createPostgresTicketTypeStore(
  database: DatabaseService,
): TicketTypeStore {
  return {
    async exists(id) {
      const result = await database.query(
        'SELECT 1 FROM public."TicketTypes" WHERE "Id"=$1',
        [id],
      );
      return result.rowCount !== 0;
    },
    async insert(id, name) {
      await database.query(
        'INSERT INTO public."TicketTypes" ("Id", "Name") VALUES ($1, $2)',
        [id, name],
      );
    },
  };
}

export function createPostgresContractStatusStore(
  database: DatabaseService,
): ContractStatusStore {
  return {
    async listCodes() {
      const result = await database.query<{ Code: string | null }>(
        'SELECT "Code" FROM public."ContractStatuses"',
      );
      return result.rows.map((row) => row.Code);
    },
    async insert(row) {
      await database.query(
        'INSERT INTO public."ContractStatuses" ("Id", "TenantId", "Title", "Code") VALUES ($1, NULL, $2, $3)',
        [row.id, row.title, row.code],
      );
    },
  };
}

export function createLegacyTenantSource(pool: ConnectionPool): LegacyTenantSource {
  return {
    async listVendors() {
      const result = await pool.query(
        `SELECT v.[Id], v.[DisplayName], v.[Address], v.[ContactEmail],
                v.[Description], v.[DirectorEmail], v.[DirectorFullName],
                v.[DirectorPhone], v.[INNNumber] AS [Innnumber], v.[IsActive],
                v.[KPPNumber] AS [Kppnumber], v.[OfficialName], v.[ShortName],
                v.[SiteUrl], v.[CommentNotes], r.[Title] AS [RegionTitle],
                v.[DirectorLogin], v.[ContractOwner]
         FROM [dbo].[Vendors] v
         LEFT JOIN [dbo].[Regions] r ON r.[Id] = v.[RegionId]`,
      );
      return result.recordset;
    },
    async listTenantProfileUsers() {
      const result = await pool.query<LegacyTenantProfileUser>(
        `SELECT u.[UserName], u.[PasswordHash], u.[PhoneNumberConfirmed],
                p.[Created], p.[Updated], p.[DateOfBirth], p.[JobPost]
         FROM [dbo].[HDProfiles] p
         INNER JOIN [dbo].[AspNetUsers] u ON u.[Id] = p.[UserId]`,
      );
      return result.recordset;
    },
    async listAspNetUsers() {
      const result = await pool.query<LegacyAspNetUser>(
        'SELECT [UserName], [FirstName], [Email], [PasswordHash] FROM [dbo].[AspNetUsers]',
      );
      return result.recordset;
    },
  };
}

export function createPostgresTenantStore(database: DatabaseService): LegacyTenantStore {
  return {
    async listTenantNames() {
      const result = await database.query<{ Name: string }>(
        'SELECT "Name" FROM public."AbpTenants" WHERE NOT "IsDeleted"',
      );
      return result.rows.map((row) => row.Name);
    },
    async hasIdentityUser(userName) {
      const result = await database.query(
        'SELECT 1 FROM public."AbpUsers" WHERE "UserName"=$1 AND NOT "IsDeleted" LIMIT 1',
        [userName],
      );
      return result.rowCount !== 0;
    },
    async findRegionId(name) {
      const result = await database.query<{ Id: string }>(
        'SELECT "Id" FROM public."Regions" WHERE "Name" IS NOT DISTINCT FROM $1 LIMIT 1',
        [name],
      );
      return result.rows[0]?.Id ?? null;
    },
    async insertTenant(data: MigratedTenantData) {
      await database.transaction(async (client) => {
        const query = (sql: string, values: unknown[]) => client.query(sql, values);
        const now = data.tenantProfileCreationTime;
        await query(
          'INSERT INTO public."AbpTenants" ("Id", "Name", "ConcurrencyStamp", "CreationTime") VALUES ($1, $2, $3, $4)',
          [data.tenantId, data.tenantName, data.tenantConcurrencyStamp, now],
        );
        await query(
          `INSERT INTO public."AbpUsers"
            ("Id", "TenantId", "UserName", "NormalizedUserName", "Name", "Surname",
             "Email", "NormalizedEmail", "PasswordHash", "SecurityStamp", "PhoneNumber",
             "PhoneNumberConfirmed", "ConcurrencyStamp", "CreationTime",
             "LastModificationTime", "IsActive")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
          [
            data.identityUser.id,
            data.identityUser.tenantId,
            data.identityUser.userName,
            data.identityUser.userName.toUpperCase(),
            data.identityUser.name,
            data.identityUser.surname,
            data.identityUser.email,
            data.identityUser.email.toUpperCase(),
            data.identityUser.passwordHash,
            data.identityUser.securityStamp,
            data.identityUser.phoneNumber,
            data.identityUser.phoneNumberConfirmed,
            data.identityUser.concurrencyStamp,
            data.identityUser.creationTime,
            data.identityUser.lastModificationTime,
            data.identityUser.isActive,
          ],
        );
        await query(
          `INSERT INTO public."AbpRoles"
            ("Id", "TenantId", "Name", "NormalizedName", "IsDefault", "IsStatic",
             "IsPublic", "ConcurrencyStamp")
           VALUES ($1, $2, 'admin', 'ADMIN', false, false, false, $3)`,
          [data.roleId, data.tenantId, data.roleConcurrencyStamp],
        );
        await query(
          'INSERT INTO public."AbpUserRoles" ("UserId", "RoleId", "TenantId") VALUES ($1, $2, $3)',
          [data.identityUser.id, data.roleId, data.tenantId],
        );
        await query(
          `INSERT INTO public."CustomerUserProfiles"
            ("Id", "IdentityUserId", "LastName", "Email", "ConcurrencyStamp", "CreationTime")
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            data.contactProfileId,
            data.contactIdentityUserId,
            data.vendor.ContractOwner,
            data.vendor.ContactEmail,
            data.contactProfileConcurrencyStamp,
            data.contactProfileCreationTime,
          ],
        );
        await query(
          `INSERT INTO public."TenantProfiles"
            ("Id", "ShortName", "LongName", "Address", "CommentNotes", "Description",
             "DisplayName", "INNNumber", "IsActive", "KPPNumber", "RegionId", "SiteUrl",
             "ConcurrencyStamp", "CreationTime", "ExtraProperties", "ContactUserProfileId")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, '', $15)`,
          [
            data.tenantProfileId,
            data.vendor.ShortName,
            data.vendor.OfficialName,
            data.vendor.Address,
            data.vendor.CommentNotes,
            data.vendor.Description,
            data.vendor.DisplayName,
            data.vendor.Innnumber,
            data.vendor.IsActive,
            data.vendor.Kppnumber,
            data.regionId,
            data.vendor.SiteUrl === 'нет' ? null : data.vendor.SiteUrl,
            data.tenantProfileConcurrencyStamp,
            data.tenantProfileCreationTime,
            data.contactProfileId,
          ],
        );
        await query(
          `INSERT INTO public."CustomerUserProfiles"
            ("Id", "IdentityUserId", "FirstName", "LastName", "MiddleName", "Country",
             "TenantId", "ConcurrencyStamp", "CreationTime", "LastModificationTime",
             "DateOfBirthDay", "JobPost", "Note")
           VALUES ($1, $2, $3, $4, $5, 'Россия', $6, $7, $8, $9, $10, $11, $12)`,
          [
            data.customerProfileId,
            data.identityUser.id,
            data.customerProfileFirstName,
            data.customerProfileLastName,
            data.customerProfileMiddleName,
            data.customerProfileTenantId,
            data.customerProfileConcurrencyStamp,
            data.customerProfileCreationTime,
            data.customerProfileLastModificationTime,
            data.customerProfileDateOfBirth,
            data.customerProfileJobPost,
            data.customerProfileNote,
          ],
        );
      });
    },
  };
}

export function createLegacyCustomerProfileSource(
  pool: ConnectionPool,
): LegacyCustomerProfileSource {
  return {
    async listCustomerProfiles() {
      const result = await pool.query<LegacyCustomerProfile>(
        `SELECT p.[Id], u.[UserName], u.[Email] AS [UserEmail], u.[PasswordHash],
                u.[FirstName], u.[LastName], u.[MiddleName], u.[EmailConfirmed],
                u.[PhoneNumber], u.[PhoneNumberConfirmed], v.[Id] AS [VendorId],
                v.[Address] AS [VendorAddress], v.[INNNumber] AS [VendorInnnumber],
                p.[JobPost], p.[Created], p.[Updated], p.[DateOfBirth]
         FROM [dbo].[HDProfiles] p
         INNER JOIN [dbo].[AspNetUsers] u ON u.[Id] = p.[UserId]
         INNER JOIN [dbo].[Vendors] v ON v.[Id] = p.[VendorId]`,
      );
      return result.recordset;
    },
  };
}

export function createLegacyTicketSource(pool: ConnectionPool) {
  return {
    async listTicketBatch(afterId: number, batchSize: number) {
      const result = await pool
        .request()
        .input('afterId', afterId)
        .input('batchSize', batchSize)
        .query<LegacyTicketRow>(
          `SELECT TOP (@batchSize) t.[Id], t.[Subject], t.[Body], t.[Created],
                  t.[Updated], t.[DueDate], t.[Rating], s.[Name] AS [StatusName],
                  author.[UserName] AS [AuthorUserName], author.[Email] AS [AuthorEmail],
                  assigned.[UserName] AS [AssignedUserName], assigned.[Email] AS [AssignedEmail]
           FROM [dbo].[HDTickets] t
           LEFT JOIN [dbo].[HDTicketStatuses] s ON s.[Id] = t.[StatusId]
           LEFT JOIN [dbo].[HDProfiles] p ON p.[Id] = t.[AuthorId]
           LEFT JOIN [dbo].[AspNetUsers] author ON author.[Id] = p.[UserId]
           LEFT JOIN [dbo].[AspNetUsers] assigned ON assigned.[Id] = t.[AssignedToId]
           WHERE t.[Id] > @afterId
           ORDER BY t.[Id]`,
        );
      return result.recordset;
    },
    async getMaximumTicketId() {
      const result = await pool.query<{ MaximumId: number | null }>(
        'SELECT MAX([Id]) AS [MaximumId] FROM [dbo].[HDTickets]',
      );
      return result.recordset[0]?.MaximumId ?? null;
    },
  };
}

export function createLegacyContractSource(pool: ConnectionPool) {
  return {
    async listContracts() {
      const result = await pool.query<LegacyContractRow>(
        `SELECT link.[Id], link.[ContractEnd], link.[ContractNumber],
                link.[ContractStart], link.[IsActive], link.[ContractCreated],
                link.[NotSigned], v.[DisplayName] AS [VendorDisplayName],
                v.[Address] AS [VendorAddress], p.[Name] AS [ServicePackageName]
         FROM [dbo].[HDServicePackageVendors] link
         INNER JOIN [dbo].[Vendors] v ON v.[Id]=link.[VendorId]
         INNER JOIN [dbo].[HDServicePackages] p ON p.[Id]=link.[ServicePackageId]`,
      );
      return result.recordset;
    },
  };
}

export function createPostgresContractStore(database: DatabaseService): ContractStore {
  return {
    async listContracts() {
      const result = await database.query<{
        ContractStartDate: Date;
        ContractFinishDate: Date;
      }>(
        `SELECT "ContractStartDate", "ContractFinishDate"
         FROM public."Contracts" WHERE NOT "IsDeleted"`,
      );
      return result.rows.map((row) => ({
        startDate: row.ContractStartDate,
        finishDate: row.ContractFinishDate,
      }));
    },
    async findTenantId(displayName, address) {
      const result = await database.query<{ Id: string }>(
        `SELECT "Id" FROM public."TenantProfiles"
         WHERE "DisplayName" IS NOT DISTINCT FROM $1
           AND "Address" IS NOT DISTINCT FROM $2
           AND NOT "IsDeleted"
         LIMIT 1`,
        [displayName, address],
      );
      return result.rows[0]?.Id ?? null;
    },
    async findServicePackageId(name) {
      const result = await database.query<{ Id: string }>(
        'SELECT "Id" FROM public."ServicePackages" WHERE "Name" IS NOT DISTINCT FROM $1 LIMIT 1',
        [name],
      );
      return result.rows[0]?.Id ?? null;
    },
    async findStatusId(code) {
      const result = await database.query<{ Id: string }>(
        'SELECT "Id" FROM public."ContractStatuses" WHERE "Code"=$1 LIMIT 1',
        [code],
      );
      return result.rows[0]?.Id ?? null;
    },
    async insertContractWithServicePackage(contract: ContractTarget) {
      await database.transaction(async (client) => {
        await client.query(
          `INSERT INTO public."Contracts"
            ("Id", "Name", "ContractStartDate", "ContractFinishDate", "CreationTime",
             "TenantId", "StatusId", "IsArchive", "IsDraft")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            contract.id,
            contract.name,
            contract.startDate,
            contract.finishDate,
            contract.creationTime,
            contract.tenantId,
            contract.statusId,
            contract.isArchive,
            contract.isDraft,
          ],
        );
        await client.query(
          `INSERT INTO public."ContractServicePackages"
            ("ContractId", "ServicePackageId", "ContractStartDate", "ContractFinishDate")
           VALUES ($1, $2, $3, $4)`,
          [
            contract.id,
            contract.servicePackageId,
            contract.startDate,
            contract.finishDate,
          ],
        );
      });
    },
  };
}

export function createLegacyMediaFileSource(pool: ConnectionPool) {
  return {
    async listMediaFiles() {
      const result = await pool.query<LegacyMediaFile>(
        `SELECT m.[Id], m.[Created], m.[DisplayName], m.[FileName], m.[MediaType],
                m.[Size], m.[OriginalFileName], u.[UserName] AS [AuthorUserName],
                u.[Email] AS [AuthorEmail]
         FROM [dbo].[MediaFiles] m
         LEFT JOIN [dbo].[AspNetUsers] u ON u.[Id]=m.[AuthorId]`,
      );
      return result.recordset;
    },
  };
}

export function createPostgresUploadedFileStore(
  database: DatabaseService,
): UploadedFileStore {
  return {
    async listFileKeys() {
      const result = await database.query<{
        CreationTime: Date;
        FileName: string | null;
      }>('SELECT "CreationTime", "FileName" FROM public."UploadedFiles"');
      return result.rows.map((row) => ({
        creationTime: row.CreationTime,
        fileName: row.FileName,
      }));
    },
    async listIdentityUsers() {
      const result = await database.query<{
        Id: string;
        UserName: string | null;
      }>('SELECT "Id", "UserName" FROM public."AbpUsers" WHERE NOT "IsDeleted"');
      return result.rows.map((row) => ({ id: row.Id, userName: row.UserName }));
    },
    async insertFile(file: MigratedUploadedFile) {
      await database.query(
        `INSERT INTO public."UploadedFiles"
          ("Id", "Title", "FileName", "ContentType", "SizeInBytes", "CreationTime",
           "CreatorId", "OriginalFileName")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          file.id,
          file.title,
          file.fileName,
          file.contentType,
          file.sizeInBytes,
          file.creationTime,
          file.creatorId,
          file.originalFileName,
        ],
      );
    },
  };
}

export function createLegacyTicketAttachmentSource(pool: ConnectionPool) {
  return {
    async listAttachmentBatch(afterId: number, batchSize: number) {
      const result = await pool
        .request()
        .input('afterId', afterId)
        .input('batchSize', batchSize)
        .query<LegacyTicketAttachment>(
          `SELECT TOP (@batchSize) a.[Id], a.[TicketId], m.[Created] AS [MediaCreated],
                  m.[FileName] AS [MediaFileName]
           FROM [dbo].[HDTicketAttachments] a
           INNER JOIN [dbo].[MediaFiles] m ON m.[Id]=a.[MediaFileInfoId]
           WHERE a.[Id] > @afterId
           ORDER BY a.[Id]`,
        );
      return result.recordset;
    },
  };
}

export function createPostgresTicketAttachmentStore(
  database: DatabaseService,
): TicketAttachmentStore {
  return {
    async listFiles() {
      const result = await database.query<{
        Id: string;
        CreationTime: Date;
        FileName: string | null;
      }>('SELECT "Id", "CreationTime", "FileName" FROM public."UploadedFiles"');
      return result.rows.map((row) => ({
        id: row.Id,
        creationTime: row.CreationTime,
        fileName: row.FileName,
      }));
    },
    async listTicketAttachmentKeys() {
      const result = await database.query<{
        TicketId: string;
        UploadedFileId: string;
      }>('SELECT "TicketId", "UploadedFileId" FROM public."TicketAttachments"');
      return result.rows.map((row) => ({
        ticketId: Number(row.TicketId),
        fileId: row.UploadedFileId,
      }));
    },
    async attachFile(ticketId, fileId) {
      await database.transaction(async (client) => {
        const updated = await client.query(
          `UPDATE public."Tickets"
           SET "AttachmentsCount"="AttachmentsCount" + 1
           WHERE "Id"=$1 RETURNING "Id"`,
          [ticketId],
        );
        if (updated.rowCount === 0)
          throw new Error(`Ticket ${ticketId} was not found for a legacy attachment.`);
        await client.query(
          `INSERT INTO public."TicketAttachments" ("UploadedFileId", "TicketId")
           VALUES ($1, $2)`,
          [fileId, ticketId],
        );
      });
    },
  };
}

export function createLegacyTicketHistorySource(pool: ConnectionPool) {
  return {
    async listHistoryBatch(afterId: number, batchSize: number) {
      const result = await pool
        .request()
        .input('afterId', afterId)
        .input('batchSize', batchSize)
        .query<LegacyTicketHistory>(
          `SELECT TOP (@batchSize) h.[Id], h.[Comment], h.[Created], h.[TicketId],
                  h.[IsCustomerMessage], s.[Name] AS [StatusName],
                  u.[UserName] AS [AuthorUserName], u.[Email] AS [AuthorEmail]
           FROM [dbo].[HDTicketStatusHistories] h
           LEFT JOIN [dbo].[HDTicketStatuses] s ON s.[Id]=h.[StatusId]
           LEFT JOIN [dbo].[AspNetUsers] u ON u.[Id]=h.[AuthorId]
           WHERE h.[Id] > @afterId
           ORDER BY h.[Id]`,
        );
      return result.recordset;
    },
  };
}

export function createPostgresTicketHistoryStore(
  database: DatabaseService,
): TicketHistoryStore {
  return {
    async listHistoryKeys() {
      const result = await database.query<{
        CreationTime: Date;
        Description: string | null;
      }>(
        `SELECT "CreationTime", "Description" FROM public."TicketHistory"
         WHERE NOT "IsDeleted"`,
      );
      return result.rows.map((row) => ({
        creationTime: row.CreationTime,
        description: row.Description,
      }));
    },
    async listIdentityUsers() {
      const result = await database.query<{
        Id: string;
        UserName: string | null;
      }>('SELECT "Id", "UserName" FROM public."AbpUsers" WHERE NOT "IsDeleted"');
      return result.rows.map((row) => ({ id: row.Id, userName: row.UserName }));
    },
    async listStatuses() {
      const result = await database.query<{ Id: string; Name: string | null }>(
        'SELECT "Id", "Name" FROM public."TicketStatuses"',
      );
      return result.rows.map((row) => ({ id: row.Id, name: row.Name }));
    },
    async insertHistory(history) {
      await database.query(
        `INSERT INTO public."TicketHistory"
          ("Id", "Description", "TicketId", "CreationTime", "CreatorId",
           "TicketStatusId", "Type")
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          history.id,
          history.description,
          history.ticketId,
          history.creationTime,
          history.creatorId,
          history.statusId,
          history.type,
        ],
      );
    },
  };
}

export function createLegacyTicketHistoryAttachmentSource(pool: ConnectionPool) {
  return {
    async listHistoryAttachmentBatch(afterId: number, batchSize: number) {
      const result = await pool
        .request()
        .input('afterId', afterId)
        .input('batchSize', batchSize)
        .query<LegacyTicketHistoryAttachment>(
          `SELECT TOP (@batchSize) m.[Id], m.[Size], m.[Created],
                  h.[TicketId], h.[Comment]
           FROM [dbo].[MediaFiles] m
           INNER JOIN [dbo].[HDTicketStatusHistories] h
             ON h.[Id]=m.[HDTicketStatusHistoryItemId]
           WHERE m.[HDTicketStatusHistoryItemId] IS NOT NULL AND m.[Id] > @afterId
           ORDER BY m.[Id]`,
        );
      return result.recordset;
    },
  };
}

export function createPostgresTicketHistoryAttachmentStore(
  database: DatabaseService,
): TicketHistoryAttachmentStore {
  return {
    async listFiles() {
      const result = await database.query<{
        Id: string;
        SizeInBytes: string;
        CreationTime: Date;
      }>('SELECT "Id", "SizeInBytes", "CreationTime" FROM public."UploadedFiles"');
      return result.rows.map((row) => ({
        id: row.Id,
        sizeInBytes: row.SizeInBytes,
        creationTime: row.CreationTime,
      }));
    },
    async listHistory() {
      const result = await database.query<{
        Id: string;
        TicketId: string;
        Description: string | null;
      }>(
        `SELECT "Id", "TicketId", "Description" FROM public."TicketHistory"
         WHERE NOT "IsDeleted"`,
      );
      return result.rows.map((row) => ({
        id: row.Id,
        ticketId: Number(row.TicketId),
        description: row.Description,
      }));
    },
    async listAttachmentKeys() {
      const result = await database.query<{
        TicketHistoryId: string;
        UploadedFileId: string;
      }>(
        'SELECT "TicketHistoryId", "UploadedFileId" FROM public."TicketHistoryAttachments"',
      );
      return result.rows.map((row) => ({
        historyId: row.TicketHistoryId,
        fileId: row.UploadedFileId,
      }));
    },
    async insertAttachment(historyId, fileId) {
      await database.query(
        `INSERT INTO public."TicketHistoryAttachments" ("TicketHistoryId", "UploadedFileId")
         VALUES ($1, $2)`,
        [historyId, fileId],
      );
    },
  };
}

export function createPostgresTicketStore(database: DatabaseService): TicketStore {
  return {
    async listTicketIds() {
      const result = await database.query<{ Id: string }>(
        'SELECT "Id" FROM public."Tickets"',
      );
      return result.rows.map((row) => Number(row.Id));
    },
    async listIdentityUsers() {
      const result = await database.query<{
        Id: string;
        UserName: string | null;
        TenantId: string | null;
      }>(
        'SELECT "Id", "UserName", "TenantId" FROM public."AbpUsers" WHERE NOT "IsDeleted"',
      );
      return result.rows.map((row) => ({
        id: row.Id,
        userName: row.UserName,
        tenantId: row.TenantId,
      }));
    },
    async listCustomerProfiles() {
      const result = await database.query<{
        Id: string;
        UserName: string | null;
      }>(
        `SELECT p."Id", u."UserName"
         FROM public."CustomerUserProfiles" p
         INNER JOIN public."AbpUsers" u ON u."Id"=p."IdentityUserId"
         WHERE NOT u."IsDeleted"`,
      );
      return result.rows.map((row) => ({ id: row.Id, userName: row.UserName }));
    },
    async listTicketStatuses() {
      const result = await database.query<{ Id: string; Name: string | null }>(
        'SELECT "Id", "Name" FROM public."TicketStatuses"',
      );
      return result.rows.map((row) => ({ id: row.Id, name: row.Name }));
    },
    async insertTicket(ticket: MigratedTicket) {
      await database.query(
        `INSERT INTO public."Tickets"
          ("Id", "Subject", "Description", "AttachmentsCount", "TicketTypeId",
           "TicketStatusId", "TenantId", "CustomerUserProfileId", "CreationTime",
           "LastModificationTime", "DueDate", "Rating", "CreatorId")
         VALUES ($1, $2, $3, 0, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          ticket.id,
          ticket.subject,
          ticket.description,
          ticket.ticketTypeId,
          ticket.ticketStatusId,
          ticket.tenantId,
          ticket.customerUserProfileId,
          ticket.creationTime,
          ticket.lastModificationTime,
          ticket.dueDate,
          ticket.rating,
          ticket.creatorId,
        ],
      );
    },
    async restartTicketSequence(nextId: number) {
      await database.query(
        `SELECT setval(pg_get_serial_sequence('public."Tickets"', 'Id'), $1, false)`,
        [nextId],
      );
    },
  };
}

export function createPostgresCustomerProfileStore(
  database: DatabaseService,
): LegacyCustomerProfileStore {
  return {
    async listProfileUserNames() {
      const result = await database.query<{ UserName: string | null }>(
        `SELECT u."UserName"
         FROM public."CustomerUserProfiles" p
         INNER JOIN public."AbpUsers" u ON u."Id"=p."IdentityUserId"`,
      );
      return result.rows.map((row) => row.UserName);
    },
    async findTenantId(address, innNumber) {
      const result = await database.query<{ Id: string }>(
        `SELECT "Id" FROM public."TenantProfiles"
         WHERE "Address" IS NOT DISTINCT FROM $1
           AND "INNNumber" IS NOT DISTINCT FROM $2
           AND NOT "IsDeleted"
         LIMIT 1`,
        [address, innNumber],
      );
      return result.rows[0]?.Id ?? null;
    },
    async insertCustomerProfile(profile: MigratedCustomerProfile) {
      await database.transaction(async (client) => {
        await client.query(
          `INSERT INTO public."AbpUsers"
            ("Id", "TenantId", "UserName", "NormalizedUserName", "Name", "Surname",
             "Email", "NormalizedEmail", "EmailConfirmed", "PasswordHash", "SecurityStamp",
             "PhoneNumber", "PhoneNumberConfirmed", "ConcurrencyStamp", "CreationTime",
             "LastModificationTime", "IsActive")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, true)`,
          [
            profile.identityUserId,
            profile.tenantId,
            profile.userName,
            profile.userName.toUpperCase(),
            profile.name,
            profile.surname,
            profile.identityEmail,
            profile.normalizedEmail,
            profile.emailConfirmed,
            profile.passwordHash,
            randomUUID(),
            profile.phoneNumber,
            profile.phoneNumberConfirmed,
            randomUUID(),
            profile.creationTime,
            profile.lastModificationTime,
          ],
        );
        await client.query(
          `INSERT INTO public."CustomerUserProfiles"
            ("Id", "IdentityUserId", "FirstName", "LastName", "MiddleName", "Country",
             "TenantId", "ConcurrencyStamp", "CreationTime", "LastModificationTime",
             "DateOfBirthDay", "JobPost", "Note", "Email")
           VALUES ($1, $2, $3, $4, $5, 'Россия', $6, $7, $8, $9, $10, $11, $12, $13)`,
          [
            profile.profileId,
            profile.identityUserId,
            profile.profileFirstName,
            profile.profileLastName,
            profile.profileMiddleName,
            profile.tenantId,
            profile.profileConcurrencyStamp,
            profile.creationTime,
            profile.lastModificationTime,
            profile.profileDateOfBirth,
            profile.profileJobPost,
            profile.profileNote,
            profile.profileEmail,
          ],
        );
      });
    },
  };
}

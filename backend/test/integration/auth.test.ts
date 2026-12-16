import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createHash,
  createHmac,
  generateKeyPairSync,
  randomUUID,
  pbkdf2Sync,
} from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import ExcelJS from 'exceljs';
import { DatabaseService } from '../../src/database/database.service';
import { seedTicketStatuses } from '../../src/tickets/ticket-status-seeder';
import { migrateAndSeedTicketStatuses } from '../../src/database/deployment';
import { bootstrap, migrate } from '../../src/cli';
import { createApp } from '../../src/app';
import { tokenHash } from '../../src/auth/auth.service';
import { verifyPassword } from '../../src/auth/password';
import { decryptLegacyPassword } from '../../src/users/legacy-password-encryption';
import { clientPermissions } from '../../src/access/permissions';
import { collectLocalServerBlobReferences } from '../../src/migration/local-server-blobs';
import { putObject } from '../../src/storage/s3';
import { postgresAdapter } from '../../src/oidc/postgres-adapter';
import {
  createPostgresRegionStore,
  createPostgresServicePackageStore,
  createPostgresTicketStatusStore,
  createPostgresTicketTypeStore,
  createPostgresContractStatusStore,
  createPostgresTenantStore,
  createPostgresCustomerProfileStore,
  createPostgresTicketStore,
  createPostgresContractStore,
  createPostgresUploadedFileStore,
  createPostgresTicketAttachmentStore,
  createPostgresTicketHistoryStore,
  createPostgresTicketHistoryAttachmentStore,
} from '../../src/migration/legacy-sqlserver';
import { migrateLegacyRegions } from '../../src/migration/regions';
import {
  migrateLegacyServicePackages,
  migrateLegacyTicketStatuses,
} from '../../src/migration/reference-data';
import {
  ensureLegacyNewTicketType,
  LEGACY_NEW_TICKET_TYPE_ID,
} from '../../src/migration/ticket-type';
import { migrateLegacyContractStatuses } from '../../src/migration/contract-status';
import { LegacyTenantSource, migrateLegacyTenants } from '../../src/migration/tenants';
import {
  LegacyCustomerProfileSource,
  migrateLegacyCustomerProfiles,
} from '../../src/migration/customer-profiles';
import { LegacyTicketSource, migrateLegacyTickets } from '../../src/migration/tickets';
import {
  LegacyContractSource,
  migrateLegacyContracts,
} from '../../src/migration/contracts';
import {
  LegacyMediaFileSource,
  migrateLegacyMediaFiles,
} from '../../src/migration/files';
import {
  LegacyTicketAttachmentSource,
  migrateLegacyTicketAttachments,
} from '../../src/migration/ticket-attachments';
import {
  LegacyTicketHistorySource,
  migrateLegacyTicketHistory,
} from '../../src/migration/ticket-history';
import {
  LegacyTicketHistoryAttachmentSource,
  migrateLegacyTicketHistoryAttachments,
} from '../../src/migration/ticket-history-attachments';

function zipEntries(archive: Buffer) {
  const entries: Array<{ name: string; size: number }> = [];
  const centralDirectorySignature = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
  let offset = 0;

  while ((offset = archive.indexOf(centralDirectorySignature, offset)) >= 0) {
    const nameLength = archive.readUInt16LE(offset + 28);
    const extraLength = archive.readUInt16LE(offset + 30);
    const commentLength = archive.readUInt16LE(offset + 32);
    entries.push({
      name: archive.subarray(offset + 46, offset + 46 + nameLength).toString('utf8'),
      size: archive.readUInt32LE(offset + 24),
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}

function currentAuthenticatorCode(secret: string, now = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const keyBytes: number[] = [];
  for (const character of secret) {
    value = (value << 5) | alphabet.indexOf(character);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      keyBytes.push((value >>> bits) & 255);
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 30_000)));
  const digest = createHmac('sha1', Buffer.from(keyBytes)).update(counter).digest();
  const offset = digest[digest.length - 1]! & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

async function reserveLoopbackPort() {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

function mergeCookies(response: Response, current: string) {
  const values = new Map(
    current
      .split('; ')
      .filter(Boolean)
      .map((part) => [
        part.slice(0, part.indexOf('=')),
        part.slice(part.indexOf('=') + 1),
      ]),
  );
  for (const cookie of response.headers.getSetCookie()) {
    const pair = cookie.split(';', 1)[0]!;
    const separator = pair.indexOf('=');
    values.set(pair.slice(0, separator), pair.slice(separator + 1));
  }
  return [...values].map(([name, value]) => `${name}=${value}`).join('; ');
}

async function withLegacyPasswordEncryption<T>(run: () => Promise<T>): Promise<T> {
  const previous = {
    enabled: process.env.LEGACY_PASSWORD_ENCRYPTION_ENABLED,
    key: process.env.LEGACY_PASSWORD_ENCRYPTION_KEY,
    salt: process.env.LEGACY_ENCRYPTION_SALT_BASE64,
    iv: process.env.LEGACY_ENCRYPTION_IV_BASE64,
  };
  process.env.LEGACY_PASSWORD_ENCRYPTION_ENABLED = 'true';
  process.env.LEGACY_PASSWORD_ENCRYPTION_KEY = 'test-only-encryption-key';
  delete process.env.LEGACY_ENCRYPTION_SALT_BASE64;
  delete process.env.LEGACY_ENCRYPTION_IV_BASE64;

  try {
    return await run();
  } finally {
    if (previous.enabled === undefined)
      delete process.env.LEGACY_PASSWORD_ENCRYPTION_ENABLED;
    else process.env.LEGACY_PASSWORD_ENCRYPTION_ENABLED = previous.enabled;
    if (previous.key === undefined) delete process.env.LEGACY_PASSWORD_ENCRYPTION_KEY;
    else process.env.LEGACY_PASSWORD_ENCRYPTION_KEY = previous.key;
    if (previous.salt === undefined) delete process.env.LEGACY_ENCRYPTION_SALT_BASE64;
    else process.env.LEGACY_ENCRYPTION_SALT_BASE64 = previous.salt;
    if (previous.iv === undefined) delete process.env.LEGACY_ENCRYPTION_IV_BASE64;
    else process.env.LEGACY_ENCRYPTION_IV_BASE64 = previous.iv;
  }
}

type IntegrationApiResult = { status: number; body: any; headers: Headers };
type IntegrationApi = (
  path: string,
  method?: string,
  body?: unknown,
  token?: string,
  headers?: Record<string, string>,
) => Promise<IntegrationApiResult>;

function verifyTicketHistoryDtoParity(
  historyDto: {
    FirstName: string | null;
    LastName: string | null;
    MiddleName: string | null;
    UserName: string | null;
    IsSpecialistMessage: boolean;
    Attachments: unknown;
  },
  creator: { Name: string | null; Surname: string | null; UserName: string | null },
) {
  assert.equal(historyDto.FirstName, creator.Name);
  assert.equal(historyDto.LastName, creator.Surname);
  assert.equal(historyDto.MiddleName, null);
  assert.equal(historyDto.UserName, creator.UserName);
  assert.equal(historyDto.IsSpecialistMessage, true);
  assert.equal(historyDto.Attachments, null);
}

async function verifyAnswerTemplateParity(
  api: IntegrationApi,
  adminToken: string,
  tenantToken: string,
) {
  let firstId = '';
  let secondId = '';
  const additionalIds: string[] = [];
  try {
    assert.equal((await api('/answer-templates')).status, 401);
    const first = await api(
      '/answer-templates',
      'POST',
      { Title: 'Integration answer template', Description: 'First template body' },
      adminToken,
    );
    assert.equal(first.status, 201, JSON.stringify(first.body));
    firstId = first.body.Id as string;
    assert.equal(first.body.IsActive, true);
    assert.ok(first.body.CreationTime);
    const second = await api(
      '/answer-templates',
      'POST',
      { Title: 'AAA integration answer template', Description: 'Second template body' },
      adminToken,
    );
    assert.equal(second.status, 201, JSON.stringify(second.body));
    secondId = second.body.Id as string;
    const inactive = await api(
      '/answer-templates',
      'POST',
      {
        Title: 'Inactive integration answer template',
        Description: 'Inactive body',
        IsActive: false,
      },
      adminToken,
    );
    assert.equal(inactive.status, 201, JSON.stringify(inactive.body));
    additionalIds.push(inactive.body.Id as string);
    for (let index = 0; index < 10; index++) {
      const additional = await api(
        '/answer-templates',
        'POST',
        {
          Title: `Additional integration template ${index}`,
          Description: `Additional body ${index}`,
        },
        adminToken,
      );
      assert.equal(additional.status, 201, JSON.stringify(additional.body));
      additionalIds.push(additional.body.Id as string);
    }

    const detail = await api(
      `/answer-templates/${firstId}`,
      'GET',
      undefined,
      adminToken,
    );
    assert.equal(detail.status, 200);
    assert.equal(detail.body.Description, 'First template body');

    const activeSearch = await api(
      '/answer-templates?filter=active&search=Integration%20answer',
      'GET',
      undefined,
      adminToken,
    );
    assert.equal(activeSearch.status, 200);
    assert.ok(
      activeSearch.body.items.some((item: { Id: string }) => item.Id === firstId),
    );
    assert.ok(
      activeSearch.body.items.every((item: { IsActive: boolean }) => item.IsActive),
    );
    const inactiveFilter = await api(
      '/answer-templates?filter=inactive&search=Inactive%20integration',
      'GET',
      undefined,
      adminToken,
    );
    assert.equal(inactiveFilter.status, 200);
    assert.equal(inactiveFilter.body.totalCount, 1);
    assert.equal(inactiveFilter.body.items[0].IsActive, false);

    const exported = await api(
      '/answer-templates/export?filter=inactive&search=Inactive%20integration',
      'GET',
      undefined,
      adminToken,
    );
    assert.equal(exported.status, 200);
    assert.match(
      exported.headers.get('content-type') ?? '',
      /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/,
    );
    assert.match(
      exported.headers.get('content-disposition') ?? '',
      /answer-templates\.xlsx/,
    );

    const page = await api(
      '/answer-templates?skipCount=0&maxResultCount=1&sorting=Title%20asc',
      'GET',
      undefined,
      adminToken,
    );
    assert.equal(page.status, 200, JSON.stringify(page.body));
    assert.equal(page.body.items.length, 1);
    assert.ok(page.body.totalCount >= 2);

    const sorted = await api(
      '/answer-templates?skipCount=0&maxResultCount=1000&sorting=Title%20asc',
      'GET',
      undefined,
      adminToken,
    );
    const orderedIds: string[] = [];
    for (const item of sorted.body.items as { Id: string }[]) {
      if (item.Id === firstId || item.Id === secondId) orderedIds.push(item.Id);
    }
    assert.deepEqual(orderedIds, [secondId, firstId]);

    const list = await api('/answer-templates/to-list', 'GET', undefined, adminToken);
    assert.equal(list.status, 200);
    assert.ok(
      list.body.length >= 12,
      'the ticket composer ToList endpoint returns templates beyond one page',
    );
    assert.equal(
      list.body.some((item: { Id: string }) => item.Id === firstId),
      true,
    );
    const catalogList = await api(
      '/catalogs/answer-templates?skip=0&take=100',
      'GET',
      undefined,
      adminToken,
    );
    assert.equal(catalogList.status, 200, JSON.stringify(catalogList.body));
    assert.equal(
      catalogList.body.items.some((item: { Id: string }) => item.Id === firstId),
      true,
    );
    assert.equal(
      (
        await api(
          '/catalogs/answer-templates?skip=0&take=100',
          'GET',
          undefined,
          tenantToken,
        )
      ).status,
      200,
    );
    assert.equal(
      (await api('/answer-templates/to-list', 'GET', undefined, tenantToken)).status,
      200,
    );

    const patched = await api(
      `/answer-templates/${firstId}`,
      'PATCH',
      { Title: 'Updated answer template' },
      adminToken,
    );
    assert.equal(patched.status, 200);
    assert.equal(patched.body.Title, 'Updated answer template');
    assert.equal(
      patched.body.Description,
      'First template body',
      'PATCH must preserve fields omitted from the request.',
    );
    const legacyPut = await api(
      `/answer-templates/${firstId}`,
      'PUT',
      { Title: 'Updated through legacy PUT', Description: 'Legacy update body' },
      adminToken,
    );
    assert.equal(legacyPut.status, 200);
    assert.equal(legacyPut.body.Description, 'Legacy update body');

    assert.equal(
      (await api(`/answer-templates/${firstId}`, 'GET', undefined, tenantToken)).status,
      403,
    );
    assert.equal(
      (
        await api(
          '/answer-templates',
          'POST',
          { Title: 'Denied', Description: 'Denied' },
          tenantToken,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await api(
          `/answer-templates/${firstId}`,
          'PATCH',
          { Title: 'Denied' },
          tenantToken,
        )
      ).status,
      403,
    );
    assert.equal(
      (await api(`/answer-templates/${firstId}`, 'DELETE', undefined, tenantToken))
        .status,
      403,
    );

    assert.deepEqual(
      (await api(`/answer-templates/${firstId}`, 'DELETE', undefined, adminToken)).body,
      {
        ok: true,
      },
    );
    const repeatedDelete = await api(
      `/answer-templates/${firstId}`,
      'DELETE',
      undefined,
      adminToken,
    );
    assert.equal(
      repeatedDelete.status,
      200,
      'DELETE must remain successful when the template was already removed.',
    );
    assert.deepEqual(repeatedDelete.body, { ok: true });
    assert.equal(
      (await api(`/answer-templates/${firstId}`, 'GET', undefined, adminToken)).status,
      404,
    );
  } finally {
    for (const id of [firstId, secondId, ...additionalIds]) {
      if (id) await api(`/answer-templates/${id}`, 'DELETE', undefined, adminToken);
    }
  }
}

async function verifyReadMarkerDtoParity(
  api: IntegrationApi,
  ticketId: string,
  historyId: string,
  token: string,
) {
  const input = {
    ReadByClientDate: '2026-12-01T10:00:00.000Z',
    ReadBySpecialistDate: '2026-12-01T11:00:00.000Z',
  };
  const expectedTicketClientDate = new Date('2026-12-01T10:00:00').toISOString();
  const expectedTicketSpecialistDate = new Date('2026-12-01T11:00:00').toISOString();
  const expectedHistoryClientDate = input.ReadByClientDate;
  const expectedHistorySpecialistDate = input.ReadBySpecialistDate;
  const ticket = await api(`/tickets/${ticketId}/read`, 'POST', input, token);
  assert.equal(ticket.status, 201, JSON.stringify(ticket.body));
  assert.equal(
    new Date(ticket.body.ReadByClientDate).toISOString(),
    expectedTicketClientDate,
  );
  assert.equal(
    new Date(ticket.body.ReadBySpecialistDate).toISOString(),
    expectedTicketSpecialistDate,
  );
  const history = await api(
    `/tickets/${ticketId}/history/${historyId}/read`,
    'POST',
    input,
    token,
  );
  assert.equal(history.status, 201, JSON.stringify(history.body));
  assert.equal(
    new Date(history.body.ReadByClientDate).toISOString(),
    expectedHistoryClientDate,
  );
  assert.equal(
    new Date(history.body.ReadBySpecialistDate).toISOString(),
    expectedHistorySpecialistDate,
  );
}

test(
  'HTTP authentication and authorization against disposable PostgreSQL with runtime migrations',
  { timeout: 120000 },
  async (t) => {
    const url = process.env.BACKEND_TEST_DATABASE_URL;
    assert.ok(
      url,
      'Use tools/test-local.ps1, or set BACKEND_TEST_DATABASE_URL to an EMPTY backend_test_* database.',
    );
    assert.match(
      new URL(url).pathname,
      /^\/backend_test_[a-z0-9_]+$/,
      'Integration tests refuse non-test database names.',
    );
    process.env.DATABASE_URL = url;
    process.env.CORS_ORIGINS = 'http://localhost:3001';
    const previousTrustedProxies = process.env.TRUSTED_PROXIES;
    process.env.TRUSTED_PROXIES = '127.0.0.1';
    const previousS3Environment = {
      endpoint: process.env.S3_ENDPOINT,
      accessKeyId: process.env.S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
      bucket: process.env.S3_ATTACHMENTS_BUCKET,
      publicBucket: process.env.S3_PUBLIC_BUCKET,
      employeeAvatarBucket: process.env.S3_EMPLOYEE_AVATAR_BUCKET,
      storiesBucket: process.env.S3_STORIES_BUCKET,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE,
    };
    const storedObjects = new Map<string, Buffer>();
    const storedBuckets = new Set<string>();
    let failNextS3PutAfterStore = false;
    let failNextS3Delete = false;
    const s3Server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        const path = new URL(request.url ?? '/', 'http://localhost').pathname;
        const separator = path.indexOf('/', 1);
        const bucket = path.slice(1, separator === -1 ? undefined : separator);
        const key = separator === -1 ? '' : path.slice(separator + 1);
        if (request.method === 'HEAD') {
          const exists = key ? storedObjects.has(path) : storedBuckets.has(bucket);
          response.statusCode = exists ? 200 : 404;
          const object = storedObjects.get(path);
          if (object) response.setHeader('Content-Length', object.length);
          response.end();
          return;
        }
        if (request.method === 'PUT') {
          if (key) storedObjects.set(path, Buffer.concat(chunks));
          else storedBuckets.add(bucket);
          if (failNextS3PutAfterStore) {
            failNextS3PutAfterStore = false;
            response.statusCode = 403;
            response.end();
            return;
          }
        }
        if (request.method === 'DELETE' && failNextS3Delete) {
          failNextS3Delete = false;
          response.statusCode = 403;
          response.end();
          return;
        }
        if (request.method === 'DELETE') storedObjects.delete(path);
        if (request.method === 'GET') {
          const object = storedObjects.get(path);
          response.statusCode = object ? 200 : 404;
          if (object) {
            response.setHeader('Content-Length', object.length);
            response.end(object);
            return;
          }
        } else {
          response.statusCode =
            request.method === 'PUT' || request.method === 'DELETE' ? 200 : 404;
        }
        response.end();
      });
    });
    await new Promise<void>((resolve, reject) => {
      s3Server.once('error', reject);
      s3Server.listen(0, '127.0.0.1', resolve);
    });
    const s3Address = s3Server.address();
    assert.ok(s3Address && typeof s3Address !== 'string');
    process.env.S3_ENDPOINT = `http://127.0.0.1:${s3Address.port}`;
    process.env.S3_ACCESS_KEY_ID = 'integration-test';
    process.env.S3_SECRET_ACCESS_KEY = 'integration-test-secret';
    process.env.S3_ATTACHMENTS_BUCKET = 'ticket-attachments';
    process.env.S3_PUBLIC_BUCKET = 'public-files';
    process.env.S3_EMPLOYEE_AVATAR_BUCKET = 'employee-avatars';
    process.env.S3_STORIES_BUCKET = 'story-images';
    process.env.S3_FORCE_PATH_STYLE = 'true';
    const db = new DatabaseService();
    let app: Awaited<ReturnType<typeof createApp>> | undefined;
    let oidcPort: number | undefined;
    const oidcEnvironment = [
      'OIDC_ISSUER',
      'OIDC_COOKIE_KEY',
      'OIDC_JWKS_JSON',
      'OIDC_SERVER_WEB_CLIENT_SECRET',
      'OIDC_SERVER_PUBLICWEB_CLIENT_SECRET',
      'OIDC_SERVER_WEB_ROOT_URL',
      'OIDC_SERVER_PUBLICWEB_ROOT_URL',
      'OIDC_SERVER_SWAGGER_ROOT_URL',
    ] as const;
    const previousOidcEnvironment = Object.fromEntries(
      oidcEnvironment.map((name) => [name, process.env[name]]),
    );
    try {
      const tables = await db.query(
        "SELECT 1 FROM information_schema.tables WHERE table_schema IN ('public','backend') LIMIT 1",
      );
      assert.equal(
        tables.rowCount,
        0,
        'Integration database must be empty; no existing data is deleted.',
      );
      await db.query(await readFile(resolve('../database/init.sql'), 'utf8'));
      const oldCatalog = await db.query(
        `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
      );
      await migrate(db, resolve('migrations'));
      await migrate(db, resolve('migrations'));
      assert.deepEqual(
        (
          await db.query(
            `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
          )
        ).rows,
        oldCatalog.rows,
      );
      for (const migration of [
        '004_next_runtime.sql',
        '005_runtime_statistics.sql',
        '006_account_recovery.sql',
      ]) {
        await db.query(
          await readFile(resolve('../database/migrations', migration), 'utf8'),
        );
      }
      await t.test(
        'legacy region import dry-run and execute use the PostgreSQL schema',
        async () => {
          const id = randomUUID();
          const title = `Migration integration ${id}`;
          const source = {
            async listRegions() {
              return [{ Id: 1, Title: title, Code: 'migration-test' }];
            },
          };
          const target = createPostgresRegionStore(db);
          const options = {
            createId: () => id,
            logger: { rowFailure: (legacyId: number) => assert.fail(`row ${legacyId}`) },
          };

          try {
            const preview = await migrateLegacyRegions(source, target, {
              ...options,
              dryRun: true,
            });
            assert.deepEqual(preview, {
              sourceCount: 1,
              planned: 1,
              inserted: 0,
              skipped: 0,
              failed: 0,
              dryRun: true,
            });
            assert.equal(
              (await db.query('SELECT 1 FROM public."Regions" WHERE "Id"=$1', [id]))
                .rowCount,
              0,
            );

            const executed = await migrateLegacyRegions(source, target, {
              ...options,
              dryRun: false,
            });
            assert.equal(executed.inserted, 1);
            assert.deepEqual(
              (
                await db.query(
                  'SELECT "Name", "Code" FROM public."Regions" WHERE "Id"=$1',
                  [id],
                )
              ).rows[0],
              { Name: title, Code: 'migration-test' },
            );

            const rerun = await migrateLegacyRegions(source, target, {
              ...options,
              dryRun: false,
            });
            assert.equal(rerun.skipped, 1);
            assert.equal(rerun.inserted, 0);
          } finally {
            await db.query('DELETE FROM public."Regions" WHERE "Id"=$1', [id]);
          }
        },
      );
      await t.test(
        'legacy status and service package phases write their target schemas',
        async () => {
          const statusId = randomUUID();
          const packageId = randomUUID();
          const statusName = `Migration status ${statusId}`;
          const packageName = `Migration package ${packageId}`;
          const logger = {
            rowFailure: (legacyId: number) => assert.fail(`row ${legacyId}`),
          };

          try {
            const status = await migrateLegacyTicketStatuses(
              [
                {
                  Id: 2,
                  Name: statusName,
                  DisplayName: 'Импортирован',
                  IsPublic: true,
                },
              ],
              createPostgresTicketStatusStore(db),
              { dryRun: false, createId: () => statusId, logger },
            );
            assert.equal(status.inserted, 1);
            assert.deepEqual(
              (
                await db.query(
                  'SELECT "Name", "DisplayName", "IsPublic" FROM public."TicketStatuses" WHERE "Id"=$1',
                  [statusId],
                )
              ).rows[0],
              { Name: statusName, DisplayName: 'Импортирован', IsPublic: true },
            );

            const servicePackage = await migrateLegacyServicePackages(
              [{ Id: 42, Name: packageName }],
              createPostgresServicePackageStore(db),
              { dryRun: false, createId: () => packageId, logger },
            );
            assert.equal(servicePackage.inserted, 1);
            assert.deepEqual(
              (
                await db.query(
                  'SELECT "Name" FROM public."ServicePackages" WHERE "Id"=$1',
                  [packageId],
                )
              ).rows[0],
              { Name: packageName },
            );
          } finally {
            await db.query('DELETE FROM public."TicketStatuses" WHERE "Id"=$1', [
              statusId,
            ]);
            await db.query('DELETE FROM public."ServicePackages" WHERE "Id"=$1', [
              packageId,
            ]);
          }
        },
      );
      await t.test('legacy New ticket type phase inserts the fixed ID once', async () => {
        const store = createPostgresTicketTypeStore(db);
        try {
          await db.query('DELETE FROM public."TicketTypes" WHERE "Id"=$1', [
            LEGACY_NEW_TICKET_TYPE_ID,
          ]);
          const preview = await ensureLegacyNewTicketType(store, true);
          assert.equal(preview.planned, 1);
          assert.equal(preview.inserted, 0);
          assert.equal(
            (
              await db.query('SELECT 1 FROM public."TicketTypes" WHERE "Id"=$1', [
                LEGACY_NEW_TICKET_TYPE_ID,
              ])
            ).rowCount,
            0,
          );

          const inserted = await ensureLegacyNewTicketType(store, false);
          assert.equal(inserted.inserted, 1);
          assert.deepEqual(
            (
              await db.query(
                'SELECT "Id", "Name" FROM public."TicketTypes" WHERE "Id"=$1',
                [LEGACY_NEW_TICKET_TYPE_ID],
              )
            ).rows[0],
            { Id: LEGACY_NEW_TICKET_TYPE_ID, Name: 'New' },
          );

          const rerun = await ensureLegacyNewTicketType(store, false);
          assert.equal(rerun.skipped, 1);
        } finally {
          await db.query('DELETE FROM public."TicketTypes" WHERE "Id"=$1', [
            LEGACY_NEW_TICKET_TYPE_ID,
          ]);
        }
      });
      await t.test(
        'legacy ticket phase writes ticket fields, skips reruns and repairs identity sequence',
        async () => {
          const ticketId = 1_900_000_000 + Math.floor(Math.random() * 10_000);
          const statusId = randomUUID();
          const statusName = `Migration ticket status ${statusId}`;
          const previousSequence = (
            await db.query('SELECT last_value, is_called FROM public."Tickets_Id_seq"')
          ).rows[0] as { last_value: string; is_called: boolean };
          const sourceRow = {
            Id: ticketId,
            Subject: 'Legacy subject',
            Body: 'Legacy body',
            Created: new Date('2020-01-02T03:04:05Z'),
            Updated: new Date('2020-02-03T04:05:06Z'),
            DueDate: new Date('2020-03-04T05:06:07Z'),
            Rating: 4.5,
            StatusName: statusName,
            AuthorUserName: null,
            AuthorEmail: null,
            AssignedUserName: null,
            AssignedEmail: null,
          };
          const source: LegacyTicketSource = {
            async listTicketBatch(afterId, batchSize) {
              return sourceRow.Id > afterId ? [sourceRow].slice(0, batchSize) : [];
            },
            async getMaximumTicketId() {
              return ticketId;
            },
          };
          const target = createPostgresTicketStore(db);

          try {
            await db.query(
              'INSERT INTO public."TicketTypes" ("Id", "Name") VALUES ($1, $2) ON CONFLICT ("Id") DO NOTHING',
              [LEGACY_NEW_TICKET_TYPE_ID, 'New'],
            );
            await db.query(
              'INSERT INTO public."TicketStatuses" ("Id", "Name", "DisplayName", "IsPublic") VALUES ($1, $2, $3, false)',
              [statusId, statusName, statusName],
            );
            const preview = await migrateLegacyTickets(source, target, {
              dryRun: true,
              batchSize: 1,
            });
            assert.equal(preview.planned, 1);
            assert.equal(preview.inserted, 0);
            assert.equal(preview.nextSequenceId, ticketId + 1);
            assert.equal(
              (await db.query('SELECT 1 FROM public."Tickets" WHERE "Id"=$1', [ticketId]))
                .rowCount,
              0,
            );

            const executed = await migrateLegacyTickets(source, target, {
              dryRun: false,
              batchSize: 1,
            });
            assert.equal(executed.inserted, 1);
            const ticket = await db.query(
              `SELECT "Subject", "Description", "AttachmentsCount", "TicketTypeId",
                      "TicketStatusId", "CreationTime", "LastModificationTime", "DueDate",
                      "Rating", "CreatorId", "CustomerUserProfileId", "ResponsibleId"
               FROM public."Tickets" WHERE "Id"=$1`,
              [ticketId],
            );
            assert.deepEqual(ticket.rows[0], {
              Subject: 'Legacy subject',
              Description: 'Legacy body',
              AttachmentsCount: 0,
              TicketTypeId: LEGACY_NEW_TICKET_TYPE_ID,
              TicketStatusId: statusId,
              CreationTime: sourceRow.Created,
              LastModificationTime: sourceRow.Updated,
              DueDate: sourceRow.DueDate,
              Rating: 4.5,
              CreatorId: null,
              CustomerUserProfileId: null,
              ResponsibleId: null,
            });
            assert.equal(
              (await db.query('SELECT nextval(\'public."Tickets_Id_seq"\') AS "Id"'))
                .rows[0]?.Id,
              String(ticketId + 1),
            );
            const rerun = await migrateLegacyTickets(source, target, {
              dryRun: false,
              batchSize: 1,
            });
            assert.equal(rerun.skipped, 1);
            assert.equal(rerun.inserted, 0);
          } finally {
            await db.query('DELETE FROM public."Tickets" WHERE "Id"=$1', [ticketId]);
            await db.query('DELETE FROM public."TicketStatuses" WHERE "Id"=$1', [
              statusId,
            ]);
            await db.query('SELECT setval(\'public."Tickets_Id_seq"\', $1, $2)', [
              previousSequence.last_value,
              previousSequence.is_called,
            ]);
          }
        },
      );
      await t.test(
        'legacy contract phase creates contract and service package relation atomically',
        async () => {
          const tenantId = randomUUID();
          const packageId = randomUUID();
          const statusId = randomUUID();
          const contractId = randomUUID();
          const displayName = `Migration contract tenant ${tenantId}`;
          const address = `Migration address ${tenantId}`;
          const packageName = `Migration service package ${packageId}`;
          const startDate = new Date('2022-05-01T00:00:00Z');
          const finishDate = new Date('2024-05-01T00:00:00Z');
          const created = new Date('2022-04-15T00:00:00Z');
          const statusCode = 'complete';
          const sourceRow = {
            Id: 951,
            ContractEnd: finishDate,
            ContractNumber: 'LEGACY-951',
            ContractStart: startDate,
            IsActive: false,
            ContractCreated: created,
            NotSigned: false,
            VendorDisplayName: displayName,
            VendorAddress: address,
            ServicePackageName: packageName,
          };
          const source: LegacyContractSource = {
            async listContracts() {
              return [sourceRow];
            },
          };
          const target = createPostgresContractStore(db);

          try {
            await db.query(
              `INSERT INTO public."TenantProfiles"
                ("Id", "ShortName", "LongName", "DisplayName", "Address",
                 "ConcurrencyStamp", "CreationTime")
               VALUES ($1, 'Migration', 'Migration company', $2, $3, $4, NOW())`,
              [tenantId, displayName, address, randomUUID()],
            );
            await db.query(
              'INSERT INTO public."ServicePackages" ("Id", "Name", "Style") VALUES ($1, $2, NULL)',
              [packageId, packageName],
            );
            await db.query(
              'INSERT INTO public."ContractStatuses" ("Id", "Title", "Code") VALUES ($1, $2, $3)',
              [statusId, 'Выполнен', statusCode],
            );

            const preview = await migrateLegacyContracts(source, target, {
              dryRun: true,
              createId: randomUUID,
              now: () => new Date('2025-01-01T00:00:00Z'),
            });
            assert.equal(preview.planned, 1);
            assert.equal(
              (
                await db.query('SELECT 1 FROM public."Contracts" WHERE "Id"=$1', [
                  contractId,
                ])
              ).rowCount,
              0,
            );

            const executed = await migrateLegacyContracts(source, target, {
              dryRun: false,
              createId: () => contractId,
              now: () => new Date('2025-01-01T00:00:00Z'),
            });
            assert.equal(executed.inserted, 1);
            assert.deepEqual(
              (
                await db.query(
                  `SELECT "Name", "ContractStartDate", "ContractFinishDate", "CreationTime",
                          "TenantId", "StatusId", "IsArchive", "IsDraft"
                   FROM public."Contracts" WHERE "Id"=$1`,
                  [contractId],
                )
              ).rows[0],
              {
                Name: 'LEGACY-951',
                ContractStartDate: startDate,
                ContractFinishDate: finishDate,
                CreationTime: created,
                TenantId: tenantId,
                StatusId: statusId,
                IsArchive: true,
                IsDraft: false,
              },
            );
            assert.ok(
              (
                await db.query(
                  'SELECT "ServicePackagesData" FROM public."Contracts" WHERE "Id"=$1',
                  [contractId],
                )
              ).rows[0]?.ServicePackagesData,
            );
            assert.ok(
              (
                await db.query(
                  'SELECT "ServicePackagesData" FROM public."TenantProfiles" WHERE "Id"=$1',
                  [tenantId],
                )
              ).rows[0]?.ServicePackagesData,
            );
            assert.deepEqual(
              (
                await db.query(
                  `SELECT "ServicePackageId", "ContractStartDate", "ContractFinishDate"
                   FROM public."ContractServicePackages" WHERE "ContractId"=$1`,
                  [contractId],
                )
              ).rows[0],
              {
                ServicePackageId: packageId,
                ContractStartDate: startDate,
                ContractFinishDate: finishDate,
              },
            );
            assert.equal(
              (
                await db.query(
                  'SELECT "Code" FROM public."ContractStatuses" WHERE "Id"=$1',
                  [statusId],
                )
              ).rows[0]?.Code,
              statusCode,
            );
            const rerun = await migrateLegacyContracts(source, target, {
              dryRun: false,
              createId: randomUUID,
              now: () => new Date('2025-01-01T00:00:00Z'),
            });
            assert.equal(rerun.skipped, 1);
            assert.equal(rerun.inserted, 0);
          } finally {
            await db.query('DELETE FROM public."Contracts" WHERE "Id"=$1', [contractId]);
            await db.query('DELETE FROM public."ContractStatuses" WHERE "Id"=$1', [
              statusId,
            ]);
            await db.query('DELETE FROM public."ServicePackages" WHERE "Id"=$1', [
              packageId,
            ]);
            await db.query('DELETE FROM public."TenantProfiles" WHERE "Id"=$1', [
              tenantId,
            ]);
          }
        },
      );
      await t.test(
        'legacy file phase transfers metadata, original-name fallback and rerun skip',
        async () => {
          const fileId = randomUUID();
          const created = new Date('2021-06-07T08:09:10Z');
          const fileName = `migration-file-${fileId}.bin`;
          const sourceRow = {
            Id: 62,
            AuthorUserName: null,
            AuthorEmail: null,
            Created: created,
            DisplayName: 'Архив от 07.06.2021',
            FileName: fileName,
            MediaType: 'application/zip',
            Size: 12345,
            OriginalFileName: null,
          };
          const source: LegacyMediaFileSource = {
            async listMediaFiles() {
              return [sourceRow];
            },
          };
          const target = createPostgresUploadedFileStore(db);

          try {
            const preview = await migrateLegacyMediaFiles(source, target, {
              dryRun: true,
              createId: randomUUID,
            });
            assert.equal(preview.planned, 1);
            assert.equal(preview.inserted, 0);
            assert.equal(
              (
                await db.query(
                  'SELECT 1 FROM public."UploadedFiles" WHERE "FileName"=$1',
                  [fileName],
                )
              ).rowCount,
              0,
            );

            const executed = await migrateLegacyMediaFiles(source, target, {
              dryRun: false,
              createId: () => fileId,
            });
            assert.equal(executed.inserted, 1);
            assert.deepEqual(
              (
                await db.query(
                  `SELECT "Title", "FileName", "ContentType", "SizeInBytes", "CreationTime",
                          "CreatorId", "OriginalFileName", "StorageProvider"
                   FROM public."UploadedFiles" WHERE "Id"=$1`,
                  [fileId],
                )
              ).rows[0],
              {
                Title: 'Архив от 07.06.2021',
                FileName: fileName,
                ContentType: 'application/zip',
                SizeInBytes: '12345',
                CreationTime: created,
                CreatorId: null,
                OriginalFileName: 'Архив',
                StorageProvider: null,
              },
            );
            const rerun = await migrateLegacyMediaFiles(source, target, {
              dryRun: false,
              createId: randomUUID,
            });
            assert.equal(rerun.skipped, 1);
            assert.equal(rerun.inserted, 0);
          } finally {
            await db.query('DELETE FROM public."UploadedFiles" WHERE "Id"=$1', [fileId]);
          }
        },
      );
      await t.test(
        'legacy ticket attachment phase links the file and increments AttachmentsCount once',
        async () => {
          const ticketId = 1_800_000_000 + Math.floor(Math.random() * 10_000);
          const fileId = randomUUID();
          const statusId = randomUUID();
          const statusName = `Migration attachment status ${statusId}`;
          const fileName = `migration-attachment-${fileId}.bin`;
          const created = new Date('2022-02-03T04:05:06Z');
          const sourceRow = {
            Id: 734,
            TicketId: ticketId,
            MediaCreated: created,
            MediaFileName: fileName,
          };
          const source: LegacyTicketAttachmentSource = {
            async listAttachmentBatch(afterId, batchSize) {
              return sourceRow.Id > afterId ? [sourceRow].slice(0, batchSize) : [];
            },
          };
          const target = createPostgresTicketAttachmentStore(db);

          try {
            await db.query(
              'INSERT INTO public."TicketTypes" ("Id", "Name") VALUES ($1, $2) ON CONFLICT ("Id") DO NOTHING',
              [LEGACY_NEW_TICKET_TYPE_ID, 'New'],
            );
            await db.query(
              'INSERT INTO public."TicketStatuses" ("Id", "Name", "DisplayName", "IsPublic") VALUES ($1, $2, $3, false)',
              [statusId, statusName, statusName],
            );
            await db.query(
              `INSERT INTO public."Tickets"
                ("Id", "Subject", "Description", "AttachmentsCount", "TicketTypeId",
                 "TicketStatusId", "CreationTime", "DueDate")
               VALUES ($1, 'Attachment test', '', 0, $2, $3, $4, $4)`,
              [ticketId, LEGACY_NEW_TICKET_TYPE_ID, statusId, created],
            );
            await db.query(
              `INSERT INTO public."UploadedFiles"
                ("Id", "FileName", "CreationTime", "SizeInBytes")
               VALUES ($1, $2, $3, 10)`,
              [fileId, fileName, created],
            );

            const preview = await migrateLegacyTicketAttachments(source, target, {
              dryRun: true,
              batchSize: 1,
            });
            assert.equal(preview.planned, 1);
            assert.equal(preview.inserted, 0);
            assert.equal(
              (
                await db.query(
                  'SELECT "AttachmentsCount" FROM public."Tickets" WHERE "Id"=$1',
                  [ticketId],
                )
              ).rows[0]?.AttachmentsCount,
              0,
            );

            const executed = await migrateLegacyTicketAttachments(source, target, {
              dryRun: false,
              batchSize: 1,
            });
            assert.equal(executed.inserted, 1);
            assert.equal(
              (
                await db.query(
                  'SELECT "AttachmentsCount" FROM public."Tickets" WHERE "Id"=$1',
                  [ticketId],
                )
              ).rows[0]?.AttachmentsCount,
              1,
            );
            assert.equal(
              (
                await db.query(
                  'SELECT 1 FROM public."TicketAttachments" WHERE "TicketId"=$1 AND "UploadedFileId"=$2',
                  [ticketId, fileId],
                )
              ).rowCount,
              1,
            );
            const rerun = await migrateLegacyTicketAttachments(source, target, {
              dryRun: false,
              batchSize: 1,
            });
            assert.equal(rerun.skipped, 1);
            assert.equal(rerun.inserted, 0);
            assert.equal(
              (
                await db.query(
                  'SELECT "AttachmentsCount" FROM public."Tickets" WHERE "Id"=$1',
                  [ticketId],
                )
              ).rows[0]?.AttachmentsCount,
              1,
            );
          } finally {
            await db.query('DELETE FROM public."Tickets" WHERE "Id"=$1', [ticketId]);
            await db.query('DELETE FROM public."UploadedFiles" WHERE "Id"=$1', [fileId]);
            await db.query('DELETE FROM public."TicketStatuses" WHERE "Id"=$1', [
              statusId,
            ]);
            await db.query('DELETE FROM public."TicketTypes" WHERE "Id"=$1', [
              LEGACY_NEW_TICKET_TYPE_ID,
            ]);
          }
        },
      );
      await t.test(
        'legacy ticket history phase preserves status, creator type and timestamp',
        async () => {
          const ticketId = 1_700_000_000 + Math.floor(Math.random() * 10_000);
          const statusId = randomUUID();
          const statusName = `Migration history status ${statusId}`;
          const historyId = randomUUID();
          const created = new Date('2020-06-07T08:09:10Z');
          const sourceRow = {
            Id: 5001,
            AuthorUserName: null,
            AuthorEmail: null,
            Comment: 'Legacy message',
            Created: created,
            StatusName: statusName,
            TicketId: ticketId,
            IsCustomerMessage: true,
          };
          const source: LegacyTicketHistorySource = {
            async listHistoryBatch(afterId, batchSize) {
              return sourceRow.Id > afterId ? [sourceRow].slice(0, batchSize) : [];
            },
          };
          const target = createPostgresTicketHistoryStore(db);

          try {
            await db.query(
              'INSERT INTO public."TicketTypes" ("Id", "Name") VALUES ($1, $2) ON CONFLICT ("Id") DO NOTHING',
              [LEGACY_NEW_TICKET_TYPE_ID, 'New'],
            );
            await db.query(
              'INSERT INTO public."TicketStatuses" ("Id", "Name", "DisplayName", "IsPublic") VALUES ($1, $2, $3, false)',
              [statusId, statusName, statusName],
            );
            await db.query(
              `INSERT INTO public."Tickets"
                ("Id", "Subject", "Description", "AttachmentsCount", "TicketTypeId",
                 "TicketStatusId", "CreationTime", "DueDate")
               VALUES ($1, 'History test', '', 0, $2, $3, $4, $4)`,
              [ticketId, LEGACY_NEW_TICKET_TYPE_ID, statusId, created],
            );

            const preview = await migrateLegacyTicketHistory(source, target, {
              dryRun: true,
              createId: randomUUID,
              batchSize: 1,
            });
            assert.equal(preview.planned, 1);
            assert.equal(preview.inserted, 0);
            assert.equal(
              (
                await db.query(
                  'SELECT 1 FROM public."TicketHistory" WHERE "Description"=$1',
                  ['Legacy message'],
                )
              ).rowCount,
              0,
            );

            const executed = await migrateLegacyTicketHistory(source, target, {
              dryRun: false,
              createId: () => historyId,
              batchSize: 1,
            });
            assert.equal(executed.inserted, 1);
            assert.deepEqual(
              (
                await db.query(
                  `SELECT "Description", "TicketId", "CreationTime", "CreatorId",
                          "TicketStatusId", "Type", "IsInternal"
                   FROM public."TicketHistory" WHERE "Id"=$1`,
                  [historyId],
                )
              ).rows[0],
              {
                Description: 'Legacy message',
                TicketId: String(ticketId),
                CreationTime: created,
                CreatorId: null,
                TicketStatusId: statusId,
                Type: 0,
                IsInternal: false,
              },
            );
            const rerun = await migrateLegacyTicketHistory(source, target, {
              dryRun: false,
              createId: randomUUID,
              batchSize: 1,
            });
            assert.equal(rerun.skipped, 1);
            assert.equal(rerun.inserted, 0);
          } finally {
            await db.query('DELETE FROM public."TicketHistory" WHERE "Id"=$1', [
              historyId,
            ]);
            await db.query('DELETE FROM public."Tickets" WHERE "Id"=$1', [ticketId]);
            await db.query('DELETE FROM public."TicketStatuses" WHERE "Id"=$1', [
              statusId,
            ]);
            await db.query('DELETE FROM public."TicketTypes" WHERE "Id"=$1', [
              LEGACY_NEW_TICKET_TYPE_ID,
            ]);
          }
        },
      );
      await t.test(
        'legacy ticket history attachment phase matches file metadata and links once',
        async () => {
          const ticketId = 1_600_000_000 + Math.floor(Math.random() * 10_000);
          const statusId = randomUUID();
          const statusName = `Migration history attachment status ${statusId}`;
          const historyId = randomUUID();
          const fileId = randomUUID();
          const description = `History attachment ${historyId}`;
          const created = new Date('2020-07-08T09:10:11Z');
          const fileName = `history-attachment-${fileId}.bin`;
          const sourceRow = {
            Id: 941,
            Size: 42,
            Created: created,
            TicketId: ticketId,
            Comment: description,
          };
          const source: LegacyTicketHistoryAttachmentSource = {
            async listHistoryAttachmentBatch(afterId, batchSize) {
              return sourceRow.Id > afterId ? [sourceRow].slice(0, batchSize) : [];
            },
          };
          const target = createPostgresTicketHistoryAttachmentStore(db);

          try {
            await db.query(
              'INSERT INTO public."TicketTypes" ("Id", "Name") VALUES ($1, $2) ON CONFLICT ("Id") DO NOTHING',
              [LEGACY_NEW_TICKET_TYPE_ID, 'New'],
            );
            await db.query(
              'INSERT INTO public."TicketStatuses" ("Id", "Name", "DisplayName", "IsPublic") VALUES ($1, $2, $3, false)',
              [statusId, statusName, statusName],
            );
            await db.query(
              `INSERT INTO public."Tickets"
                ("Id", "Subject", "Description", "AttachmentsCount", "TicketTypeId",
                 "TicketStatusId", "CreationTime", "DueDate")
               VALUES ($1, 'History attachment test', '', 0, $2, $3, $4, $4)`,
              [ticketId, LEGACY_NEW_TICKET_TYPE_ID, statusId, created],
            );
            await db.query(
              `INSERT INTO public."TicketHistory"
                ("Id", "Description", "TicketId", "CreationTime", "TicketStatusId", "Type")
               VALUES ($1, $2, $3, $4, $5, 0)`,
              [historyId, description, ticketId, created, statusId],
            );
            await db.query(
              `INSERT INTO public."UploadedFiles"
                ("Id", "FileName", "CreationTime", "SizeInBytes")
               VALUES ($1, $2, $3, 42)`,
              [fileId, fileName, new Date('2020-07-08T09:10:59Z')],
            );

            const preview = await migrateLegacyTicketHistoryAttachments(source, target, {
              dryRun: true,
              batchSize: 1,
            });
            assert.equal(preview.planned, 1);
            assert.equal(preview.inserted, 0);

            const executed = await migrateLegacyTicketHistoryAttachments(source, target, {
              dryRun: false,
              batchSize: 1,
            });
            assert.equal(executed.inserted, 1);
            assert.equal(
              (
                await db.query(
                  'SELECT 1 FROM public."TicketHistoryAttachments" WHERE "TicketHistoryId"=$1 AND "UploadedFileId"=$2',
                  [historyId, fileId],
                )
              ).rowCount,
              1,
            );
            const rerun = await migrateLegacyTicketHistoryAttachments(source, target, {
              dryRun: false,
              batchSize: 1,
            });
            assert.equal(rerun.skipped, 1);
            assert.equal(rerun.inserted, 0);
          } finally {
            await db.query('DELETE FROM public."TicketHistory" WHERE "Id"=$1', [
              historyId,
            ]);
            await db.query('DELETE FROM public."Tickets" WHERE "Id"=$1', [ticketId]);
            await db.query('DELETE FROM public."UploadedFiles" WHERE "Id"=$1', [fileId]);
            await db.query('DELETE FROM public."TicketStatuses" WHERE "Id"=$1', [
              statusId,
            ]);
            await db.query('DELETE FROM public."TicketTypes" WHERE "Id"=$1', [
              LEGACY_NEW_TICKET_TYPE_ID,
            ]);
          }
        },
      );
      await t.test(
        'legacy contract status phase preserves target rows and skips by code',
        async () => {
          const target = createPostgresContractStatusStore(db);
          const initialCodes = new Set(await target.listCodes());
          const codes = ['in progress', 'cancel', 'complete', 'draft'];
          const missingCodes = codes.filter((code) => !initialCodes.has(code));

          try {
            const preview = await migrateLegacyContractStatuses(target, {
              dryRun: true,
              createId: randomUUID,
            });
            assert.equal(preview.planned, missingCodes.length);
            assert.equal(preview.inserted, 0);

            const inserted = await migrateLegacyContractStatuses(target, {
              dryRun: false,
              createId: randomUUID,
            });
            assert.equal(inserted.inserted, missingCodes.length);
            assert.equal(inserted.skipped, 4 - missingCodes.length);
            const rows = await db.query(
              'SELECT "Title", "Code", "TenantId" FROM public."ContractStatuses" WHERE "Code" = ANY($1)',
              [codes],
            );
            assert.equal(rows.rows.length, 4);
            assert.ok(rows.rows.every((row) => row.TenantId === null));

            const rerun = await migrateLegacyContractStatuses(target, {
              dryRun: false,
              createId: randomUUID,
            });
            assert.equal(rerun.skipped, 4);
            assert.equal(rerun.inserted, 0);
          } finally {
            if (missingCodes.length) {
              await db.query(
                'DELETE FROM public."ContractStatuses" WHERE "Code" = ANY($1)',
                [missingCodes],
              );
            }
          }
        },
      );
      await t.test(
        'legacy tenant phase creates connected tenant identity and profiles',
        async () => {
          const sourceVendorId = Math.floor(Math.random() * 1_000_000_000) + 1;
          const tenantName = `CUSTOMER_${sourceVendorId}`;
          const regionId = randomUUID();
          const regionName = `Migration region ${regionId}`;
          const userName = `migration-${randomUUID()}`;
          const email = `${userName}@example.test`;
          const sourceData: LegacyTenantSource = {
            async listVendors() {
              return [
                {
                  Id: sourceVendorId,
                  DisplayName: 'Импортированная компания',
                  Address: 'Москва',
                  ContactEmail: `contact-${email}`,
                  Description: 'Описание из старой базы',
                  DirectorEmail: email,
                  DirectorFullName: 'Иванов Иван Иванович',
                  DirectorPhone: '+7 999 123 45 67, добавочный 10',
                  Innnumber: '7700000001',
                  IsActive: true,
                  Kppnumber: '770001001',
                  OfficialName: 'Полное имя компании',
                  ShortName: 'Импорт',
                  SiteUrl: 'нет',
                  CommentNotes: 'Комментарий',
                  RegionTitle: regionName,
                  DirectorLogin: userName,
                  ContractOwner: 'Владелец',
                },
              ];
            },
            async listTenantProfileUsers() {
              return [
                {
                  UserName: userName,
                  PasswordHash: 'legacy-password-hash',
                  PhoneNumberConfirmed: true,
                  Created: new Date('2019-03-04T05:06:07Z'),
                  Updated: new Date('2020-04-05T06:07:08Z'),
                  DateOfBirth: new Date('1980-01-02T00:00:00Z'),
                  JobPost: 'Директор',
                },
              ];
            },
            async listAspNetUsers() {
              return [];
            },
          };
          const target = createPostgresTenantStore(db);

          try {
            await createPostgresRegionStore(db).insert(regionId, regionName, 'test');
            const result = await migrateLegacyTenants(sourceData, target, {
              dryRun: false,
              createId: randomUUID,
              logger: { rowFailure: (id, error) => assert.fail(`row ${id}: ${error}`) },
            });
            assert.equal(result.inserted, 1);

            const tenant = await db.query(
              'SELECT "Id", "Name" FROM public."AbpTenants" WHERE "Name"=$1',
              [tenantName],
            );
            assert.equal(tenant.rows.length, 1);
            const tenantRow = tenant.rows[0];
            assert.ok(tenantRow);
            const tenantId = tenantRow.Id as string;
            const user = await db.query(
              'SELECT "Id", "UserName", "NormalizedUserName", "Email", "PasswordHash", "PhoneNumber", "PhoneNumberConfirmed", "IsActive" FROM public."AbpUsers" WHERE "TenantId"=$1',
              [tenantId],
            );
            assert.equal(user.rows.length, 1);
            const userRow = user.rows[0];
            assert.ok(userRow);
            assert.equal(userRow.UserName, userName);
            assert.equal(userRow.NormalizedUserName, userName.toUpperCase());
            assert.equal(userRow.Email, email);
            assert.equal(userRow.PasswordHash, 'legacy-password-hash');
            assert.equal(userRow.PhoneNumber, null);
            assert.equal(userRow.PhoneNumberConfirmed, true);
            const role = await db.query(
              `SELECT r."Name", ur."UserId"
             FROM public."AbpRoles" r
             JOIN public."AbpUserRoles" ur ON ur."RoleId"=r."Id"
             WHERE r."TenantId"=$1`,
              [tenantId],
            );
            assert.deepEqual(role.rows[0], { Name: 'admin', UserId: userRow.Id });
            const organization = await db.query(
              'SELECT "ShortName", "LongName", "Address", "CommentNotes", "Description", "DisplayName", "INNNumber", "IsActive", "KPPNumber", "SiteUrl", "ContactUserProfileId", "RegionId" FROM public."TenantProfiles" WHERE "Id"=$1',
              [tenantId],
            );
            const organizationRow = organization.rows[0];
            assert.ok(organizationRow);
            assert.equal(organizationRow.ShortName, 'Импорт');
            assert.equal(organizationRow.LongName, 'Полное имя компании');
            assert.equal(organizationRow.Address, 'Москва');
            assert.equal(organizationRow.CommentNotes, 'Комментарий');
            assert.equal(organizationRow.Description, 'Описание из старой базы');
            assert.equal(organizationRow.DisplayName, 'Импортированная компания');
            assert.equal(organizationRow.INNNumber, '7700000001');
            assert.equal(organizationRow.IsActive, true);
            assert.equal(organizationRow.KPPNumber, '770001001');
            assert.equal(organizationRow.SiteUrl, null);
            assert.equal(organizationRow.RegionId, regionId);
            assert.ok(organizationRow.ContactUserProfileId);
            const profiles = await db.query(
              'SELECT "Id", "IdentityUserId", "TenantId", "LastName", "JobPost", "Note", "Country", "Email" FROM public."CustomerUserProfiles" WHERE "IdentityUserId"=$1 ORDER BY "TenantId" NULLS FIRST',
              [userRow.Id],
            );
            assert.equal(profiles.rows.length, 2);
            const contactProfile = profiles.rows[0];
            const adminProfile = profiles.rows[1];
            assert.ok(contactProfile);
            assert.ok(adminProfile);
            assert.equal(contactProfile.LastName, 'Владелец');
            assert.equal(contactProfile.Email, `contact-${email}`);
            assert.equal(contactProfile.Country, null);
            assert.equal(adminProfile.TenantId, tenantId);
            assert.equal(adminProfile.JobPost, 'Директор');
            assert.equal(adminProfile.Note, '+7 999 123 45 67, добавочный 10');
            assert.equal(adminProfile.Country, 'Россия');
            assert.equal(adminProfile.Email, null);
          } finally {
            const tenant = await db.query(
              'SELECT "Id" FROM public."AbpTenants" WHERE "Name"=$1',
              [tenantName],
            );
            if (tenant.rows[0]) {
              const tenantId = tenant.rows[0].Id;
              const organization = await db.query(
                'SELECT "ContactUserProfileId" FROM public."TenantProfiles" WHERE "Id"=$1',
                [tenantId],
              );
              await db.query(
                'DELETE FROM public."CustomerUserProfiles" WHERE "TenantId"=$1',
                [tenantId],
              );
              await db.query('DELETE FROM public."TenantProfiles" WHERE "Id"=$1', [
                tenantId,
              ]);
              if (organization.rows[0]?.ContactUserProfileId) {
                await db.query(
                  'DELETE FROM public."CustomerUserProfiles" WHERE "Id"=$1',
                  [organization.rows[0].ContactUserProfileId],
                );
              }
              await db.query('DELETE FROM public."AbpUserRoles" WHERE "TenantId"=$1', [
                tenantId,
              ]);
              await db.query('DELETE FROM public."AbpRoles" WHERE "TenantId"=$1', [
                tenantId,
              ]);
              await db.query('DELETE FROM public."AbpUsers" WHERE "TenantId"=$1', [
                tenantId,
              ]);
              await db.query('DELETE FROM public."AbpTenants" WHERE "Id"=$1', [tenantId]);
            }
            await db.query('DELETE FROM public."Regions" WHERE "Id"=$1', [regionId]);
          }
        },
      );
      await t.test(
        'legacy customer profile phase creates imported identity and customer profile',
        async () => {
          const tenantId = randomUUID();
          const regionId = randomUUID();
          const tenantName = `Migration customer ${tenantId}`;
          const regionName = `Migration customer region ${regionId}`;
          const userName = `migration-customer-${randomUUID()}`;
          const email = `old-${userName}@example.test`;
          const sourceData: LegacyCustomerProfileSource = {
            async listCustomerProfiles() {
              return [
                {
                  Id: 522,
                  UserName: userName,
                  UserEmail: email,
                  PasswordHash: 'legacy-customer-hash',
                  FirstName: 'Иван',
                  LastName: 'Иванов',
                  MiddleName: 'Иванович',
                  EmailConfirmed: true,
                  PhoneNumber: '+7 999 123 45 67, добавочный 10',
                  PhoneNumberConfirmed: true,
                  VendorId: 72,
                  VendorAddress: 'Москва',
                  VendorInnnumber: '7700000001',
                  JobPost: 'Менеджер',
                  Created: new Date('2019-03-04T05:06:07Z'),
                  Updated: new Date('2020-04-05T06:07:08Z'),
                  DateOfBirth: new Date('1980-01-02T00:00:00Z'),
                },
              ];
            },
          };
          const target = createPostgresCustomerProfileStore(db);

          try {
            await createPostgresRegionStore(db).insert(regionId, regionName, 'test');
            await db.query(
              'INSERT INTO public."AbpTenants" ("Id", "Name", "ConcurrencyStamp", "CreationTime") VALUES ($1, $2, $3, NOW())',
              [tenantId, tenantName, randomUUID()],
            );
            await db.query(
              'INSERT INTO public."TenantProfiles" ("Id", "ShortName", "LongName", "Address", "INNNumber", "RegionId", "ConcurrencyStamp", "CreationTime") VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())',
              [
                tenantId,
                'Test',
                'Test organization',
                'Москва',
                '7700000001',
                regionId,
                randomUUID(),
              ],
            );

            const result = await migrateLegacyCustomerProfiles(sourceData, target, {
              dryRun: false,
              createId: randomUUID,
            });
            assert.equal(result.inserted, 1);

            const user = await db.query(
              'SELECT "Id", "UserName", "Email", "EmailConfirmed", "PasswordHash", "PhoneNumber", "PhoneNumberConfirmed", "Name", "Surname", "TenantId" FROM public."AbpUsers" WHERE "UserName"=$1',
              [userName],
            );
            assert.equal(user.rows.length, 1);
            const userRow = user.rows[0];
            assert.ok(userRow);
            assert.equal(userRow.Email, `${userName}@kv.system`);
            assert.equal(userRow.EmailConfirmed, true);
            assert.equal(userRow.PasswordHash, 'legacy-customer-hash');
            assert.equal(userRow.PhoneNumber, null);
            assert.equal(userRow.PhoneNumberConfirmed, true);
            assert.equal(userRow.Name, 'Иван');
            assert.equal(userRow.Surname, 'Иванов');
            assert.equal(userRow.TenantId, tenantId);

            const customer = await db.query(
              'SELECT "FirstName", "LastName", "MiddleName", "Country", "TenantId", "DateOfBirthDay", "JobPost", "Note", "Email" FROM public."CustomerUserProfiles" WHERE "IdentityUserId"=$1',
              [userRow.Id],
            );
            assert.deepEqual(customer.rows[0], {
              FirstName: 'Иван',
              LastName: 'Иванов',
              MiddleName: 'Иванович',
              Country: 'Россия',
              TenantId: tenantId,
              DateOfBirthDay: new Date('1980-01-02T00:00:00.000Z'),
              JobPost: 'Менеджер',
              Note: '+7 999 123 45 67, добавочный 10',
              Email: email,
            });
          } finally {
            await db.query(
              'DELETE FROM public."CustomerUserProfiles" WHERE "TenantId"=$1',
              [tenantId],
            );
            await db.query('DELETE FROM public."AbpUsers" WHERE "TenantId"=$1', [
              tenantId,
            ]);
            await db.query('DELETE FROM public."TenantProfiles" WHERE "Id"=$1', [
              tenantId,
            ]);
            await db.query('DELETE FROM public."AbpTenants" WHERE "Id"=$1', [tenantId]);
            await db.query('DELETE FROM public."Regions" WHERE "Id"=$1', [regionId]);
          }
        },
      );
      const OidcAdapter = postgresAdapter(db);
      const sessions = new OidcAdapter('Session');
      await sessions.upsert('adapter-session', {
        uid: 'adapter-session-uid',
        accountId: 'adapter-account',
      });
      assert.equal(
        (await sessions.find('adapter-session'))?.accountId,
        'adapter-account',
      );
      assert.equal(
        (await sessions.findByUid('adapter-session-uid'))?.accountId,
        'adapter-account',
      );
      const deviceCodes = new OidcAdapter('DeviceCode');
      await deviceCodes.upsert(
        'adapter-device-code',
        { userCode: 'adapter-user-code' },
        60,
      );
      assert.equal(
        (await deviceCodes.findByUserCode('adapter-user-code'))?.userCode,
        'adapter-user-code',
      );
      const authorizationCodes = new OidcAdapter('AuthorizationCode');
      await authorizationCodes.upsert(
        'adapter-authorization-code',
        { grantId: 'adapter-grant' },
        60,
      );
      await authorizationCodes.consume('adapter-authorization-code');
      assert.ok((await authorizationCodes.find('adapter-authorization-code'))?.consumed);
      await assert.rejects(() =>
        authorizationCodes.consume('adapter-authorization-code'),
      );
      await authorizationCodes.revokeByGrantId('adapter-grant');
      assert.equal(
        await authorizationCodes.find('adapter-authorization-code'),
        undefined,
      );
      await sessions.destroy('adapter-session');
      await deviceCodes.destroy('adapter-device-code');
      const hostAdminId = await bootstrap(db, {
        BOOTSTRAP_USERNAME: 'admin',
        BOOTSTRAP_EMAIL: 'admin@test.example',
        BOOTSTRAP_PASSWORD: 'admin-test-pass',
      });
      await assert.rejects(
        () =>
          bootstrap(db, {
            BOOTSTRAP_USERNAME: 'other',
            BOOTSTRAP_EMAIL: 'other@test.example',
            BOOTSTRAP_PASSWORD: 'other-pass',
          }),
        /already exist/,
      );
      const tenants = [randomUUID(), randomUUID()];
      for (const [index, id] of tenants.entries()) {
        await db.query(
          'INSERT INTO public."AbpTenants" ("Id", "Name", "CreationTime", "ExtraProperties", "ConcurrencyStamp") VALUES ($1, $2, now(), \'{}\', $3)',
          [id, 'Tenant ' + index, randomUUID()],
        );
        await db.query(
          'INSERT INTO public."TenantProfiles" ("Id", "ShortName", "LongName", "IsActive") VALUES ($1, $2, $2, true)',
          [id, 'Company ' + index],
        );
      }
      oidcPort = await reserveLoopbackPort();
      const oidcIssuer = `http://127.0.0.1:${oidcPort}`;
      const oidcSigningKey = generateKeyPairSync('rsa', {
        modulusLength: 2048,
      }).privateKey.export({
        format: 'jwk',
      });
      process.env.OIDC_ISSUER = oidcIssuer;
      process.env.OIDC_COOKIE_KEY = 'integration-oidc-cookie-key-0123456789';
      process.env.OIDC_JWKS_JSON = JSON.stringify({ keys: [oidcSigningKey] });
      process.env.OIDC_SERVER_WEB_CLIENT_SECRET = 'integration-web-secret';
      process.env.OIDC_SERVER_PUBLICWEB_CLIENT_SECRET = 'integration-public-secret';
      process.env.OIDC_SERVER_WEB_ROOT_URL = 'https://web-client.test';
      process.env.OIDC_SERVER_PUBLICWEB_ROOT_URL = oidcIssuer;
      process.env.OIDC_SERVER_SWAGGER_ROOT_URL = oidcIssuer;
      app = await createApp(false);
      await app.listen(oidcPort, '127.0.0.1');
      const base = await app.getUrl();
      async function api(
        path: string,
        method = 'GET',
        body?: unknown,
        token?: string,
        headers: Record<string, string> = {},
      ) {
        const response = await fetch(base + '/api' + path, {
          method,
          headers: {
            ...(body ? { 'Content-Type': 'application/json' } : {}),
            ...(token ? { Authorization: 'Bearer ' + token } : {}),
            ...headers,
          },
          body: body ? JSON.stringify(body) : undefined,
        });
        const responseText = await response.text();
        return {
          status: response.status,
          body: (responseText
            ? (() => {
                try {
                  return JSON.parse(responseText);
                } catch {
                  return responseText;
                }
              })()
            : null) as any,
          headers: response.headers,
        };
      }
      await t.test(
        'OIDC authorization code persists through PostgreSQL and completes PKCE',
        async (oidcTest) => {
          const issuer = process.env.OIDC_ISSUER!;
          const oidcClientId = 'Server_Web';
          const oidcClientSecret = 'integration-web-secret';
          const previousClaims = await db.query<{
            Name: string | null;
            Surname: string | null;
            PhoneNumber: string | null;
            EmailConfirmed: boolean;
            PhoneNumberConfirmed: boolean;
          }>(
            `SELECT "Name", "Surname", "PhoneNumber", "EmailConfirmed", "PhoneNumberConfirmed"
             FROM public."AbpUsers" WHERE "Id"=$1`,
            [hostAdminId],
          );
          const savedClaims = previousClaims.rows[0]!;
          oidcTest.after(async () => {
            await db.query(
              `UPDATE public."AbpUsers"
               SET "Name"=$2, "Surname"=$3, "PhoneNumber"=$4,
                   "EmailConfirmed"=$5, "PhoneNumberConfirmed"=$6
               WHERE "Id"=$1`,
              [
                hostAdminId,
                savedClaims.Name,
                savedClaims.Surname,
                savedClaims.PhoneNumber,
                savedClaims.EmailConfirmed,
                savedClaims.PhoneNumberConfirmed,
              ],
            );
          });
          await db.query(
            `UPDATE public."AbpUsers"
             SET "Name"='Иван', "Surname"='Тестовый', "PhoneNumber"='+74951234567',
                 "EmailConfirmed"=true, "PhoneNumberConfirmed"=true
             WHERE "Id"=$1`,
            [hostAdminId],
          );
          const webClientRoot = process.env.OIDC_SERVER_WEB_ROOT_URL!;
          const redirectUri = `${webClientRoot}/signin-oidc`;
          const verifier = 'integration-oidc-verifier-' + 'a'.repeat(32);
          const challenge = createHash('sha256').update(verifier).digest('base64url');
          const authorization = new URL('/connect/authorize', issuer);
          authorization.search = new URLSearchParams({
            client_id: oidcClientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            scope: 'openid profile email phone roles address',
            state: 'integration-state',
            nonce: 'integration-nonce',
            code_challenge: challenge,
            code_challenge_method: 'S256',
          }).toString();
          let response = await fetch(authorization, { redirect: 'manual' });
          assert.equal(response.status, 303, await response.text());
          let cookies = mergeCookies(response, '');
          const pending = await db.query(
            `SELECT count(*)::int AS count FROM backend.oidc_provider_models WHERE model = 'Interaction'`,
          );
          assert.ok(pending.rows[0]!.count > 0, 'authorization interaction is durable');
          const interactionUrl = new URL(response.headers.get('location')!, issuer);
          assert.match(interactionUrl.pathname, /^\/api\/oidc\/interaction\//);

          response = await fetch(interactionUrl, { headers: { Cookie: cookies } });
          assert.equal(response.status, 200);
          assert.match(await response.text(), /Вход\s+(?:—\s+)?ИПС Консалтинг/);
          cookies = mergeCookies(response, cookies);

          response = await fetch(interactionUrl, {
            method: 'POST',
            redirect: 'manual',
            headers: {
              Cookie: cookies,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({
              userName: 'admin',
              password: 'admin-test-pass',
            }),
          });
          assert.equal(response.status, 303, await response.text());
          cookies = mergeCookies(response, cookies);
          async function continueAuthorization(start: Response, startingCookies: string) {
            let current = new URL(start.headers.get('location')!, issuer);
            let cookieJar = startingCookies;
            let result = start;
            for (let attempt = 0; attempt < 12; attempt++) {
              if (current.origin !== issuer) break;
              if (current.pathname.startsWith('/api/oidc/interaction/')) {
                result = await fetch(current, {
                  headers: { Cookie: cookieJar },
                });
                assert.equal(result.status, 200);
                assert.match(await result.text(), /Подтверждение доступа/);
                cookieJar = mergeCookies(result, cookieJar);
                result = await fetch(current, {
                  method: 'POST',
                  redirect: 'manual',
                  headers: {
                    Cookie: cookieJar,
                    'Content-Type': 'application/x-www-form-urlencoded',
                  },
                  body: new URLSearchParams({ approve: 'yes' }),
                });
                assert.equal(result.status, 303, await result.text());
              } else {
                result = await fetch(current, {
                  redirect: 'manual',
                  headers: { Cookie: cookieJar },
                });
              }
              cookieJar = mergeCookies(result, cookieJar);
              const location = result.headers.get('location');
              if (!location) break;
              current = new URL(location, issuer);
            }
            return { next: current, cookies: cookieJar, response: result };
          }
          let flow = await continueAuthorization(response, cookies);
          let next = flow.next;
          cookies = flow.cookies;
          assert.equal(next.origin, webClientRoot);
          assert.equal(next.pathname, '/signin-oidc');
          assert.equal(next.searchParams.get('state'), 'integration-state');
          const code = next.searchParams.get('code');
          assert.ok(code);

          const tokenBody = new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: oidcClientId,
            client_secret: oidcClientSecret,
            redirect_uri: redirectUri,
            code,
            code_verifier: verifier,
          });
          response = await fetch(`${issuer}/connect/token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: tokenBody,
          });
          assert.equal(response.status, 200);
          const tokens = (await response.json()) as {
            access_token: string;
            id_token: string;
          };
          assert.ok(tokens.access_token);
          assert.ok(tokens.id_token);

          const persistedTokens = await db.query(
            `SELECT model FROM backend.oidc_provider_models
           WHERE model IN ('AccessToken', 'IdToken') ORDER BY model`,
          );
          assert.ok(persistedTokens.rows.length > 0, 'issued tokens are persisted');
          response = await fetch(`${issuer}/connect/userinfo`, {
            headers: { Authorization: `Bearer ${tokens.access_token}` },
          });
          assert.equal(response.status, 200);
          const user = (await response.json()) as Record<string, unknown>;
          assert.equal(user.sub, hostAdminId);
          assert.equal(user.preferred_username, 'admin');
          assert.equal(user.name, 'Иван Тестовый');
          assert.equal(user.given_name, 'Иван');
          assert.equal(user.family_name, 'Тестовый');
          assert.equal(user.email, 'admin@test.example');
          assert.equal(user.email_verified, true);
          assert.equal(user.phone_number, '+74951234567');
          assert.equal(user.phone_number_verified, true);
          assert.deepEqual(user.roles, ['admin']);

          response = await fetch(`${issuer}/connect/introspect`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              token: tokens.access_token,
              token_type_hint: 'access_token',
              client_id: oidcClientId,
              client_secret: oidcClientSecret,
            }),
          });
          assert.equal(response.status, 200, await response.clone().text());
          const introspection = (await response.json()) as Record<string, unknown>;
          assert.equal(introspection.active, true);
          assert.equal(introspection.sub, hostAdminId);

          response = await fetch(`${issuer}/connect/revocation`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              token: tokens.access_token,
              token_type_hint: 'access_token',
              client_id: oidcClientId,
              client_secret: oidcClientSecret,
            }),
          });
          assert.equal(response.status, 200, await response.clone().text());
          response = await fetch(`${issuer}/connect/userinfo`, {
            headers: { Authorization: `Bearer ${tokens.access_token}` },
          });
          assert.equal(response.status, 401, 'revoked token cannot call UserInfo');
          response = await fetch(`${issuer}/connect/introspect`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              token: tokens.access_token,
              token_type_hint: 'access_token',
              client_id: oidcClientId,
              client_secret: oidcClientSecret,
            }),
          });
          assert.equal(response.status, 200);
          const revokedIntrospection = (await response.json()) as Record<string, unknown>;
          assert.equal(revokedIntrospection.active, false);

          const resourceVerifier = 'integration-oidc-resource-' + 'b'.repeat(28);
          const resourceChallenge = createHash('sha256')
            .update(resourceVerifier)
            .digest('base64url');
          const resourceAuthorization = new URL('/connect/authorize', issuer);
          resourceAuthorization.search = new URLSearchParams({
            client_id: oidcClientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            scope: 'openid Server',
            state: 'integration-resource-state',
            nonce: 'integration-resource-nonce',
            code_challenge: resourceChallenge,
            code_challenge_method: 'S256',
          }).toString();
          response = await fetch(resourceAuthorization, {
            redirect: 'manual',
            headers: { Cookie: cookies },
          });
          assert.equal(response.status, 303, await response.text());
          cookies = mergeCookies(response, cookies);
          flow = await continueAuthorization(response, cookies);
          next = flow.next;
          cookies = flow.cookies;
          assert.equal(next.pathname, '/signin-oidc');
          assert.equal(next.searchParams.get('state'), 'integration-resource-state');
          const resourceCode = next.searchParams.get('code');
          assert.ok(resourceCode);
          response = await fetch(`${issuer}/connect/token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              grant_type: 'authorization_code',
              client_id: oidcClientId,
              client_secret: oidcClientSecret,
              redirect_uri: redirectUri,
              code: resourceCode,
              code_verifier: resourceVerifier,
            }),
          });
          assert.equal(response.status, 200, await response.clone().text());
          const resourceTokens = (await response.json()) as {
            access_token: string;
          };
          const resourceClaims = JSON.parse(
            Buffer.from(
              resourceTokens.access_token.split('.')[1]!,
              'base64url',
            ).toString(),
          ) as Record<string, unknown>;
          assert.equal(resourceClaims.aud, 'Server');

          const logoutUri = new URL('/connect/logout', issuer);
          logoutUri.search = new URLSearchParams({
            id_token_hint: tokens.id_token,
            post_logout_redirect_uri: `${webClientRoot}/signout-callback-oidc`,
            state: 'integration-logout-state',
          }).toString();
          response = await fetch(logoutUri, {
            redirect: 'manual',
            headers: { Cookie: cookies },
          });
          assert.equal(response.status, 200, await response.clone().text());
          cookies = mergeCookies(response, cookies);
          const logoutHtml = await response.text();
          const xsrf = logoutHtml.match(/name="xsrf" value="([^"]+)"/)?.[1];
          const logoutAction = logoutHtml.match(/<form[^>]*action="([^"]+)"/)?.[1];
          assert.ok(xsrf, 'logout confirmation form includes its XSRF token');
          assert.ok(logoutAction, 'logout confirmation form has its POST endpoint');
          response = await fetch(new URL(logoutAction, issuer), {
            method: 'POST',
            redirect: 'manual',
            headers: {
              Cookie: cookies,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({ xsrf, logout: 'yes' }),
          });
          assert.equal(response.status, 303, await response.clone().text());
          const postLogout = new URL(response.headers.get('location')!, issuer);
          assert.equal(postLogout.pathname, '/signout-callback-oidc');
          assert.equal(postLogout.searchParams.get('state'), 'integration-logout-state');
          assert.equal(
            (
              await db.query(
                `SELECT count(*)::int AS count FROM backend.oidc_provider_models
                 WHERE model='Session' AND payload ->> 'accountId'=$1`,
                [hostAdminId],
              )
            ).rows[0]!.count,
            0,
            'RP-initiated logout destroys the provider session',
          );

          response = await fetch(`${issuer}/connect/token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: tokenBody,
          });
          assert.equal(response.status, 400, 'authorization code must be single-use');
        },
      );
      async function apiMultipart(
        path: string,
        data: unknown,
        files: Array<{ name: string; content: string }>,
        token: string,
      ) {
        const form = new FormData();
        form.append('data', JSON.stringify(data));
        for (const file of files) {
          form.append(
            'files',
            new Blob([file.content], { type: 'text/plain' }),
            file.name,
          );
        }
        const response = await fetch(base + '/api' + path, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token },
          body: form,
        });
        const responseText = await response.text();
        return {
          status: response.status,
          body: (responseText ? JSON.parse(responseText) : null) as any,
          headers: response.headers,
        };
      }
      async function apiImage(
        path: string,
        token: string,
        bytes: Buffer,
        fileName = 'avatar.png',
        fieldName = 'file',
        contentType = 'image/png',
      ) {
        const form = new FormData();
        form.append(
          fieldName,
          new Blob([new Uint8Array(bytes)], { type: contentType }),
          fileName,
        );
        const response = await fetch(base + '/api' + path, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token },
          body: form,
        });
        const responseText = await response.text();
        return {
          status: response.status,
          body: (responseText ? JSON.parse(responseText) : null) as any,
          headers: response.headers,
        };
      }
      async function apiFileUpload(
        path: string,
        fields: Record<string, string>,
        files: Array<{ name: string; content: string }>,
        token: string,
      ) {
        const form = new FormData();
        for (const [key, value] of Object.entries(fields)) form.append(key, value);
        for (const file of files) {
          form.append(
            'files',
            new Blob([file.content], { type: 'text/plain' }),
            file.name,
          );
        }
        const response = await fetch(base + '/api' + path, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token },
          body: form,
        });
        const responseText = await response.text();
        return {
          status: response.status,
          body: (responseText ? JSON.parse(responseText) : null) as any,
        };
      }
      async function apiAvatarUpload(fileName: string, content: Buffer, token: string) {
        const form = new FormData();
        const bytes = new Uint8Array(content.length);
        bytes.set(content);
        form.append(
          'file',
          new Blob([bytes.buffer], { type: 'application/octet-stream' }),
          fileName,
        );
        const response = await fetch(base + '/api/portal/avatar', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token },
          body: form,
        });
        const responseText = await response.text();
        return {
          status: response.status,
          body: (responseText ? JSON.parse(responseText) : null) as any,
        };
      }
      const rawApi = (path: string, token: string) =>
        fetch(base + '/api' + path, {
          headers: { Authorization: 'Bearer ' + token },
        });
      let loginAddress = 0;
      const login = (
        userName: string,
        password: string,
        tenantId?: string,
        fixedClientIp?: string,
      ) => {
        loginAddress += fixedClientIp ? 0 : 1;
        const clientIp =
          fixedClientIp ??
          `198.18.${Math.floor(loginAddress / 256)}.${loginAddress % 256}`;
        return api(
          '/auth/login',
          'POST',
          {
            userName,
            password,
            ...(tenantId ? { tenantId } : {}),
          },
          undefined,
          { 'X-Forwarded-For': clientIp },
        );
      };
      let adminToken = '',
        clientId = '',
        clientToken = '',
        employeeAvatarProfileId = '',
        employeeAvatarIdentityId = '',
        clientRoleId = '',
        customerTenantId = '',
        customerTenantLogin = '',
        customerTenantPassword = '';
      const clientInput = {
        tenantId: tenants[0],
        login: 'client',
        password: 'client-test-pass',
        email: 'real@test.example',
        firstName: 'Иван',
        lastName: 'Иванов',
      };

      await t.test('health, authentication default, strict DTO and CORS', async () => {
        assert.equal((await api('/health')).status, 200);
        assert.equal((await api('/auth/me')).status, 401);
        assert.equal((await api('/auth/register', 'POST', clientInput)).status, 401);
        assert.equal(
          (
            await api('/auth/login', 'POST', {
              userName: 'admin',
              password: 'admin-test-pass',
              roles: ['admin'],
            })
          ).status,
          400,
        );
        assert.equal(
          (
            await api('/auth/login', 'POST', {
              userName: 'admin',
              password: 'admin-test-pass',
              tenantId: 'oops',
            })
          ).status,
          400,
        );
        const allowed = await api('/health', 'GET', undefined, undefined, {
          Origin: 'http://localhost:3001',
        });
        assert.equal(
          allowed.headers.get('access-control-allow-origin'),
          'http://localhost:3001',
        );
        assert.equal(
          (
            await api('/health', 'GET', undefined, undefined, {
              Origin: 'https://evil.example',
            })
          ).headers.get('access-control-allow-origin'),
          null,
        );
        assert.equal(allowed.headers.get('cache-control'), 'no-store');
      });
      await t.test(
        'public S3 bucket defaults to the legacy name and accepts an override',
        async () => {
          const previous = process.env.S3_PUBLIC_BUCKET;
          const defaultId = randomUUID();
          try {
            delete process.env.S3_PUBLIC_BUCKET;
            await putObject(
              'public',
              null,
              defaultId,
              Buffer.from('legacy public bucket'),
              'application/octet-stream',
            );
            assert.ok(storedObjects.has(`/kv-public/host/${defaultId}`));

            process.env.S3_PUBLIC_BUCKET = 'public-files';
            const overrideId = randomUUID();
            await putObject(
              'public',
              null,
              overrideId,
              Buffer.from('custom public bucket'),
              'application/octet-stream',
            );
            assert.ok(storedObjects.has(`/public-files/host/${overrideId}`));
          } finally {
            if (previous === undefined) delete process.env.S3_PUBLIC_BUCKET;
            else process.env.S3_PUBLIC_BUCKET = previous;
          }
        },
      );
      await t.test(
        'bootstrap login, hashed database session and safe response',
        async () => {
          // The legacy staff ticket detail page calls the separately protected
          // GetSpecialistByTicketIdAsync endpoint, so its actor needs this grant.
          await db.query(
            `INSERT INTO public."AbpPermissionGrants" ("Id", "TenantId", "Name", "ProviderName", "ProviderKey")
             VALUES ($1, NULL, 'SpecialistManagement.Get', 'U', $2)`,
            [randomUUID(), hostAdminId],
          );
          const result = await login('ADMIN', 'admin-test-pass');
          assert.equal(result.status, 200);
          adminToken = result.body.token;
          assert.equal(result.body.user.id, hostAdminId);
          assert.ok(result.body.user.permissions.includes('EmployeeManagement.Create'));
          assert.equal('PasswordHash' in result.body.user, false);
          const session = (
            await db.query(
              'SELECT token_hash FROM backend.auth_sessions WHERE user_id = $1 AND token_hash = $2',
              [hostAdminId, tokenHash(adminToken)],
            )
          ).rows[0]!;
          assert.equal(session.token_hash, tokenHash(adminToken));
          assert.notEqual(session.token_hash, adminToken);

          const legacyToken =
            randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', '');
          const securityStamp = (
            await db.query(
              'SELECT "SecurityStamp" FROM public."AbpUsers" WHERE "Id"=$1',
              [hostAdminId],
            )
          ).rows[0]!.SecurityStamp;
          await db.query(
            `INSERT INTO public."NextSessions" ("TokenHash", "UserId", "TenantId", "SecurityStamp", "ExpiresAt")
             VALUES ($1, $2, NULL, $3, now() + interval '1 hour')`,
            [tokenHash(legacyToken), hostAdminId, securityStamp],
          );
          assert.equal(
            (await api('/customers', 'GET', undefined, legacyToken)).status,
            200,
          );
          await db.query('DELETE FROM public."NextSessions" WHERE "TokenHash"=$1', [
            tokenHash(legacyToken),
          ]);
          assert.equal(
            (await api('/customers', 'GET', undefined, legacyToken)).status,
            401,
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, 'x'.repeat(43))).status,
            401,
          );
        },
      );
      await t.test(
        'legacy Excel reports are permission-checked Nest XLSX downloads',
        async () => {
          assert.equal((await api('/reports/tickets')).status, 401);
          for (const [report, header] of [
            ['tickets', 'Номер заявки'],
            ['contracts', 'Название клиента'],
            ['customers', 'Короткое Название'],
            ['users', 'ФИО'],
            ['employees', 'ФИО сотрудника'],
            [`statistics?TenantId=${tenants[0]}`, 'Раздел Название'],
            [`customer-users?CustomerId=${tenants[0]}`, 'ФИО'],
          ]) {
            const reportName = String(report ?? '').split('?')[0] ?? '';
            const result = await rawApi(`/reports/${report}`, adminToken);
            assert.equal(result.status, 200, `${report}: ${await result.clone().text()}`);
            assert.match(
              result.headers.get('content-type') ?? '',
              /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/,
            );
            assert.match(result.headers.get('content-disposition') ?? '', /attachment;/);
            const workbook = new ExcelJS.Workbook();
            const bytes = Buffer.from(await result.arrayBuffer());
            await workbook.xlsx.load(
              bytes as unknown as Parameters<typeof workbook.xlsx.load>[0],
            );
            assert.equal(workbook.worksheets[0]?.getCell('A1').text, header);
            if (reportName === 'contracts') {
              assert.match(
                workbook.worksheets[0]?.name ?? '',
                /^Контракты \d{2}\.\d{2}\.\d{4} \d{2}_\d{2} \d{2}$/,
              );
            }
            if (reportName === 'statistics') {
              assert.match(
                workbook.worksheets[0]?.name ?? '',
                /^Статистика \d{2}\.\d{2}\.\d{4} \d{2}_\d{2} \d{2}$/,
              );
            }
            if (reportName === 'customer-users') {
              assert.match(
                workbook.worksheets[0]?.name ?? '',
                /^Пользователи \d{2}\.\d{2}\.\d{4} \d{2}_\d{2}$/,
              );
              assert.equal(workbook.worksheets[0]?.name.length, 29);
            }
            if (
              [
                'tickets',
                'contracts',
                'customers',
                'users',
                'statistics',
                'customer-users',
              ].includes(reportName)
            ) {
              const worksheet = workbook.worksheets[0]!;
              assert.notEqual(worksheet.getRow(1).font?.bold, true);
              assert.equal(worksheet.views?.length ?? 0, 0);
              const widths: Record<string, number[]> = {
                tickets: [15, 80, 15, 15, 15, 25, 20],
                contracts: [80, 15, 25, 20, 20],
                customers: [70, 70, 60],
                users: [25, 30, 25, 65, 15],
                statistics: [20, 25, 25, 25, 25, 25, 25],
                'customer-users': [25, 30, 65],
              };
              assert.deepEqual(
                worksheet.columns.map((column) => column.width),
                widths[reportName]!,
              );
            }
          }
          const reportTicketTypeId = randomUUID();
          const reportTicketStatusId = randomUUID();
          await db.query(
            `INSERT INTO public."TicketTypes" ("Id","Name") VALUES ($1,'Excel report test type')`,
            [reportTicketTypeId],
          );
          await db.query(
            `INSERT INTO public."TicketStatuses" ("Id","Name","DisplayName","IsPublic") VALUES ($1,'ExcelReportTest','Excel report test',true)`,
            [reportTicketStatusId],
          );
          const reportTickets = await db.query<{ Id: string }>(
            `INSERT INTO public."Tickets" ("Subject","Description","AttachmentsCount","TicketTypeId","TicketStatusId","TenantId","CreatorId","CreationTime")
             VALUES ('Excel report newer','Report row',0,$1,$2,$3,$4,now()-interval '1 minute'),
                    ('Excel report older','Report row',0,$1,$2,$3,$4,now()-interval '2 minutes')
             RETURNING "Id"`,
            [reportTicketTypeId, reportTicketStatusId, tenants[0], hostAdminId],
          );
          const expectedTicketPage = await api(
            '/tickets?skipCount=1&maxResultCount=1',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(expectedTicketPage.status, 200);
          assert.equal(expectedTicketPage.body.items.length, 1);
          const ticketPageExport = await rawApi(
            '/reports/tickets?skipCount=1&maxResultCount=1',
            adminToken,
          );
          assert.equal(ticketPageExport.status, 200);
          const ticketPageWorkbook = new ExcelJS.Workbook();
          const ticketPageBytes = Buffer.from(await ticketPageExport.arrayBuffer());
          await ticketPageWorkbook.xlsx.load(
            ticketPageBytes as unknown as Parameters<
              typeof ticketPageWorkbook.xlsx.load
            >[0],
          );
          const ticketPageSheet = ticketPageWorkbook.worksheets[0]!;
          assert.equal(ticketPageSheet.rowCount, 2);
          assert.equal(
            ticketPageSheet.getCell('A2').text,
            String(expectedTicketPage.body.items[0].Id),
          );
          assert.equal(
            ticketPageSheet.getCell('A2').text,
            String(reportTickets.rows[1]!.Id),
          );
          await db.query('DELETE FROM public."Tickets" WHERE "Id" = ANY($1::bigint[])', [
            reportTickets.rows.map((row) => row.Id),
          ]);
          await db.query('DELETE FROM public."TicketStatuses" WHERE "Id"=$1', [
            reportTicketStatusId,
          ]);
          await db.query('DELETE FROM public."TicketTypes" WHERE "Id"=$1', [
            reportTicketTypeId,
          ]);
          const customer = await db.query(
            `SELECT "ShortName","LongName","Address" FROM public."TenantProfiles" WHERE "Id"=$1`,
            [tenants[0]],
          );
          const sourceCustomer = customer.rows[0]!;
          const customerSearch = new URLSearchParams({
            'Search.SearchStr': String(sourceCustomer.LongName),
          });
          const filteredCustomerExport = await rawApi(
            `/reports/customers?${customerSearch}`,
            adminToken,
          );
          assert.equal(filteredCustomerExport.status, 200);
          const filteredWorkbook = new ExcelJS.Workbook();
          const filteredBytes = Buffer.from(await filteredCustomerExport.arrayBuffer());
          await filteredWorkbook.xlsx.load(
            filteredBytes as unknown as Parameters<typeof filteredWorkbook.xlsx.load>[0],
          );
          const customerSheet = filteredWorkbook.worksheets[0]!;
          assert.match(
            customerSheet.name,
            /^Клиенты \d{2}\.\d{2}\.\d{4} \d{2}_\d{2} \d{2}$/,
          );
          assert.equal(customerSheet.getCell('A2').text, sourceCustomer.ShortName);
          assert.equal(customerSheet.getCell('B2').text, sourceCustomer.LongName);
          assert.equal(customerSheet.getCell('C2').text, sourceCustomer.Address ?? '');
        },
      );
      await t.test(
        'legacy Posts methods require authentication and return ABP page-count DTOs',
        async () => {
          const previous = {
            url: process.env.CONTENT_API_URL,
            authorization: process.env.CONTENT_API_AUTHORIZATION,
            bkUrl: process.env.BK_API_URL,
            bkArticleKey: process.env.BK_ARTICLE_KEY,
            bkNewsKey: process.env.BK_NEWS_KEY,
          };
          const originalFetch = globalThis.fetch;
          process.env.CONTENT_API_URL = 'https://content.test/api';
          process.env.CONTENT_API_AUTHORIZATION = 'Bearer integration-token';
          process.env.BK_API_URL = 'https://bk.test/api/v1/';
          process.env.BK_ARTICLE_KEY = 'article-integration-key';
          process.env.BK_NEWS_KEY = 'news-integration-key';
          let requestedBkUrl: URL | undefined;
          let requestedBkNewsUrl: URL | undefined;
          globalThis.fetch = async (input, init) => {
            const requestedUrl = new URL(String(input));
            if (requestedUrl.origin === 'https://bk.test') {
              if (requestedUrl.pathname.endsWith('/news')) {
                requestedBkNewsUrl = requestedUrl;
                return Response.json({
                  total: 23,
                  results: [
                    {
                      title: 'Новость BK',
                      _url: '/news/bk',
                      searchSummary: 'Краткий текст новости',
                      publishedAt: '2026-03-05',
                      thumbnail: {
                        items: [
                          {
                            _pieces: [
                              {
                                item: {
                                  attachment: {
                                    _urls: { full: 'https://images.test/news-bk.jpg' },
                                  },
                                },
                              },
                            ],
                          },
                        ],
                      },
                      _purpose: [{ title: 'Налоги' }, { title: 'Бухгалтерия' }],
                    },
                  ],
                });
              }
              requestedBkUrl = requestedUrl;
              return Response.json({
                total: 317,
                results: [
                  {
                    title: 'Статья BK',
                    _url: '/articles/bk',
                    postType: 'Статья',
                    publishedAt: '2026-03-04',
                  },
                ],
              });
            }
            if (requestedUrl.origin === 'https://content.test')
              return Response.json({
                data: [
                  {
                    id: 42,
                    attributes: {
                      title: 'Проверка PostsAppService',
                      text: 'Текст',
                      slug: 'posts-integration',
                      createdAt: '2026-01-01T00:00:00Z',
                    },
                  },
                ],
                meta: { pagination: { total: 17 } },
              });
            return originalFetch(input, init);
          };
          try {
            assert.equal((await api('/content/articles?page=2&take=5')).status, 401);
            const result = await rawApi('/content/articles?page=2&take=5', adminToken);
            assert.equal(result.status, 200, await result.clone().text());
            const body = await result.json();
            assert.deepEqual(Object.keys(body).sort(), ['items', 'totalCount']);
            assert.equal(body.totalCount, 1);
            assert.equal(body.items[0].Id, 42);
            assert.equal(body.items[0].CategoryName, null);
            assert.equal(body.items[0].TypeMaterial, null);

            assert.equal(
              (await api('/bk-content/articles?skipCount=100&maxResultCount=100')).status,
              401,
            );
            const bkResult = await rawApi(
              '/bk-content/articles?skipCount=100&maxResultCount=100',
              adminToken,
            );
            assert.equal(bkResult.status, 200, await bkResult.clone().text());
            const bkBody = await bkResult.json();
            assert.deepEqual(Object.keys(bkBody).sort(), ['items', 'totalCount']);
            assert.equal(bkBody.totalCount, 317);
            assert.deepEqual(bkBody.items[0], {
              Name: 'Статья BK',
              Url: '/articles/bk',
              Type: 'Статья',
              PublishedAt: '2026-03-04T00:00:00',
            });
            assert.equal(
              requestedBkUrl?.searchParams.get('apikey'),
              'article-integration-key',
            );
            assert.equal(requestedBkUrl?.searchParams.get('perPage'), '50');
            assert.equal(requestedBkUrl?.searchParams.get('page'), '3');

            assert.equal(
              (await api('/bk-content/news?skipCount=0&maxResultCount=10')).status,
              401,
            );
            const bkNewsResult = await rawApi(
              '/bk-content/news?skipCount=0&maxResultCount=10',
              adminToken,
            );
            assert.equal(bkNewsResult.status, 200, await bkNewsResult.clone().text());
            const bkNewsBody = await bkNewsResult.json();
            assert.deepEqual(Object.keys(bkNewsBody).sort(), ['items', 'totalCount']);
            assert.equal(bkNewsBody.totalCount, 23);
            assert.deepEqual(bkNewsBody.items[0], {
              Name: 'Новость BK',
              Url: '/news/bk',
              ShortContent: 'Краткий текст новости',
              CoverUrls: 'https://images.test/news-bk.jpg',
              Purpose: ['Налоги', 'Бухгалтерия'],
              PublishedAt: '2026-03-05T00:00:00',
            });
            assert.equal(
              requestedBkNewsUrl?.searchParams.get('apikey'),
              'news-integration-key',
            );
            assert.equal(
              requestedBkNewsUrl?.searchParams.get('includeFields'),
              'title,thumbnail,searchSummary,_purpose,publishedAt',
            );
            assert.equal(requestedBkNewsUrl?.searchParams.get('published'), 'true');
            assert.equal(requestedBkNewsUrl?.searchParams.get('perPage'), '10');
            assert.equal(requestedBkNewsUrl?.searchParams.get('page'), '1');
          } finally {
            globalThis.fetch = originalFetch;
            if (previous.url === undefined) delete process.env.CONTENT_API_URL;
            else process.env.CONTENT_API_URL = previous.url;
            if (previous.authorization === undefined)
              delete process.env.CONTENT_API_AUTHORIZATION;
            else process.env.CONTENT_API_AUTHORIZATION = previous.authorization;
            if (previous.bkUrl === undefined) delete process.env.BK_API_URL;
            else process.env.BK_API_URL = previous.bkUrl;
            if (previous.bkArticleKey === undefined) delete process.env.BK_ARTICLE_KEY;
            else process.env.BK_ARTICLE_KEY = previous.bkArticleKey;
            if (previous.bkNewsKey === undefined) delete process.env.BK_NEWS_KEY;
            else process.env.BK_NEWS_KEY = previous.bkNewsKey;
          }
        },
      );
      await t.test(
        'legacy external resource route authenticates and issues the configured redirect token',
        async () => {
          const previous = {
            key: process.env.EXTERNAL_API_KEY,
            secret: process.env.EXTERNAL_JWT_SECRET,
            origins: process.env.EXTERNAL_ALLOWED_ORIGINS,
          };
          process.env.EXTERNAL_API_KEY = 'integration-resource-key';
          process.env.EXTERNAL_JWT_SECRET =
            'integration-resource-secret-with-at-least-32-bytes';
          process.env.EXTERNAL_ALLOWED_ORIGINS = 'https://library.integration.test';
          try {
            const query = new URLSearchParams({
              resId: 'integration-resource-key',
              source: 'https://library.integration.test/open?section=client',
            });
            assert.equal(
              (await api(`/custom-account/AuthorizeResource?${query}`)).status,
              401,
            );
            const response = await fetch(
              `${base}/api/custom-account/AuthorizeResource?${query}`,
              {
                headers: { Authorization: `Bearer ${adminToken}` },
                redirect: 'manual',
              },
            );
            assert.equal(response.status, 302);
            assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
            const location = new URL(response.headers.get('location')!);
            assert.equal(location.origin, 'https://library.integration.test');
            assert.equal(location.searchParams.get('section'), 'client');
            const token = location.searchParams.get('token')!;
            const parts = token.split('.');
            assert.equal(parts.length, 3);
            const payload = JSON.parse(
              Buffer.from(parts[1]!, 'base64url').toString('utf8'),
            );
            assert.equal(payload.UserName, 'admin');
            assert.equal(payload.exp - payload.iat, 6 * 60 * 60);

            const rejected = await api(
              `/custom-account/AuthorizeResource?${new URLSearchParams({
                resId: 'integration-resource-key',
                source: 'https://attacker.integration.test/open',
              })}`,
              'GET',
              undefined,
              adminToken,
            );
            assert.equal(rejected.status, 403);
          } finally {
            if (previous.key === undefined) delete process.env.EXTERNAL_API_KEY;
            else process.env.EXTERNAL_API_KEY = previous.key;
            if (previous.secret === undefined) delete process.env.EXTERNAL_JWT_SECRET;
            else process.env.EXTERNAL_JWT_SECRET = previous.secret;
            if (previous.origins === undefined)
              delete process.env.EXTERNAL_ALLOWED_ORIGINS;
            else process.env.EXTERNAL_ALLOWED_ORIGINS = previous.origins;
          }
        },
      );
      await t.test(
        'authenticator and email second factors accept one-time challenges and issue sessions',
        async () => {
          const authenticatorUser = await api(
            '/auth/register',
            'POST',
            {
              ...clientInput,
              login: 'totp-client',
              email: 'totp-client@test.example',
            },
            adminToken,
          );
          assert.equal(authenticatorUser.status, 201);
          const loginBody = {
            userName: 'totp-client',
            password: clientInput.password,
            tenantId: tenants[0],
          };
          const setupLogin = await api('/auth/login', 'POST', loginBody);
          assert.equal(setupLogin.status, 200);
          const setup = await api(
            '/auth/two-factor/setup',
            'POST',
            {},
            setupLogin.body.token,
          );
          assert.equal(setup.status, 200);
          assert.match(setup.body.secret, /^[A-Z2-7]{32}$/);
          assert.match(setup.body.authenticatorUri, /^otpauth:\/\/totp\//);
          assert.equal(
            (await api('/auth/two-factor', 'GET', undefined, setupLogin.body.token)).body
              .enabled,
            false,
          );

          const validCode = currentAuthenticatorCode(setup.body.secret);
          const invalidCode = String((Number(validCode) + 1) % 1_000_000).padStart(
            6,
            '0',
          );
          assert.equal(
            (
              await api(
                '/auth/two-factor/enable',
                'POST',
                { code: invalidCode },
                setupLogin.body.token,
              )
            ).status,
            401,
          );
          const enabled = await api(
            '/auth/two-factor/enable',
            'POST',
            { code: validCode },
            setupLogin.body.token,
          );
          assert.equal(enabled.status, 200);
          assert.equal(enabled.body.enabled, true);
          assert.equal(enabled.body.recoveryCodes.length, 10);
          assert.ok(
            enabled.body.recoveryCodes.every((code: string) =>
              /^[23456789BCDFGHJKMNPQRTVWXY]{5}-[23456789BCDFGHJKMNPQRTVWXY]{5}$/.test(
                code,
              ),
            ),
          );
          const storedCodes = await db.query<{ value: string }>(
            `SELECT "Value" AS value FROM public."AbpUserTokens"
             WHERE "UserId"=$1 AND "LoginProvider"='[AspNetUserStore]' AND "Name"='RecoveryCodes'`,
            [authenticatorUser.body.id],
          );
          assert.equal(
            storedCodes.rows[0]?.value,
            enabled.body.recoveryCodes.join(';'),
            'RecoveryCodes token remains compatible with ASP.NET Core Identity storage.',
          );

          assert.equal((await api('/auth/login', 'POST', loginBody)).status, 401);
          assert.equal(
            (
              await api('/auth/login', 'POST', {
                ...loginBody,
                authenticatorCode: invalidCode,
              })
            ).status,
            401,
          );
          const authenticatorLogin = await api('/auth/login', 'POST', {
            ...loginBody,
            authenticatorCode: validCode,
          });
          assert.equal(authenticatorLogin.status, 200);
          assert.equal(
            (await api('/auth/me', 'GET', undefined, authenticatorLogin.body.token))
              .status,
            200,
          );
          const recoveryCode = enabled.body.recoveryCodes[0];
          const recoveryLogin = await api('/auth/login', 'POST', {
            ...loginBody,
            authenticatorCode: recoveryCode,
          });
          assert.equal(recoveryLogin.status, 200);
          assert.equal(
            (await api('/auth/two-factor', 'GET', undefined, recoveryLogin.body.token))
              .body.recoveryCodesLeft,
            9,
          );
          assert.equal(
            (
              await api('/auth/login', 'POST', {
                ...loginBody,
                authenticatorCode: recoveryCode,
              })
            ).status,
            401,
          );

          const regenerated = await api(
            '/auth/two-factor/recovery-codes',
            'POST',
            { code: enabled.body.recoveryCodes[2] },
            recoveryLogin.body.token,
          );
          assert.equal(regenerated.status, 200);
          assert.equal(regenerated.body.recoveryCodes.length, 10);
          assert.equal(
            (
              await api('/auth/login', 'POST', {
                ...loginBody,
                authenticatorCode: enabled.body.recoveryCodes[1],
              })
            ).status,
            401,
          );
          const rotatedRecoveryLogin = await api('/auth/login', 'POST', {
            ...loginBody,
            authenticatorCode: regenerated.body.recoveryCodes[0],
          });
          assert.equal(rotatedRecoveryLogin.status, 200);
          const disabled = await api(
            '/auth/two-factor/disable',
            'POST',
            { code: regenerated.body.recoveryCodes[1] },
            rotatedRecoveryLogin.body.token,
          );
          assert.equal(disabled.status, 200);
          assert.equal(disabled.body.enabled, false);
          assert.equal(
            (
              await api(
                '/auth/two-factor',
                'GET',
                undefined,
                rotatedRecoveryLogin.body.token,
              )
            ).body.enabled,
            false,
          );
          assert.equal(
            (
              await api(
                '/auth/two-factor',
                'GET',
                undefined,
                rotatedRecoveryLogin.body.token,
              )
            ).body.recoveryCodesLeft,
            0,
          );
          assert.equal((await api('/auth/login', 'POST', loginBody)).status, 200);

          const emailUser = await api(
            '/auth/register',
            'POST',
            {
              ...clientInput,
              login: 'email-mfa-client',
              email: 'email-mfa-client@test.example',
            },
            adminToken,
          );
          assert.equal(emailUser.status, 201);
          const emailLoginBody = {
            userName: 'email-mfa-client',
            password: clientInput.password,
            tenantId: tenants[0],
          };
          const preMfaLogin = await api('/auth/login', 'POST', emailLoginBody);
          assert.equal(preMfaLogin.status, 200);
          assert.deepEqual(
            (await api('/auth/contact-email', 'GET', undefined, preMfaLogin.body.token))
              .body,
            { email: 'email-mfa-client@test.example', confirmed: false },
          );

          const previousSmtp = {
            host: process.env.SMTP_HOST,
            from: process.env.SMTP_FROM,
          };
          process.env.SMTP_HOST = 'smtp.integration.test';
          process.env.SMTP_FROM = 'no-reply@integration.test';
          try {
            const requestedConfirmation = await api(
              '/auth/contact-email/confirmation',
              'POST',
              {},
              preMfaLogin.body.token,
            );
            assert.deepEqual(requestedConfirmation.body, { sent: true });
            const confirmationEmail = await db.query<{ payload: { text: string } }>(
              `SELECT "Payload" AS payload FROM public."NextJobs"
               WHERE "Kind"='email.send' AND "Payload"->>'to'=$1
               ORDER BY "CreatedAt" DESC LIMIT 1`,
              ['email-mfa-client@test.example'],
            );
            const confirmationCode =
              confirmationEmail.rows[0]?.payload.text.match(/\b\d{6}\b/)?.[0];
            assert.ok(
              confirmationCode,
              'Contact confirmation must use the profile email.',
            );
            const invalidConfirmation = await api(
              '/auth/contact-email/confirm',
              'POST',
              { code: '000000' },
              preMfaLogin.body.token,
            );
            assert.equal(invalidConfirmation.status, 401);
            const confirmed = await api(
              '/auth/contact-email/confirm',
              'POST',
              { code: confirmationCode },
              preMfaLogin.body.token,
            );
            assert.deepEqual(confirmed.body, { confirmed: true });
            assert.deepEqual(
              (await api('/auth/contact-email', 'GET', undefined, preMfaLogin.body.token))
                .body,
              { email: 'email-mfa-client@test.example', confirmed: true },
            );
            await db.query(
              'UPDATE public."CustomerUserProfiles" SET "Email"=$2 WHERE "Id"=$1',
              [emailUser.body.id, 'changed-contact@test.example'],
            );
            assert.deepEqual(
              (await api('/auth/contact-email', 'GET', undefined, preMfaLogin.body.token))
                .body,
              { email: 'changed-contact@test.example', confirmed: false },
            );
            await db.query(
              'UPDATE public."CustomerUserProfiles" SET "Email"=$2 WHERE "Id"=$1',
              [emailUser.body.id, 'email-mfa-client@test.example'],
            );
            await db.query(
              'UPDATE public."AbpUsers" SET "TwoFactorEnabled"=true WHERE "Id"=$1',
              [emailUser.body.id],
            );

            const challenge = await api('/auth/login', 'POST', emailLoginBody);
            assert.equal(challenge.status, 401);
            assert.equal(challenge.body.code, 'TWO_FACTOR_REQUIRED');

            const queuedEmail = await db.query<{ payload: { text: string } }>(
              `SELECT "Payload" AS payload FROM public."NextJobs"
               WHERE "Kind"='email.send' AND "Payload"->>'to'=$1
               ORDER BY "CreatedAt" DESC LIMIT 1`,
              ['email-mfa-client@test.example'],
            );
            const code = queuedEmail.rows[0]?.payload.text.match(/\b\d{6}\b/)?.[0];
            assert.ok(code, 'Email MFA code must be queued for delivery.');
            const technicalIdentityEmail = await db.query(
              `SELECT 1 FROM public."NextJobs"
               WHERE "Kind"='email.send' AND "Payload"->>'to'=$1 LIMIT 1`,
              ['email-mfa-client@kv.system'],
            );
            assert.equal(
              technicalIdentityEmail.rowCount,
              0,
              'Email MFA must use the confirmed profile contact, never the technical Identity address.',
            );

            const emailLogin = await api('/auth/login', 'POST', {
              ...emailLoginBody,
              authenticatorCode: code,
            });
            assert.equal(emailLogin.status, 200);
            assert.equal(
              (await api('/auth/me', 'GET', undefined, emailLogin.body.token)).status,
              200,
            );
            assert.equal(
              (
                await api('/auth/login', 'POST', {
                  ...emailLoginBody,
                  authenticatorCode: code,
                })
              ).status,
              401,
            );
          } finally {
            if (previousSmtp.host === undefined) delete process.env.SMTP_HOST;
            else process.env.SMTP_HOST = previousSmtp.host;
            if (previousSmtp.from === undefined) delete process.env.SMTP_FROM;
            else process.env.SMTP_FROM = previousSmtp.from;
          }
        },
      );
      await t.test(
        'self-service password reset is tenant-scoped, one-time and revokes both session stores',
        async () => {
          const user = await api(
            '/auth/register',
            'POST',
            {
              ...clientInput,
              login: 'recovery-client',
              email: 'recovery-client@test.example',
            },
            adminToken,
          );
          assert.equal(user.status, 201, JSON.stringify(user.body));

          const previous = {
            host: process.env.SMTP_HOST,
            from: process.env.SMTP_FROM,
            appUrl: process.env.APP_URL,
          };
          process.env.SMTP_HOST = 'smtp.integration.test';
          process.env.SMTP_FROM = 'no-reply@integration.test';
          process.env.APP_URL = 'https://app.integration.test';
          try {
            const requestBody = {
              userName: 'recovery-client@test.example',
              tenant: tenants[0],
            };
            const wrongTenant = await api('/auth/forgot-password', 'POST', {
              ...requestBody,
              tenant: tenants[1],
            });
            assert.deepEqual(wrongTenant.body, {
              ok: true,
              message:
                'Если аккаунт найден, письмо с дальнейшими действиями будет отправлено.',
            });
            assert.equal(
              (
                await db.query(
                  `SELECT 1 FROM public."NextRecoveryTokens"
                   WHERE "UserId"=$1 AND "Purpose"='password-reset'`,
                  [user.body.id],
                )
              ).rowCount,
              0,
            );
            const requested = await api('/auth/forgot-password', 'POST', requestBody);
            const unknown = await api('/auth/forgot-password', 'POST', {
              userName: 'missing-recovery-client',
              tenant: tenants[0],
            });
            assert.equal(requested.status, 200);
            assert.deepEqual(requested.body, unknown.body);

            const queued = await db.query<{ payload: { text: string } }>(
              `SELECT "Payload" AS payload FROM public."NextJobs"
               WHERE "Kind"='email.send' AND "Payload"->>'to'=$1
               ORDER BY "CreatedAt" DESC LIMIT 1`,
              ['recovery-client@test.example'],
            );
            const link = queued.rows[0]?.payload.text.match(/https:\/\/\S+/)?.[0];
            assert.ok(link, 'Password-reset email should contain an HTTPS link.');
            const token = new URLSearchParams(new URL(link).hash.slice(1)).get('token');
            assert.ok(token);
            assert.match(token, /^[a-f0-9]{64}$/);

            const session = await api('/auth/login', 'POST', {
              userName: 'recovery-client',
              password: clientInput.password,
              tenantId: tenants[0],
            });
            assert.equal(session.status, 200);
            const oldNextSessionHash = 'f'.repeat(64);
            await db.query(
              `INSERT INTO public."NextSessions" ("TokenHash", "UserId", "TenantId", "SecurityStamp", "ExpiresAt")
               SELECT $2, "Id", "TenantId", "SecurityStamp", now() + interval '12 hours'
               FROM public."AbpUsers" WHERE "Id"=$1`,
              [user.body.id, oldNextSessionHash],
            );

            const changed = await api('/auth/reset-password', 'POST', {
              token,
              newPassword: 'Recovery-New-Password!2026',
            });
            assert.equal(changed.status, 200, JSON.stringify(changed.body));
            assert.deepEqual(changed.body, { ok: true });
            assert.equal(
              (
                await db.query(
                  'SELECT 1 FROM backend.auth_sessions WHERE token_hash=$1 AND revoked_at IS NULL',
                  [tokenHash(session.body.token)],
                )
              ).rowCount,
              0,
            );
            assert.equal(
              (
                await db.query(
                  'SELECT 1 FROM public."NextSessions" WHERE "TokenHash"=$1',
                  [oldNextSessionHash],
                )
              ).rowCount,
              0,
            );
            assert.equal(
              (
                await api('/auth/reset-password', 'POST', {
                  token,
                  newPassword: 'Recovery-Replay-Password!2026',
                })
              ).status,
              400,
            );
            assert.equal(
              (
                await api('/auth/login', 'POST', {
                  userName: 'recovery-client',
                  password: clientInput.password,
                  tenantId: tenants[0],
                })
              ).status,
              401,
            );
            assert.equal(
              (
                await api('/auth/login', 'POST', {
                  userName: 'recovery-client',
                  password: 'Recovery-New-Password!2026',
                  tenantId: tenants[0],
                })
              ).status,
              200,
            );
          } finally {
            if (previous.host === undefined) delete process.env.SMTP_HOST;
            else process.env.SMTP_HOST = previous.host;
            if (previous.from === undefined) delete process.env.SMTP_FROM;
            else process.env.SMTP_FROM = previous.from;
            if (previous.appUrl === undefined) delete process.env.APP_URL;
            else process.env.APP_URL = previous.appUrl;
          }
        },
      );
      await t.test(
        'administrative registration is atomic, client grants match original C#',
        async () => {
          const result = await api('/auth/register', 'POST', clientInput, adminToken);
          assert.equal(result.status, 201, JSON.stringify(result.body));
          clientId = result.body.id;
          assert.equal(result.body.identityEmail, 'client@kv.system');
          const user = (
            await db.query('SELECT * FROM public."AbpUsers" WHERE "Id" = $1', [clientId])
          ).rows[0]!;
          assert.equal(user.TenantId, tenants[0]);
          assert.notEqual(user.PasswordHash, clientInput.password);
          const profile = (
            await db.query(
              'SELECT * FROM public."CustomerUserProfiles" WHERE "Id" = $1',
              [clientId],
            )
          ).rows[0]!;
          assert.equal(profile.IdentityUserId, clientId);
          assert.equal(profile.Email, clientInput.email);
          assert.equal(JSON.parse(profile.ExtraProperties).EncryptedPassword, undefined);
          const role = (
            await db.query(
              'SELECT "Id" FROM public."AbpRoles" WHERE "TenantId" = $1 AND "Name" = \'Клиент\'',
              [tenants[0]],
            )
          ).rows[0]!;
          clientRoleId = role.Id;
          const grants = (
            await db.query(
              'SELECT "Name" FROM public."AbpPermissionGrants" WHERE "TenantId" = $1',
              [tenants[0]],
            )
          ).rows
            .map((r) => r.Name)
            .sort();
          assert.deepEqual(grants, [...clientPermissions].sort());
          assert.equal(
            (await api('/auth/register', 'POST', clientInput, adminToken)).status,
            409,
          );
          assert.equal(
            (
              await api(
                '/auth/register',
                'POST',
                { ...clientInput, login: 'bad', tenantId: randomUUID() },
                adminToken,
              )
            ).status,
            400,
          );
          assert.equal(
            (await db.query('SELECT 1 FROM public."AbpUsers" WHERE "UserName" = \'bad\''))
              .rowCount,
            0,
          );
        },
      );
      await t.test(
        'customer provisioning creates tenant, profile, client role and initial account atomically',
        async () => {
          const suffix = randomUUID().slice(0, 8);
          const input = {
            shortName: 'Новый клиент ' + suffix,
            longName: 'Общество с ограниченной ответственностью «Новый клиент»',
            address: 'Москва',
            displayName: 'Новый клиент',
            email: 'contracts-' + suffix + '@test.example',
            phoneNumber: '+79990000000',
            adminEmail: 'contact-' + suffix + '@test.example',
            adminLogin: 'new-client-' + suffix,
            adminPassword: 'new-client-password',
            adminFullName: 'Иванов Иван Иванович',
            adminJobPost: 'Директор',
          };
          const created = await api('/customers', 'POST', input, adminToken);
          assert.equal(created.status, 201, JSON.stringify(created.body));
          const tenantId = created.body.tenantId as string;
          const adminId = created.body.adminUser.id as string;
          const notificationCategoryId = randomUUID();
          const unreadStatusId = randomUUID();
          const readStatusId = randomUUID();
          const allStatusId = randomUUID();
          const notificationTitle = 'Проверка уведомлений ' + suffix;
          const ownUnreadNotificationId = randomUUID();
          const ownReadNotificationId = randomUUID();
          const foreignNotificationId = randomUUID();
          const notificationBaseline = (
            await db.query(
              `SELECT count(*) FILTER (WHERE "Seen" IS NULL)::integer AS unread,
                      count(*) FILTER (WHERE "Seen" IS NOT NULL)::integer AS read
               FROM public."UserNotifications" WHERE "IdentityUserId"=$1`,
              [hostAdminId],
            )
          ).rows[0]!;
          await db.query(
            `INSERT INTO public."NotificationCategories" ("Id", "Name", "Style") VALUES ($1, 'Тестовая категория', 'info')`,
            [notificationCategoryId],
          );
          await db.query(
            `INSERT INTO public."NotificationStatuses" ("Id", "Name", "DisplayName", "Style", "DisplayNameMany", "Icon", "Status") VALUES
               ($1, 'Unread', 'Непрочитано', 'warning', 'Непрочитанные', 'bell', 0),
               ($2, 'Read', 'Прочитано', 'muted', 'Прочитанные', 'check', 1),
               ($3, 'All', 'Все', 'default', 'Все', 'bell', 2)`,
            [unreadStatusId, readStatusId, allStatusId],
          );
          await db.query(
            `INSERT INTO public."UserNotifications" ("Id", "Title", "Seen", "IdentityUserId", "NotificationCategoryId", "CreationTime", "Url") VALUES
               ($1, $2, NULL, $3, $4, now(), '/tickets/1'),
               ($5, $6, now(), $3, $4, now(), NULL),
               ($7, $2, NULL, $8, $4, now(), NULL)`,
            [
              ownUnreadNotificationId,
              notificationTitle,
              hostAdminId,
              notificationCategoryId,
              ownReadNotificationId,
              notificationTitle + ' прочитано',
              foreignNotificationId,
              adminId,
            ],
          );
          const notificationList = await api(
            `/notifications?search=${encodeURIComponent(notificationTitle)}&read=all&take=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            notificationList.status,
            200,
            JSON.stringify(notificationList.body),
          );
          assert.equal(notificationList.body.totalCount, 2);
          assert.equal(notificationList.body.items[0].IdentityUserId, hostAdminId);
          assert.equal(notificationList.body.items[0].CategoryName, 'Тестовая категория');
          assert.equal(
            notificationList.body.items[0].CategoryNotificationName,
            'Тестовая категория',
          );
          assert.equal(notificationList.body.items[0].CategoryNotificationStyle, 'info');
          assert.equal(
            notificationList.body.items[0].StatusNotificationId,
            '00000000-0000-0000-0000-000000000000',
          );
          const legacyNotificationList = await api(
            `/notifications?IdentityUserId=${adminId}&NotificationStatusId=${unreadStatusId}&NotificationCategoryId=${notificationCategoryId}&Title=${encodeURIComponent(notificationTitle)}&skipCount=0&maxResultCount=10&Sorting=CreationTime%20desc`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(legacyNotificationList.status, 200);
          assert.equal(legacyNotificationList.body.totalCount, 1);
          assert.equal(legacyNotificationList.body.items[0].IdentityUserId, hostAdminId);
          const notificationCount = await api(
            `/notifications/count?search=${encodeURIComponent(notificationTitle)}&read=all`,
            'GET',
            undefined,
            adminToken,
          );
          assert.deepEqual(notificationCount.body, { totalCount: 2 });
          const notificationCountByStatus = await api(
            `/notifications/count?search=${encodeURIComponent(notificationTitle)}&statusId=${unreadStatusId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.deepEqual(notificationCountByStatus.body, { totalCount: 1 });
          const categoryList = await api(
            '/notifications/categories',
            'GET',
            undefined,
            adminToken,
          );
          assert.ok(
            categoryList.body.some((item: any) => item.Id === notificationCategoryId),
          );
          const notificationStatuses = await api(
            '/notifications/statuses',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(notificationStatuses.status, 200);
          assert.equal(
            notificationStatuses.body.find((item: any) => item.Id === unreadStatusId)
              .Count,
            Number(notificationBaseline.unread) + 1,
          );
          assert.equal(
            notificationStatuses.body.find((item: any) => item.Id === readStatusId).Count,
            Number(notificationBaseline.read) + 1,
          );
          assert.equal(
            notificationStatuses.body.find((item: any) => item.Id === allStatusId).Count,
            Number(notificationBaseline.unread) + Number(notificationBaseline.read) + 2,
          );
          const notificationId = notificationList.body.items.find(
            (item: any) => item.Seen === null,
          ).Id;
          const markNotificationRead = await api(
            `/notifications/${notificationId}/read`,
            'POST',
            {},
            adminToken,
          );
          assert.equal(markNotificationRead.status, 201);
          const ownNotification = await api(
            `/notifications/${notificationId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(ownNotification.status, 200);
          assert.ok(ownNotification.body.Seen);
          const foreignNotification = await api(
            `/notifications/${foreignNotificationId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(foreignNotification.status, 404);
          customerTenantId = tenantId;
          customerTenantLogin = input.adminLogin;
          customerTenantPassword = input.adminPassword;

          const tenant = (
            await db.query('SELECT * FROM public."AbpTenants" WHERE "Id" = $1', [
              tenantId,
            ])
          ).rows[0]!;
          const organization = (
            await db.query('SELECT * FROM public."TenantProfiles" WHERE "Id" = $1', [
              tenantId,
            ])
          ).rows[0]!;
          assert.equal(tenant.Name, tenantId);
          assert.equal(organization.ShortName, input.shortName);
          assert.equal(organization.IsActive, true);
          assert.equal(organization.ContactUserProfileId, adminId);
          const managerProfileId = randomUUID();
          await db.query(
            `INSERT INTO public."CustomerUserProfiles"
              ("Id", "IdentityUserId", "FirstName", "LastName", "TenantId", "ExtraProperties", "ConcurrencyStamp", "CreationTime")
             VALUES ($1, $2, 'Host', 'Manager', NULL, '{}', $3, now())`,
            [managerProfileId, hostAdminId, randomUUID()],
          );
          const allCustomerProfiles = await api(
            '/users/customer-profiles',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(allCustomerProfiles.status, 200);
          assert.ok(
            allCustomerProfiles.body.some(
              (profile: any) =>
                profile.Id === managerProfileId &&
                profile.TenantId === null &&
                profile.UserName === 'admin',
            ),
          );
          assert.ok(
            allCustomerProfiles.body.some(
              (profile: any) =>
                profile.Id === organization.ContactUserProfileId &&
                profile.TenantId === tenantId,
            ),
          );
          assert.equal(
            (
              await api(
                `/customers/${tenantId}/managers?skipCount=0&maxResultCount=10`,
                'GET',
              )
            ).status,
            401,
            'manager list requires authentication',
          );
          const managersBefore = await api(
            `/customers/${tenantId}/managers?skipCount=0&maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(managersBefore.status, 200, JSON.stringify(managersBefore.body));
          assert.deepEqual(managersBefore.body, { totalCount: 0, items: [] });
          const tenantProfileManager = await api(
            `/customers/${tenantId}/managers`,
            'POST',
            { managerId: organization.ContactUserProfileId },
            adminToken,
          );
          assert.equal(tenantProfileManager.status, 400);
          const addedManager = await api(
            `/customers/${tenantId}/managers`,
            'POST',
            { managerId: managerProfileId },
            adminToken,
          );
          assert.equal(addedManager.status, 201, JSON.stringify(addedManager.body));
          const managerPage = await api(
            `/customers/${tenantId}/managers?skipCount=0&maxResultCount=1`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(managerPage.body.totalCount, 1);
          assert.equal(managerPage.body.items.length, 1);
          assert.equal(managerPage.body.items[0].id, managerProfileId);
          assert.equal(managerPage.body.items[0].firstName, 'Host');
          assert.equal(managerPage.body.items[0].isActive, true);
          const removedManager = await api(
            `/customers/${tenantId}/managers/${managerProfileId}`,
            'DELETE',
            undefined,
            adminToken,
          );
          assert.equal(removedManager.status, 200);
          assert.deepEqual(removedManager.body, { success: true });
          assert.equal(
            (
              await api(
                `/customers/${tenantId}/managers/${managerProfileId}`,
                'DELETE',
                undefined,
                adminToken,
              )
            ).status,
            200,
            'deleting a missing manager link is a no-op',
          );
          await db.query('DELETE FROM public."CustomerUserProfiles" WHERE "Id" = $1', [
            managerProfileId,
          ]);
          assert.deepEqual(
            (
              await db.query(
                'SELECT "Code", "Title" FROM public."ContractStatuses" WHERE "TenantId" = $1 ORDER BY "Code"',
                [tenantId],
              )
            ).rows,
            [
              { Code: 'cancel', Title: 'Отменен' },
              { Code: 'complete', Title: 'Завершен' },
              { Code: 'draft', Title: 'Черновик' },
              { Code: 'in progress', Title: 'В ходе выполнения' },
            ],
          );
          const clientGrants = (
            await db.query(
              'SELECT "Name" FROM public."AbpPermissionGrants" WHERE "TenantId" = $1 AND "ProviderName" = \'R\' AND "ProviderKey" = \'Клиент\' ORDER BY "Name"',
              [tenantId],
            )
          ).rows.map((row) => row.Name);
          assert.deepEqual(clientGrants, [...clientPermissions].sort());
          assert.equal(
            (
              await db.query(
                'SELECT 1 FROM public."AbpSecurityLogs" WHERE "Action" = \'CustomerCreated\' AND "ExtraProperties"::jsonb ->> \'targetId\' = $1',
                [tenantId],
              )
            ).rowCount,
            1,
          );

          const listed = await api(
            '/customers?searchShortName=' + encodeURIComponent(input.shortName),
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(listed.status, 200, JSON.stringify(listed.body));
          assert.equal(listed.body.totalCount, 1);
          assert.equal(listed.body.items[0].id, tenantId);
          assert.equal(listed.body.items[0].contractOwner.id, adminId);
          const regionId = randomUUID();
          const regionName = `Фильтр региона ${randomUUID()}`;
          await db.query(
            'INSERT INTO public."Regions" ("Id", "Name", "Code") VALUES ($1, $2, $3)',
            [regionId, regionName, 'test-region-code'],
          );
          await db.query(
            'UPDATE public."TenantProfiles" SET "RegionId"=$2 WHERE "Id"=$1',
            [tenantId, regionId],
          );
          const regionMatches = await api(
            `/customers?searchRegion=${encodeURIComponent(regionName)}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(regionMatches.status, 200, JSON.stringify(regionMatches.body));
          assert.equal(regionMatches.body.totalCount, 1);
          const regionsCatalog = await api(
            '/catalogs/regions',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(regionsCatalog.status, 200, JSON.stringify(regionsCatalog.body));
          assert.ok(
            regionsCatalog.body.items.some((region: any) => region.id === regionId),
          );
          assert.deepEqual(
            regionsCatalog.body.items.find((region: any) => region.id === regionId),
            { id: regionId, name: regionName, code: 'test-region-code' },
          );

          const directoryServicePackageId = randomUUID();
          const contractId = randomUUID();
          const contractStatus = await db.query(
            'SELECT "Id" FROM public."ContractStatuses" WHERE "TenantId"=$1 AND "Code"=\'in progress\' LIMIT 1',
            [tenantId],
          );
          await db.query(
            'INSERT INTO public."ServicePackages" ("Id", "Name", "Style") VALUES ($1, $2, $3)',
            [directoryServicePackageId, 'Фильтрованный пакет', 'color:#ffffff;'],
          );
          await db.query(
            `INSERT INTO public."Contracts" ("Id", "Name", "ContractStartDate", "CreationTime", "StatusId", "TenantId", "ContractFinishDate", "IsDeleted", "IsDraft")
             VALUES ($1, $2, now(), now(), $3, $4, now()+interval '10 days', false, false)`,
            [contractId, 'Контракт фильтра пакета', contractStatus.rows[0]!.Id, tenantId],
          );
          await db.query(
            `INSERT INTO public."ContractServicePackages" ("ContractId", "ServicePackageId", "ContractStartDate", "ContractFinishDate")
             VALUES ($1, $2, now(), now()+interval '10 days')`,
            [contractId, directoryServicePackageId],
          );
          const packageMatches = await api(
            `/customers?searchServicePackageId=${directoryServicePackageId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(packageMatches.status, 200, JSON.stringify(packageMatches.body));
          assert.equal(packageMatches.body.totalCount, 1);
          const packagesCatalog = await api(
            '/catalogs/customer-service-packages',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(packagesCatalog.status, 200, JSON.stringify(packagesCatalog.body));
          assert.ok(
            packagesCatalog.body.items.some(
              (item: any) => item.id === directoryServicePackageId,
            ),
          );
          await db.query(
            'UPDATE public."ContractServicePackages" SET "ContractFinishDate"=now()-interval \'1 day\' WHERE "ContractId"=$1 AND "ServicePackageId"=$2',
            [contractId, directoryServicePackageId],
          );
          const expiredPackageMatches = await api(
            `/customers?searchServicePackageId=${directoryServicePackageId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(expiredPackageMatches.status, 200);
          assert.equal(expiredPackageMatches.body.totalCount, 0);
          await db.query('DELETE FROM public."Contracts" WHERE "Id"=$1', [contractId]);
          await db.query('DELETE FROM public."ServicePackages" WHERE "Id"=$1', [
            directoryServicePackageId,
          ]);
          await db.query(
            'UPDATE public."TenantProfiles" SET "RegionId"=NULL WHERE "Id"=$1',
            [tenantId],
          );
          const detail = await api(
            '/customers/' + tenantId,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(detail.status, 200);
          assert.equal(detail.body.organizationName, input.longName);
          const users = await api(
            `/customers/${tenantId}/users?searchLastName=${encodeURIComponent('Иванов')}&skipCount=0&maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(users.status, 200, JSON.stringify(users.body));
          assert.equal(users.body.totalCount, 1);
          assert.equal(users.body.items[0].identityUserId, adminId);
          assert.equal(users.body.items[0].lastName, 'Иванов');
          assert.equal(users.body.items[0].firstName, 'Иван');
          const searchedUsers = await api(
            `/customers/${tenantId}/users?searchStr=${encodeURIComponent('Иванов')}&maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(searchedUsers.status, 200);
          assert.equal(searchedUsers.body.totalCount, 1);

          const ticketTypeId = randomUUID();
          const ticketStatusId = randomUUID();
          await db.query(
            'INSERT INTO public."TicketTypes" ("Id", "Name") VALUES ($1, $2)',
            [ticketTypeId, 'Тестовый тип'],
          );
          await db.query(
            'INSERT INTO public."TicketStatuses" ("Id", "Name") VALUES ($1, $2)',
            [ticketStatusId, 'Тестовый статус'],
          );
          const ticket = await db.query(
            `INSERT INTO public."Tickets" ("Subject", "Description", "AttachmentsCount", "TicketTypeId", "TicketStatusId", "TenantId", "CreatorId", "CreationTime")
             VALUES ('Тема заявки', 'Описание', 0, $1, $2, $3, $4, now()) RETURNING "Id"`,
            [ticketTypeId, ticketStatusId, tenantId, adminId],
          );
          const ticketId = ticket.rows[0]!.Id;
          const employeeProfileId = randomUUID();
          await db.query(
            `INSERT INTO public."EmployeeProfiles" ("Id","FirstName","LastName","IdentityUserId","ExtraProperties","ConcurrencyStamp","CreationTime","Email")
             VALUES ($1,'Администратор','Тестовый',$2,'','',now(),'admin@test.example')`,
            [employeeProfileId, hostAdminId],
          );
          const messageNotificationCount = await db.query(
            `SELECT count(*)::integer AS count FROM public."UserNotifications" WHERE "IdentityUserId"=$1`,
            [adminId],
          );
          const createdMessage = await api(
            `/tickets/${ticketId}/messages`,
            'POST',
            { comment: '  Сообщение из Nest  ' },
            adminToken,
          );
          assert.equal(createdMessage.status, 201, JSON.stringify(createdMessage.body));
          assert.equal(createdMessage.body.Comment, 'Сообщение из Nest');
          assert.equal(createdMessage.body.CreatorId, hostAdminId);
          const listedMessages = await api(
            `/tickets/${ticketId}/messages?skip=0&take=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(listedMessages.status, 200, JSON.stringify(listedMessages.body));
          assert.equal(listedMessages.body.totalCount, 1);
          assert.equal(listedMessages.body.items[0].CreatorFirstName, 'Администратор');
          assert.equal(
            (
              await api(
                `/tickets/${ticketId}/messages/count`,
                'GET',
                undefined,
                adminToken,
              )
            ).body,
            1,
          );
          assert.equal(
            (
              await api(
                `/tickets/${ticketId}/messages/exists`,
                'GET',
                undefined,
                adminToken,
              )
            ).body,
            true,
          );
          assert.equal(
            (
              await api(
                `/tickets/${ticketId}/messages?sorting=Comment%20DROP%20TABLE`,
                'GET',
                undefined,
                adminToken,
              )
            ).status,
            400,
          );
          assert.equal(
            Number(
              (
                await db.query(
                  `SELECT count(*)::integer AS count FROM public."UserNotifications" WHERE "IdentityUserId"=$1`,
                  [adminId],
                )
              ).rows[0]!.count,
            ),
            Number(messageNotificationCount.rows[0]!.count) + 1,
          );
          const createdMessageNotification = await db.query(
            `SELECT "Title","Url","IdentityUserId","CreatorId","NotificationCategoryId"
             FROM public."UserNotifications"
             WHERE "IdentityUserId"=$1 AND "CreatorId"=$2 AND "Title"=$3
             ORDER BY "CreationTime" DESC LIMIT 1`,
            [adminId, hostAdminId, `Сообщение по заявке ${ticketId}`],
          );
          assert.deepEqual(createdMessageNotification.rows[0], {
            Title: `Сообщение по заявке ${ticketId}`,
            Url: `/client/ticket?id=${ticketId}`,
            IdentityUserId: adminId,
            CreatorId: hostAdminId,
            NotificationCategoryId: null,
          });
          const failureReplyTicket = await db.query(
            `INSERT INTO public."Tickets" ("Subject","Description","AttachmentsCount","TicketTypeId","TicketStatusId","TenantId","CreatorId","CreationTime")
             VALUES ('Откат уведомления','Описание',0,$1,$2,$3,$4,now()) RETURNING "Id"`,
            [ticketTypeId, ticketStatusId, tenantId, adminId],
          );
          const failureReplyTicketId = failureReplyTicket.rows[0]!.Id as string;
          await db.query(
            `CREATE OR REPLACE FUNCTION backend.test_reject_reply_notification()
             RETURNS trigger LANGUAGE plpgsql AS $$
             BEGIN
               IF NEW."Title" = 'Ответ по заявке ${failureReplyTicketId}' THEN
                 RAISE EXCEPTION 'forced reply notification failure';
               END IF;
               RETURN NEW;
             END;
             $$`,
          );
          await db.query(
            `CREATE TRIGGER test_reject_reply_notification
             BEFORE INSERT ON public."UserNotifications"
             FOR EACH ROW EXECUTE FUNCTION backend.test_reject_reply_notification()`,
          );
          let failedReply: Awaited<ReturnType<typeof api>>;
          try {
            failedReply = await api(
              `/tickets/${failureReplyTicketId}/reply`,
              'POST',
              { description: 'Проверка отката ответа' },
              adminToken,
            );
          } finally {
            await db.query(
              'DROP TRIGGER IF EXISTS test_reject_reply_notification ON public."UserNotifications"',
            );
            await db.query(
              'DROP FUNCTION IF EXISTS backend.test_reject_reply_notification()',
            );
          }
          assert.equal(failedReply!.status, 500);
          const rolledBackReplyHistory = await db.query<{ count: number }>(
            `SELECT count(*)::integer AS count FROM public."TicketHistory" WHERE "TicketId"=$1`,
            [failureReplyTicketId],
          );
          const rolledBackReplyNotification = await db.query<{
            count: number;
          }>(
            `SELECT count(*)::integer AS count FROM public."UserNotifications"
             WHERE "IdentityUserId"=$1 AND "Title"=$2`,
            [adminId, `Ответ по заявке ${failureReplyTicketId}`],
          );
          assert.equal(rolledBackReplyHistory.rows[0]!.count, 0);
          assert.equal(rolledBackReplyNotification.rows[0]!.count, 0);
          await db.query('DELETE FROM public."Tickets" WHERE "Id"=$1', [
            failureReplyTicketId,
          ]);
          const selfAuthoredTicket = await db.query(
            `INSERT INTO public."Tickets" ("Subject","Description","AttachmentsCount","TicketTypeId","TicketStatusId","TenantId","CreatorId","CreationTime")
             VALUES ('Заявка автора ответа','Описание',0,$1,$2,$3,$4,now()) RETURNING "Id"`,
            [ticketTypeId, ticketStatusId, null, hostAdminId],
          );
          const ownNotificationCountBeforeReply = await db.query(
            `SELECT count(*)::integer AS count FROM public."UserNotifications" WHERE "IdentityUserId"=$1`,
            [hostAdminId],
          );
          const selfAuthoredReply = await api(
            `/tickets/${selfAuthoredTicket.rows[0]!.Id}/reply`,
            'POST',
            { description: 'Ответ самому себе не нужен' },
            adminToken,
          );
          assert.equal(
            selfAuthoredReply.status,
            201,
            JSON.stringify(selfAuthoredReply.body),
          );
          const ownNotificationCountAfterReply = await db.query(
            `SELECT count(*)::integer AS count FROM public."UserNotifications" WHERE "IdentityUserId"=$1`,
            [hostAdminId],
          );
          assert.equal(
            ownNotificationCountAfterReply.rows[0]!.count,
            ownNotificationCountBeforeReply.rows[0]!.count,
            'a ticket creator does not receive a reply notification for their own response',
          );
          await db.query('DELETE FROM public."TicketHistory" WHERE "TicketId"=$1', [
            selfAuthoredTicket.rows[0]!.Id,
          ]);
          await db.query('DELETE FROM public."Tickets" WHERE "Id"=$1', [
            selfAuthoredTicket.rows[0]!.Id,
          ]);
          const tenantSession = await login(
            input.adminLogin,
            input.adminPassword,
            tenantId,
          );
          assert.equal(tenantSession.status, 200, JSON.stringify(tenantSession.body));
          const tenantTicketToken = tenantSession.body.token as string;
          const storyImageBytes = Buffer.from('89504e470d0a1a0a', 'hex');
          const storyImageForm = new FormData();
          storyImageForm.append(
            'file',
            new Blob([storyImageBytes], { type: 'image/png' }),
            'cover.png',
          );
          const storyImageResponse = await fetch(base + '/api/assets/stories', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + adminToken },
            body: storyImageForm,
          });
          const uploadedStoryImage = await storyImageResponse.json();
          assert.equal(
            storyImageResponse.status,
            201,
            JSON.stringify(uploadedStoryImage),
          );
          assert.equal(uploadedStoryImage.Id, uploadedStoryImage.id);
          const downloadedStoryImage = await rawApi(
            `/assets/stories/${uploadedStoryImage.Id}`,
            adminToken,
          );
          assert.equal(downloadedStoryImage.status, 200);
          assert.equal(downloadedStoryImage.headers.get('content-type'), 'image/png');
          assert.deepEqual(
            Buffer.from(await downloadedStoryImage.arrayBuffer()),
            storyImageBytes,
          );

          const activeStory = await api(
            '/stories',
            'POST',
            {
              CoverImageUrl: uploadedStoryImage.url,
              OrderIndex: 3,
              GroupName: 'portal',
              Name: 'История из Nest',
              Status: 1,
            },
            adminToken,
          );
          assert.equal(activeStory.status, 201, JSON.stringify(activeStory.body));
          const archivedStory = await api(
            '/stories',
            'POST',
            {
              CoverImageUrl: null,
              OrderIndex: 4,
              GroupName: 'portal',
              Name: 'Архивная история',
              Status: 0,
            },
            adminToken,
          );
          assert.equal(archivedStory.status, 201);
          assert.equal(archivedStory.body.CoverImageUrl, null);
          const forbiddenStoryCreate = await api(
            '/stories',
            'POST',
            {
              CoverImageUrl: '',
              OrderIndex: 0,
              GroupName: 'portal',
              Name: 'Не разрешено',
              Status: 1,
            },
            tenantTicketToken,
          );
          assert.equal(forbiddenStoryCreate.status, 403);
          const tenantStoryList = await api(
            '/stories?take=20',
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(tenantStoryList.status, 200, JSON.stringify(tenantStoryList.body));
          assert.ok(
            tenantStoryList.body.items.some(
              (item: any) => item.Id === activeStory.body.Id,
            ),
          );
          assert.ok(
            !tenantStoryList.body.items.some(
              (item: any) => item.Id === archivedStory.body.Id,
            ),
          );
          const groupedStories = await api(
            '/stories/client/group/portal',
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(groupedStories.status, 200);
          assert.ok(
            groupedStories.body.some((item: any) => item.Id === activeStory.body.Id),
          );
          assert.ok(
            !groupedStories.body.some((item: any) => item.Id === archivedStory.body.Id),
          );
          const completeStories = await api(
            '/stories/client/all',
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.ok(
            completeStories.body.some((item: any) => item.Id === archivedStory.body.Id),
          );
          assert.equal(
            completeStories.body.find((item: any) => item.Id === activeStory.body.Id)
              .Slides.length,
            0,
          );
          const anonymousCompleteStories = await api('/stories/client/all', 'GET');
          assert.equal(anonymousCompleteStories.status, 200);
          assert.ok(
            anonymousCompleteStories.body.some(
              (item: any) => item.Id === archivedStory.body.Id,
            ),
            'legacy StoriesClientAppService.GetListStories has no authorization attribute',
          );
          const storyManagementList = await api(
            '/stories/management?skipCount=0&maxResultCount=100&Sorting=OrderIndex%20asc',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(storyManagementList.status, 200);
          assert.ok(
            storyManagementList.body.items.some(
              (item: any) => item.Id === activeStory.body.Id,
            ),
          );
          const lowerCaseStorySort = await api(
            '/stories/management?skipCount=0&maxResultCount=10&sorting=groupName%20asc',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(lowerCaseStorySort.status, 200);
          const createdSlide = await api(
            `/stories/${activeStory.body.Id}/slides`,
            'POST',
            {
              StoryId: activeStory.body.Id,
              ImageUrl: 'https://images.test/slide-z',
              OrderIndex: 1,
            },
            adminToken,
          );
          assert.equal(createdSlide.status, 201, JSON.stringify(createdSlide.body));
          const sortedSlideUrls = Array.from(
            { length: 11 },
            (_, index) => `https://images.test/slide-${String.fromCharCode(97 + index)}`,
          );
          for (const [index, imageUrl] of sortedSlideUrls.entries()) {
            const additionalSlide = await api(
              `/stories/${activeStory.body.Id}/slides`,
              'POST',
              { ImageUrl: imageUrl, OrderIndex: index + 2 },
              adminToken,
            );
            assert.equal(additionalSlide.status, 201);
          }
          const storySlides = await api(
            `/stories/${activeStory.body.Id}/slides?skip=0&take=10`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(storySlides.status, 200);
          assert.equal(storySlides.body.totalCount, 12);
          assert.equal(storySlides.body.items.length, 10);
          assert.equal(storySlides.body.items[0].Id, createdSlide.body.Id);
          const storySlideDetails = await api(
            `/stories/${activeStory.body.Id}/slides/${createdSlide.body.Id}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(storySlideDetails.status, 200);
          const movedSlide = await api(
            `/stories/${activeStory.body.Id}/slides/${createdSlide.body.Id}`,
            'PATCH',
            { OrderIndex: 2 },
            adminToken,
          );
          assert.equal(movedSlide.status, 200);
          assert.equal(movedSlide.body.OrderIndex, 2);
          const updatedStory = await api(
            `/stories/${activeStory.body.Id}`,
            'PATCH',
            { GroupName: 'updated-portal' },
            adminToken,
          );
          assert.equal(updatedStory.status, 200);
          assert.equal(updatedStory.body.GroupName, 'updated-portal');
          const managementSlides = await api(
            `/stories/management/${activeStory.body.Id}/sliders?skipCount=0&maxResultCount=10&sorting=imageUrl%20asc`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(managementSlides.status, 200);
          assert.equal(managementSlides.body.totalCount, 12);
          assert.equal(managementSlides.body.items.length, 10);
          assert.equal(managementSlides.body.items[0].ImageUrl, sortedSlideUrls[0]);
          const managementSlidesPageTwo = await api(
            `/stories/management/${activeStory.body.Id}/sliders?skipCount=10&maxResultCount=10&sorting=imageUrl%20asc`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(managementSlidesPageTwo.status, 200);
          assert.equal(managementSlidesPageTwo.body.items.length, 2);
          assert.equal(
            managementSlidesPageTwo.body.items[1].ImageUrl,
            'https://images.test/slide-z',
          );
          const removedStory = await api(
            `/stories/${activeStory.body.Id}`,
            'DELETE',
            undefined,
            adminToken,
          );
          assert.deepEqual(removedStory.body, { ok: true });
          assert.equal(
            (
              await db.query('SELECT 1 FROM public."Stories" WHERE "Id"=$1', [
                activeStory.body.Id,
              ])
            ).rowCount,
            0,
          );
          assert.ok(
            Number(
              (
                await db.query(
                  `SELECT count(*)::integer AS count FROM public."NextJobs" WHERE "Kind"='story.delete-image'`,
                )
              ).rows[0]!.count,
            ) >= 3,
          );
          const removedArchivedStory = await api(
            `/stories/${archivedStory.body.Id}`,
            'DELETE',
            undefined,
            adminToken,
          );
          assert.deepEqual(removedArchivedStory.body, { ok: true });
          const unauthorizedStories = await api('/stories', 'GET');
          assert.equal(unauthorizedStories.status, 401);
          const listTagId = '00000000-0000-4000-8000-000000000001';
          const secondListTagId = '00000000-0000-4000-8000-000000000002';
          await db.query(
            'INSERT INTO public."Tags" ("Id", "Name") VALUES ($1, $2), ($3, $4)',
            [listTagId, 'Тег списка первый', secondListTagId, 'Тег списка второй'],
          );
          await db.query(
            'INSERT INTO public."TicketTags" ("TicketId", "TagId") VALUES ($1, $2), ($1, $3)',
            [ticketId, listTagId, secondListTagId],
          );
          const allTags = await api(
            '/tags/popular-by-ticket-tag',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(allTags.status, 200, JSON.stringify(allTags.body));
          assert.ok(allTags.body.some((tag: any) => tag.id === listTagId));
          const createdTag = await api(
            '/tags',
            'POST',
            { Name: 'Тег сценария заявки' },
            adminToken,
          );
          assert.equal(createdTag.status, 201, JSON.stringify(createdTag.body));
          const attachedTag = await api(
            `/tickets/${ticketId}/tags`,
            'POST',
            { TagName: 'Тег сценария заявки', TicketId: Number(ticketId) },
            adminToken,
          );
          assert.equal(attachedTag.status, 201, JSON.stringify(attachedTag.body));
          assert.equal(attachedTag.body.id, createdTag.body.id);
          await api(
            `/tickets/${ticketId}/tags`,
            'POST',
            { tagId: createdTag.body.id },
            adminToken,
          );
          const ticketTags = await api(
            `/tickets/${ticketId}/tags`,
            'GET',
            undefined,
            adminToken,
          );
          assert.ok(ticketTags.body.some((tag: any) => tag.id === createdTag.body.id));
          assert.equal(
            (
              await db.query(
                'SELECT count(*)::integer AS count FROM public."TicketTags" WHERE "TicketId"=$1 AND "TagId"=$2',
                [ticketId, createdTag.body.id],
              )
            ).rows[0]!.count,
            1,
            'Adding an existing ticket tag is idempotent.',
          );
          const removedTag = await api(
            `/tickets/${ticketId}/tags/${createdTag.body.id}`,
            'DELETE',
            undefined,
            adminToken,
          );
          assert.equal(removedTag.status, 200, JSON.stringify(removedTag.body));
          assert.equal(
            (
              await db.query(
                'SELECT count(*)::integer AS count FROM public."TicketTags" WHERE "TicketId"=$1 AND "TagId"=$2',
                [ticketId, createdTag.body.id],
              )
            ).rows[0]!.count,
            0,
          );
          await db.query(
            'UPDATE public."Tickets" SET "DueDate"=now()+interval \'10 days\', "ResponsibleId"=$2 WHERE "Id"=$1',
            [ticketId, employeeProfileId],
          );
          let answeredForEmployeeList = await db.query<{ Id: string }>(
            `SELECT "Id" FROM public."TicketStatuses" WHERE lower("Name")='answered' LIMIT 1`,
          );
          if (!answeredForEmployeeList.rows[0]) {
            answeredForEmployeeList = await db.query(
              `INSERT INTO public."TicketStatuses" ("Id","Name") VALUES ($1,'Answered') RETURNING "Id"`,
              [randomUUID()],
            );
          }
          const employeeActiveFilter = await api(
            `/tickets?responsibleId=${employeeProfileId}&statusGroup=active&searchTicketId=${ticketId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            employeeActiveFilter.status,
            200,
            JSON.stringify(employeeActiveFilter.body),
          );
          assert.equal(employeeActiveFilter.body.totalCount, 1);
          await db.query(
            'UPDATE public."Tickets" SET "TicketStatusId"=$2 WHERE "Id"=$1',
            [ticketId, answeredForEmployeeList.rows[0]!.Id],
          );
          const employeeClosedFilter = await api(
            `/tickets?statusGroup=closed&searchTicketId=${ticketId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            employeeClosedFilter.status,
            200,
            JSON.stringify(employeeClosedFilter.body),
          );
          assert.equal(employeeClosedFilter.body.totalCount, 1);
          await db.query(
            'UPDATE public."Tickets" SET "TicketStatusId"=$2 WHERE "Id"=$1',
            [ticketId, ticketStatusId],
          );
          const employeeStatusGroupRejectsUnknown = await api(
            '/tickets?statusGroup=archived',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(employeeStatusGroupRejectsUnknown.status, 400);
          const legacyListFilters = [
            `identityUserId=${adminId}`,
            `managerId=${randomUUID()}`,
            `servicePackageId=${randomUUID()}`,
            `searchServicePackageId=${randomUUID()}`,
            `searchTicketId=${ticketId}`,
            `searchSubject=${encodeURIComponent('Тема заявки')}`,
            `searchTagId=${listTagId}`,
            `searchCreatorFullName=${encodeURIComponent('Иванов Иван')}`,
            `searchResponsibleFullName=${encodeURIComponent('Тестовый')}`,
            `searchCustomerShortName=${encodeURIComponent(input.shortName)}`,
            `searchCustomerLongName=${encodeURIComponent(input.longName)}`,
            'searchCreationTime=2000-01-01T00%3A00%3A00.000Z',
            'searchDueDate=2000-01-01T00%3A00%3A00.000Z',
            `searchTicketTypeId=${ticketTypeId}`,
            `searchTicketSectionId=${randomUUID()}`,
            `searchTicketStatusId=${ticketStatusId}`,
            `ticketStatusId=${ticketStatusId}`,
            `responsibleId=${employeeProfileId}`,
            `searchStr=${encodeURIComponent(input.shortName)}`,
          ];
          for (const filter of legacyListFilters) {
            const filtered = await api(
              `/tickets?${filter}&skip=0&take=10`,
              'GET',
              undefined,
              adminToken,
            );
            assert.equal(
              filtered.status,
              200,
              `${filter}: ${JSON.stringify(filtered.body)}`,
            );
            if (
              filter.startsWith('managerId=') ||
              filter.startsWith('servicePackageId=') ||
              filter.startsWith('searchServicePackageId=') ||
              filter.startsWith('searchTicketSectionId=')
            )
              assert.equal(filtered.body.totalCount, 0, filter);
            else assert.equal(filtered.body.totalCount, 1, filter);
          }
          const customerUserTickets = await api(
            `/tickets?tenantId=${tenantId}&identityUserId=${adminId}&searchSubject=${encodeURIComponent('Тема заявки')}&skipCount=0&maxResultCount=10&sorting=${encodeURIComponent('creationTime desc')}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            customerUserTickets.status,
            200,
            JSON.stringify(customerUserTickets.body),
          );
          assert.equal(customerUserTickets.body.totalCount, 1);
          assert.equal(String(customerUserTickets.body.items[0].Id), ticketId);
          assert.equal(customerUserTickets.body.items[0].Subject, 'Тема заявки');
          const previousResponsibleManager = await db.query(
            `SELECT "ResponsibleManagerId" FROM public."TenantProfiles" WHERE "Id"=$1`,
            [tenantId],
          );
          await db.query(
            `UPDATE public."TenantProfiles" SET "ResponsibleManagerId"=$2 WHERE "Id"=$1`,
            [tenantId, employeeProfileId],
          );
          const responsibleManagerMatch = await api(
            `/customers?searchResponsibleManager=${encodeURIComponent('Тестовый')}&searchResponsibleManagerId=${hostAdminId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            responsibleManagerMatch.status,
            200,
            JSON.stringify(responsibleManagerMatch.body),
          );
          assert.equal(responsibleManagerMatch.body.totalCount, 1);
          const exactResponsibleManagerMiss = await api(
            `/customers?searchResponsibleManager=${encodeURIComponent('Тестовый ')}&searchResponsibleManagerId=${hostAdminId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(exactResponsibleManagerMiss.status, 200);
          assert.equal(exactResponsibleManagerMiss.body.totalCount, 0);
          const managerCustomer = await db.query(
            `SELECT "ShortName","LongName" FROM public."TenantProfiles" WHERE "Id"=$1`,
            [tenantId],
          );
          const managerExportQuery = new URLSearchParams({
            'Search.SearchStr': String(managerCustomer.rows[0]!.LongName),
            'Search.ResponsibleManager': 'Тестовый',
            'Search.ResponsibleManagerId': hostAdminId,
          });
          const managerExport = await rawApi(
            `/reports/customers?${managerExportQuery}`,
            adminToken,
          );
          assert.equal(managerExport.status, 200);
          const managerWorkbook = new ExcelJS.Workbook();
          await managerWorkbook.xlsx.load(
            Buffer.from(await managerExport.arrayBuffer()) as unknown as Parameters<
              typeof managerWorkbook.xlsx.load
            >[0],
          );
          const managerSheet = managerWorkbook.worksheets[0]!;
          assert.equal(managerSheet.rowCount, 2);
          assert.equal(
            managerSheet.getCell('A2').text,
            managerCustomer.rows[0]!.ShortName,
          );

          const unmatchedManagerQuery = new URLSearchParams(managerExportQuery);
          unmatchedManagerQuery.set(
            'Search.ResponsibleManagerId',
            '00000000-0000-0000-0000-000000000000',
          );
          const unmatchedManagerExport = await rawApi(
            `/reports/customers?${unmatchedManagerQuery}`,
            adminToken,
          );
          assert.equal(unmatchedManagerExport.status, 200);
          const unmatchedManagerWorkbook = new ExcelJS.Workbook();
          await unmatchedManagerWorkbook.xlsx.load(
            Buffer.from(
              await unmatchedManagerExport.arrayBuffer(),
            ) as unknown as Parameters<typeof unmatchedManagerWorkbook.xlsx.load>[0],
          );
          assert.equal(unmatchedManagerWorkbook.worksheets[0]!.rowCount, 1);
          const directManagerMatch = await api(
            `/tickets?managerId=${employeeProfileId}&searchTicketId=${ticketId}&skip=0&take=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(directManagerMatch.status, 200);
          assert.equal(directManagerMatch.body.totalCount, 1);
          assert.equal(String(directManagerMatch.body.items[0].Id), String(ticketId));
          await db.query(
            `UPDATE public."TenantProfiles" SET "ResponsibleManagerId"=$2 WHERE "Id"=$1`,
            [tenantId, previousResponsibleManager.rows[0]!.ResponsibleManagerId],
          );
          await db.query(
            `INSERT INTO public."TenantProfileManagers" ("TenantProfileId","ManagerId") VALUES ($1,$2)`,
            [tenantId, adminId],
          );
          const linkedManagerMatch = await api(
            `/tickets?managerId=${adminId}&searchTicketId=${ticketId}&skip=0&take=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(linkedManagerMatch.status, 200);
          assert.equal(linkedManagerMatch.body.totalCount, 1);
          assert.equal(String(linkedManagerMatch.body.items[0].Id), String(ticketId));
          await db.query(
            `DELETE FROM public."TenantProfileManagers" WHERE "TenantProfileId"=$1 AND "ManagerId"=$2`,
            [tenantId, adminId],
          );
          const staffListItem = await api(
            `/tickets?searchTicketId=${ticketId}&skip=0&take=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(staffListItem.status, 200);
          assert.equal(staffListItem.body.items[0].Code, `KB-${ticketId}`);
          assert.equal(staffListItem.body.items[0].LastTagName, 'Тег списка первый');
          assert.equal(staffListItem.body.items[0].ServicePackageName, null);
          assert.equal(staffListItem.body.items[0].ServicePackageStyle, null);
          const legacyListProjection = await db.query(
            `SELECT ticket."Id",ticket."Subject",
                    to_char(ticket."DueDate",'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "DueDate",ticket."TenantId",
                    to_char(ticket."ReadByClientDate",'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "ReadByClientDate",
                    to_char(ticket."ReadBySpecialistDate",'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "ReadBySpecialistDate",
                    to_char(ticket."CreationTime",'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "CreationTime",
                    ticket."CreatorId",to_char(ticket."LastModificationTime",'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "LastModificationTime",
                    ticket."LastModifierId",to_char(ticket."DeletionTime",'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "DeletionTime",
                    ticket."DeleterId",ticket."IsDeleted",
                    creator."Name" AS "CreatorFirstName", creator."Surname" AS "CreatorLastName",
                    employee."FirstName" AS "ResponsibleFirstName", employee."LastName" AS "ResponsibleLastName",
                    employee."MiddleName" AS "ResponsibleMiddleName", status."Name" AS "TicketStatusName",
                    status."DisplayName" AS "TicketStatusDisplayName", status."Style" AS "TicketStatusStyle",
                    type."Name" AS "TicketTypeName", section."Name" AS "TicketSectionName",
                    organization."ShortName" AS "CustomerShortName"
             FROM public."Tickets" ticket
             JOIN public."AbpUsers" creator ON creator."Id"=ticket."CreatorId"
             LEFT JOIN public."EmployeeProfiles" employee ON employee."Id"=ticket."ResponsibleId"
             JOIN public."TicketStatuses" status ON status."Id"=ticket."TicketStatusId"
             JOIN public."TicketTypes" type ON type."Id"=ticket."TicketTypeId"
             LEFT JOIN public."TicketSections" section ON section."Id"=ticket."TicketSectionId"
             LEFT JOIN public."TenantProfiles" organization ON organization."Id"=ticket."TenantId"
             WHERE ticket."Id"=$1`,
            [ticketId],
          );
          const expectedListFields = legacyListProjection.rows[0]!;
          const staffDto = staffListItem.body.items[0];
          assert.equal(String(staffDto.Id), String(expectedListFields.Id));
          assert.equal(staffDto.Subject, expectedListFields.Subject);
          assert.equal(staffDto.TenantId, expectedListFields.TenantId);
          assert.equal(staffDto.CreatorId, expectedListFields.CreatorId);
          assert.equal(staffDto.LastModifierId, expectedListFields.LastModifierId);
          assert.equal(staffDto.DeleterId, expectedListFields.DeleterId);
          assert.equal(staffDto.IsDeleted, expectedListFields.IsDeleted);
          for (const field of [
            'DueDate',
            'ReadByClientDate',
            'ReadBySpecialistDate',
            'CreationTime',
            'LastModificationTime',
            'DeletionTime',
          ]) {
            const actual =
              staffDto[field] == null ? null : new Date(staffDto[field]).toISOString();
            const expected = expectedListFields[field]
              ? new Date(`${expectedListFields[field].replace(' ', 'T')}Z`).toISOString()
              : null;
            assert.equal(actual, expected, field);
          }
          assert.equal(staffDto.CreatorFirstName, expectedListFields.CreatorFirstName);
          assert.equal(staffDto.CreatorLastName, expectedListFields.CreatorLastName);
          assert.equal(
            staffDto.CreatorFullName,
            `${expectedListFields.CreatorLastName ?? ''} ${expectedListFields.CreatorFirstName ?? ''}`,
          );
          assert.equal(
            staffDto.ResponsibleLastName,
            expectedListFields.ResponsibleLastName,
          );
          assert.equal(
            staffDto.ResponsibleFullName,
            `${expectedListFields.ResponsibleLastName ?? ''} ${expectedListFields.ResponsibleFirstName ?? ''} ${expectedListFields.ResponsibleMiddleName ?? ''}`,
          );
          assert.equal(staffDto.TicketStatusName, expectedListFields.TicketStatusName);
          assert.equal(
            staffDto.TicketStatusDisplayName,
            expectedListFields.TicketStatusDisplayName,
          );
          assert.equal(staffDto.TicketStatusStyle, expectedListFields.TicketStatusStyle);
          assert.equal(staffDto.TicketTypeName, expectedListFields.TicketTypeName);
          assert.equal(staffDto.TicketSectionName, expectedListFields.TicketSectionName);
          assert.equal(staffDto.CustomerShortName, expectedListFields.CustomerShortName);
          const clientInProgressNew = await api(
            '/tickets?ticketStatusId=inprogressnew&skip=0&take=10',
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(clientInProgressNew.status, 200);
          assert.equal(clientInProgressNew.body.totalCount, 1);
          assert.equal(clientInProgressNew.body.items[0].Code, `KB-${ticketId}`);
          assert.equal(clientInProgressNew.body.items[0].LastTagName, null);
          const secondSortedTicket = await db.query(
            `INSERT INTO public."Tickets" ("Subject","Description","AttachmentsCount","TicketTypeId","TicketStatusId","TenantId","CreatorId","CreationTime")
             VALUES ('Вторая сортируемая заявка','Описание',0,$1,$2,$3,$4,now()) RETURNING "Id"`,
            [ticketTypeId, ticketStatusId, tenantId, adminId],
          );
          const secondSortedTicketId = secondSortedTicket.rows[0]!.Id;
          const thirdListTagId = '00000000-0000-4000-8000-000000000003';
          const fourthListTagId = '00000000-0000-4000-8000-000000000004';
          await db.query(
            'INSERT INTO public."Tags" ("Id", "Name") VALUES ($1, $2), ($3, $4)',
            [
              thirdListTagId,
              'Тег списка третий',
              fourthListTagId,
              'Тег списка четвёртый',
            ],
          );
          await db.query(
            'INSERT INTO public."TicketTags" ("TicketId", "TagId") VALUES ($1, $2), ($1, $3)',
            [secondSortedTicketId, thirdListTagId, fourthListTagId],
          );
          const ascendingTagSort = await api(
            `/tickets?searchTicketTypeId=${ticketTypeId}&sorting=lastTagName%20asc&skip=0&take=10`,
            'GET',
            undefined,
            adminToken,
          );
          const descendingTagSort = await api(
            `/tickets?searchTicketTypeId=${ticketTypeId}&sorting=lastTagName%20desc&skip=0&take=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            ascendingTagSort.status,
            200,
            JSON.stringify(ascendingTagSort.body),
          );
          assert.equal(
            descendingTagSort.status,
            200,
            JSON.stringify(descendingTagSort.body),
          );
          assert.equal(ascendingTagSort.body.totalCount, 2);
          assert.deepEqual(
            ascendingTagSort.body.items.map((item: any) => item.Id),
            [String(ticketId), String(secondSortedTicketId)],
          );
          assert.deepEqual(
            descendingTagSort.body.items.map((item: any) => item.Id),
            [String(secondSortedTicketId), String(ticketId)],
          );
          assert.equal(ascendingTagSort.body.items[0].LastTagName, 'Тег списка первый');
          assert.equal(descendingTagSort.body.items[0].LastTagName, 'Тег списка третий');
          const packageSortStatusId = randomUUID();
          const packageSortTypeId = randomUUID();
          await db.query(
            'INSERT INTO public."TicketTypes" ("Id", "Name") VALUES ($1, $2)',
            [packageSortTypeId, 'Тест сортировки пакетов'],
          );
          await db.query(
            'INSERT INTO public."TicketStatuses" ("Id", "Name") VALUES ($1, $2)',
            [packageSortStatusId, 'Тест сортировки пакетов'],
          );
          const packageContractIds = [randomUUID(), randomUUID(), randomUUID()];
          const servicePackageIds = [randomUUID(), randomUUID()];
          const packageStatus = await db.query(
            `SELECT "Id" FROM public."ContractStatuses" WHERE "TenantId"=$1 LIMIT 1`,
            [tenantId],
          );
          assert.ok(packageStatus.rows[0], 'Tenant contract status must exist.');
          await db.query(
            `INSERT INTO public."Contracts" ("Id","Name","ContractStartDate","CreationTime","StatusId","TenantId","ContractFinishDate")
             VALUES ($1,'Сортировка пакетов: альфа',now(),now(),$4,$5,now()+interval '30 days'),
                    ($2,'Сортировка пакетов: бета',now(),now(),$4,$5,now()+interval '30 days'),
                    ($3,'Сортировка пакетов: без пакета',now(),now(),$4,$5,now()+interval '30 days')`,
            [
              packageContractIds[0],
              packageContractIds[1],
              packageContractIds[2],
              packageStatus.rows[0].Id,
              tenantId,
            ],
          );
          await db.query(
            `INSERT INTO public."ServicePackages" ("Id","Name") VALUES ($1,'Альфа пакет'),($2,'Бета пакет')`,
            servicePackageIds,
          );
          await db.query(
            `INSERT INTO public."ContractServicePackages" ("ContractId","ServicePackageId","ContractStartDate","ContractFinishDate")
             VALUES ($1,$2,now(),now()+interval '30 days'),($3,$4,now(),now()+interval '30 days')`,
            [
              packageContractIds[0],
              servicePackageIds[0],
              packageContractIds[1],
              servicePackageIds[1],
            ],
          );
          const packageSortTicketRows = await db.query(
            `INSERT INTO public."Tickets" ("Subject","Description","AttachmentsCount","TicketTypeId","TicketStatusId","TenantId","CreatorId","ContractId","CreationTime")
             VALUES ('Пакет альфа','Описание',0,$1,$2,$3,$4,$5,now()),
                    ('Пакет бета','Описание',0,$1,$2,$3,$4,$6,now()),
                    ('Без пакета','Описание',0,$1,$2,$3,$4,$7,now()) RETURNING "Id"`,
            [
              packageSortTypeId,
              packageSortStatusId,
              tenantId,
              adminId,
              packageContractIds[0],
              packageContractIds[1],
              packageContractIds[2],
            ],
          );
          const packageTicketIds = packageSortTicketRows.rows.map((row: any) =>
            String(row.Id),
          );
          const packageTicketBase = `/tickets?searchTicketStatusId=${packageSortStatusId}&skip=0&take=10`;
          const ascendingPackageTicketSort = await api(
            `${packageTicketBase}&sorting=servicePackageName%20asc`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          const descendingPackageTicketSort = await api(
            `${packageTicketBase}&sorting=servicePackageName%20desc`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(
            ascendingPackageTicketSort.status,
            200,
            JSON.stringify(ascendingPackageTicketSort.body),
          );
          assert.equal(
            descendingPackageTicketSort.status,
            200,
            JSON.stringify(descendingPackageTicketSort.body),
          );
          assert.equal(ascendingPackageTicketSort.body.totalCount, 3);
          assert.deepEqual(
            ascendingPackageTicketSort.body.items.map((item: any) => String(item.Id)),
            [packageTicketIds[2], packageTicketIds[0], packageTicketIds[1]],
          );
          assert.deepEqual(
            descendingPackageTicketSort.body.items.map((item: any) => String(item.Id)),
            [packageTicketIds[1], packageTicketIds[0], packageTicketIds[2]],
          );
          const defaultPageTypeId = randomUUID();
          const defaultPageStatusId = randomUUID();
          await db.query(
            'INSERT INTO public."TicketTypes" ("Id", "Name") VALUES ($1, $2)',
            [defaultPageTypeId, 'Тест размера страницы по умолчанию'],
          );
          await db.query(
            'INSERT INTO public."TicketStatuses" ("Id", "Name") VALUES ($1, $2)',
            [defaultPageStatusId, 'Тест размера страницы по умолчанию'],
          );
          const defaultPageTicketRows = await db.query(
            `INSERT INTO public."Tickets" ("Subject","Description","AttachmentsCount","TicketTypeId","TicketStatusId","TenantId","CreatorId","CreationTime")
             SELECT 'Страница '||series,'Описание',0,$1,$2,$3,$4,now()+series*interval '1 second'
             FROM generate_series(1,12) AS series RETURNING "Id"`,
            [defaultPageTypeId, defaultPageStatusId, tenantId, adminId],
          );
          const defaultPageTicketIds = defaultPageTicketRows.rows.map((row: any) =>
            String(row.Id),
          );
          const defaultTicketPage = await api(
            `/tickets?searchTicketTypeId=${defaultPageTypeId}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(
            defaultTicketPage.status,
            200,
            JSON.stringify(defaultTicketPage.body),
          );
          assert.equal(defaultTicketPage.body.totalCount, 12);
          assert.equal(defaultTicketPage.body.items.length, 10);
          const explicitTicketPage = await api(
            `/tickets?searchTicketTypeId=${defaultPageTypeId}&skipCount=10&maxResultCount=12`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(explicitTicketPage.status, 200);
          assert.equal(explicitTicketPage.body.items.length, 2);
          const oversizedTicketPage = await api(
            `/tickets?searchTicketTypeId=${defaultPageTypeId}&maxResultCount=1001`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(oversizedTicketPage.status, 400);
          await db.query('DELETE FROM public."Tickets" WHERE "Id"=ANY($1::bigint[])', [
            defaultPageTicketIds,
          ]);
          await db.query('DELETE FROM public."TicketTypes" WHERE "Id"=$1', [
            defaultPageTypeId,
          ]);
          await db.query('DELETE FROM public."TicketStatuses" WHERE "Id"=$1', [
            defaultPageStatusId,
          ]);
          await db.query('DELETE FROM public."Tickets" WHERE "Id"=ANY($1::bigint[])', [
            packageTicketIds,
          ]);
          await db.query('DELETE FROM public."Contracts" WHERE "Id"=ANY($1::uuid[])', [
            packageContractIds,
          ]);
          await db.query(
            'DELETE FROM public."ServicePackages" WHERE "Id"=ANY($1::uuid[])',
            [servicePackageIds],
          );
          await db.query('DELETE FROM public."TicketTypes" WHERE "Id"=$1', [
            packageSortTypeId,
          ]);
          await db.query('DELETE FROM public."TicketStatuses" WHERE "Id"=$1', [
            packageSortStatusId,
          ]);
          await db.query(
            'DELETE FROM public."TicketTags" WHERE "TagId"=ANY($1::uuid[])',
            [[listTagId, secondListTagId, thirdListTagId, fourthListTagId]],
          );
          await db.query('DELETE FROM public."Tags" WHERE "Id"=ANY($1::uuid[])', [
            [listTagId, secondListTagId, thirdListTagId, fourthListTagId],
          ]);
          await db.query('DELETE FROM public."Tickets" WHERE "Id"=$1', [
            secondSortedTicketId,
          ]);
          await db.query(
            'UPDATE public."Tickets" SET "DueDate"=\'-infinity\', "ResponsibleId"=NULL WHERE "Id"=$1',
            [ticketId],
          );
          const tenantPermissions = await api(
            '/auth/permissions',
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(tenantPermissions.status, 200);
          assert.equal(
            tenantPermissions.body.permissions.includes('Ticket.Create'),
            true,
          );
          assert.equal(tenantPermissions.body.permissions.includes('Ticket.Get'), false);
          const eventDate = new Date(Date.now() + 60_000).toISOString();
          const eventStart = new Date(Date.now() - 60_000).toISOString();
          const eventEnd = new Date(Date.now() + 120_000).toISOString();
          const createdEvent = await api(
            '/events',
            'POST',
            {
              title: 'Проверка события календаря',
              date: eventDate,
              type: 1,
              ticketId,
            },
            adminToken,
          );
          assert.equal(createdEvent.status, 201, JSON.stringify(createdEvent.body));
          assert.equal(createdEvent.body.Title, 'Проверка события календаря');
          assert.equal(createdEvent.body.EventType, 1);
          assert.equal(createdEvent.body.TicketId, ticketId);
          assert.equal(createdEvent.body.TenantId, tenantId);
          const ticketEvents = await api(
            `/events?ticketId=${ticketId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(ticketEvents.status, 200, JSON.stringify(ticketEvents.body));
          assert.ok(
            ticketEvents.body.some((event: any) => event.Id === createdEvent.body.Id),
          );
          const periodEvents = await api(
            `/events?mine=true&start=${encodeURIComponent(eventStart)}&end=${encodeURIComponent(eventEnd)}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(periodEvents.status, 200, JSON.stringify(periodEvents.body));
          assert.ok(
            periodEvents.body.some((event: any) => event.Id === createdEvent.body.Id),
          );
          const tenantPeriodEvents = await api(
            `/events?start=${encodeURIComponent(eventStart)}&end=${encodeURIComponent(eventEnd)}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(
            tenantPeriodEvents.status,
            200,
            JSON.stringify(tenantPeriodEvents.body),
          );
          assert.ok(
            tenantPeriodEvents.body.some(
              (event: any) => event.Id === createdEvent.body.Id,
            ),
          );
          const rangeStart = new Date(Date.now() + 7 * 86_400_000);
          const rangeFirstDay = Date.UTC(
            rangeStart.getUTCFullYear(),
            rangeStart.getUTCMonth(),
            rangeStart.getUTCDate(),
          );
          const rangeStartAt = new Date(rangeFirstDay + 12 * 60 * 60 * 1000);
          const rangeEnd = new Date(rangeFirstDay + 2 * 86_400_000 + 12 * 60 * 60 * 1000);
          const rangeTitle = `Проверка диапазона событий ${randomUUID()}`;
          const rangedEvents = await api(
            '/events/range',
            'POST',
            {
              title: rangeTitle,
              description: 'Одно событие на каждую дату диапазона',
              startDate: rangeStartAt.toISOString(),
              endDate: rangeEnd.toISOString(),
              tenantId,
            },
            adminToken,
          );
          assert.equal(rangedEvents.status, 201, JSON.stringify(rangedEvents.body));
          assert.equal(rangedEvents.body.length, 3);
          assert.deepEqual(
            rangedEvents.body.map((event: any) => new Date(event.EventDate).getTime()),
            [rangeFirstDay, rangeFirstDay + 86_400_000, rangeFirstDay + 2 * 86_400_000],
          );
          assert.ok(rangedEvents.body.every((event: any) => event.Title === rangeTitle));
          assert.ok(rangedEvents.body.every((event: any) => event.TenantId === tenantId));
          const calendarGroupTenant = randomUUID();
          await db.query(
            'INSERT INTO public."AbpTenants" ("Id","Name","CreationTime") VALUES ($1,$2,now())',
            [calendarGroupTenant, `calendar-${calendarGroupTenant}`],
          );
          const groupInput = {
            title: `Проверка группового календаря ${randomUUID()}`,
            startDate: rangeStartAt.toISOString(),
            endDate: rangeEnd.toISOString(),
            tenantIds: [tenantId, calendarGroupTenant, tenantId],
          };
          const group = await api('/events/range', 'POST', groupInput, adminToken);
          assert.equal(group.status, 201, JSON.stringify(group.body));
          assert.equal(group.body.length, 6);
          for (const recipient of [tenantId, calendarGroupTenant]) {
            assert.equal(group.body.filter((event: any) => event.TenantId === recipient).length, 3);
          }
          const rejectedTitle = `Проверка отсутствия частичной записи ${randomUUID()}`;
          const rejectedGroup = await api('/events/range', 'POST', {
            ...groupInput, title: rejectedTitle, tenantIds: [tenantId, randomUUID()],
          }, adminToken);
          assert.equal(rejectedGroup.status, 404, JSON.stringify(rejectedGroup.body));
          const partialEvents = await db.query(
            'SELECT "Id" FROM public."Events" WHERE "Title"=$1', [rejectedTitle],
          );
          assert.equal(partialEvents.rows.length, 0);
          const reversedRange = await api(
            '/events/range',
            'POST',
            {
              title: rangeTitle,
              startDate: rangeEnd.toISOString(),
              endDate: new Date(rangeFirstDay).toISOString(),
              tenantId,
            },
            adminToken,
          );
          assert.equal(reversedRange.status, 400);
          const overlongRange = await api(
            '/events/range',
            'POST',
            {
              title: rangeTitle,
              startDate: rangeStartAt.toISOString(),
              endDate: new Date(
                rangeFirstDay + 366 * 86_400_000 + 12 * 60 * 60 * 1000,
              ).toISOString(),
              tenantId,
            },
            adminToken,
          );
          assert.equal(overlongRange.status, 400);
          const changedEvent = await api(
            `/events/${createdEvent.body.Id}`,
            'PATCH',
            { title: 'Обновлённое событие' },
            adminToken,
          );
          assert.equal(changedEvent.status, 200, JSON.stringify(changedEvent.body));
          assert.equal(changedEvent.body.Title, 'Обновлённое событие');
          const removedEvent = await api(
            `/events/${createdEvent.body.Id}`,
            'DELETE',
            undefined,
            adminToken,
          );
          assert.equal(removedEvent.status, 200, JSON.stringify(removedEvent.body));
          assert.equal(removedEvent.body.IsDeleted, true);
          assert.equal(
            (await api(`/events/${createdEvent.body.Id}`, 'GET', undefined, adminToken))
              .status,
            404,
          );
          const assignmentInProgressStatus = await db.query(
            `SELECT "Id" FROM public."TicketStatuses" WHERE lower("Name")='inprogress' LIMIT 1`,
          );
          const operationStatusId =
            assignmentInProgressStatus.rows[0]?.Id ?? randomUUID();
          if (!assignmentInProgressStatus.rows[0]) {
            await db.query(
              `INSERT INTO public."TicketStatuses" ("Id","Name","DisplayName","IsPublic") VALUES ($1,'InProgress','В работе',true)`,
              [operationStatusId],
            );
          }
          const renewalNewStatus = await db.query(
            `SELECT "Id" FROM public."TicketStatuses" WHERE lower("Name")='new' LIMIT 1`,
          );
          if (!renewalNewStatus.rows[0]) {
            await db.query(
              `INSERT INTO public."TicketStatuses" ("Id","Name","DisplayName","IsPublic") VALUES ($1,'New','Новая заявка',true)`,
              [randomUUID()],
            );
          }
          const portalDraftStatus = await db.query(
            `SELECT "Id" FROM public."TicketStatuses" WHERE lower("Name")='draft' LIMIT 1`,
          );
          if (!portalDraftStatus.rows[0]) {
            await db.query(
              `INSERT INTO public."TicketStatuses" ("Id","Name","DisplayName","IsPublic") VALUES ($1,'Draft','Черновик',false)`,
              [randomUUID()],
            );
          }
          const sectionOldId = randomUUID();
          const sectionNewId = randomUUID();
          await db.query(
            `INSERT INTO public."TicketSections" ("Id","Name") VALUES ($1,'Старый тестовый раздел'),($2,'Новый тестовый раздел')`,
            [sectionOldId, sectionNewId],
          );
          const operationContractId = randomUUID();
          const operationContractStatus = await db.query(
            `SELECT "Id" FROM public."ContractStatuses" WHERE "TenantId"=$1 ORDER BY "Code" LIMIT 1`,
            [tenantId],
          );
          await db.query(
            `INSERT INTO public."Contracts" ("Id","Name","ContractStartDate","CreationTime","StatusId","TenantId","ContractFinishDate") VALUES ($1,'Договор для аудита разделов',now(),now(),$2,$3,now()+interval '30 days')`,
            [operationContractId, operationContractStatus.rows[0]!.Id, tenantId],
          );
          const linkedPortalPackageId = randomUUID();
          const unlinkedPortalPackageId = randomUUID();
          await db.query(
            `INSERT INTO public."ServicePackages" ("Id","Name","Style") VALUES ($1,'Базовый',NULL),($2,'Стандарт',NULL)`,
            [linkedPortalPackageId, unlinkedPortalPackageId],
          );
          await db.query(
            `INSERT INTO public."ContractServicePackages" ("ContractId","ServicePackageId","ContractStartDate","ContractFinishDate") VALUES ($1,$2,now(),now()+interval '30 days')`,
            [operationContractId, linkedPortalPackageId],
          );
          const renewalContractId = randomUUID();
          const renewalTypeId = randomUUID();
          await db.query(
            `INSERT INTO public."TicketTypes" ("Id","Name","SLATime") VALUES ($1,'Письменная','24:00:00'::interval)`,
            [renewalTypeId],
          );
          await db.query(
            `INSERT INTO public."Contracts" ("Id","Name","ContractStartDate","CreationTime","StatusId","TenantId","ContractFinishDate") VALUES ($1,'Договор для продления',now()-interval '1 year',now(),$2,$3,now()-interval '1 day')`,
            [renewalContractId, operationContractStatus.rows[0]!.Id, tenantId],
          );
          const renewal = await apiFileUpload(
            '/portal/renewals',
            {
              data: JSON.stringify({
                contractId: renewalContractId,
                description: 'Просим продлить договор',
              }),
            },
            [{ name: 'renewal.txt', content: 'Документ для продления' }],
            tenantTicketToken,
          );
          assert.equal(renewal.status, 201, JSON.stringify(renewal.body));
          const renewalRow = await db.query(
            `SELECT t."Subject",t."Description",t."ContractId",t."TicketTypeId",tt."Name" AS "TypeName",t."CreatorId",f."FileName" FROM public."Tickets" t JOIN public."TicketTypes" tt ON tt."Id"=t."TicketTypeId" JOIN public."TicketAttachments" a ON a."TicketId"=t."Id" JOIN public."UploadedFiles" f ON f."Id"=a."UploadedFileId" WHERE t."Id"=$1`,
            [renewal.body.Id],
          );
          assert.equal(
            renewalRow.rows[0]?.Subject,
            'Продление договора Договор для продления',
          );
          assert.equal(renewalRow.rows[0]?.Description, 'Просим продлить договор');
          assert.equal(renewalRow.rows[0]?.ContractId, renewalContractId);
          assert.equal(renewalRow.rows[0]?.TypeName, 'Письменная');
          assert.equal(renewalRow.rows[0]?.CreatorId, adminId);
          assert.equal(renewalRow.rows[0]?.FileName, 'renewal.txt');
          const renewalTicketStatus = await db.query(
            `SELECT "TicketStatusId" FROM public."Tickets" WHERE "Id"=$1`,
            [renewal.body.Id],
          );
          const renewalHistoryId = randomUUID();
          await db.query(
            `INSERT INTO public."TicketHistory" ("Id","Description","TicketId","CreationTime","CreatorId","TicketStatusId","Type") VALUES ($1,'Ответ для проверки отметки прочтения',$2,now(),$3,$4,1)`,
            [
              renewalHistoryId,
              renewal.body.Id,
              adminId,
              renewalTicketStatus.rows[0]!.TicketStatusId,
            ],
          );
          const activePortalContractId = randomUUID();
          const activePortalContractStatus = await db.query(
            `SELECT "Id" FROM public."ContractStatuses" WHERE "TenantId"=$1 AND "Code"='in progress' LIMIT 1`,
            [tenantId],
          );
          assert.ok(activePortalContractStatus.rows[0]);
          await db.query(
            `INSERT INTO public."Contracts" ("Id","Name","ContractStartDate","CreationTime","StatusId","TenantId","ContractFinishDate") VALUES ($1,'Выбор договора в заявке',now()-interval '1 day',now(),$2,$3,now()+interval '1 day')`,
            [activePortalContractId, activePortalContractStatus.rows[0]!.Id, tenantId],
          );
          const futurePortalContractId = randomUUID();
          const completedPortalContractStatus = await db.query(
            `SELECT "Id" FROM public."ContractStatuses" WHERE "TenantId"=$1 AND "Code"='complete' LIMIT 1`,
            [tenantId],
          );
          assert.ok(completedPortalContractStatus.rows[0]);
          await db.query(
            `INSERT INTO public."Contracts" ("Id","Name","ContractStartDate","CreationTime","StatusId","TenantId","ContractFinishDate") VALUES ($1,'Договор со статусом complete и будущей датой начала',now()+interval '10 days',now(),$2,$3,now()+interval '60 days')`,
            [futurePortalContractId, completedPortalContractStatus.rows[0]!.Id, tenantId],
          );
          const colleagueLogin = 'portal-colleague-' + randomUUID().slice(0, 8);
          const portalColleague = await api(
            `/customers/${tenantId}/users`,
            'POST',
            {
              login: colleagueLogin,
              password: 'Portal-Colleague-Password!2026',
              email: colleagueLogin + '@test.example',
              firstName: 'Елена',
              lastName: 'Коллега',
            },
            adminToken,
          );
          assert.equal(portalColleague.status, 201, JSON.stringify(portalColleague.body));
          const colleagueLastSeen = new Date(Date.now() - 3_600_000);
          await db.query(
            `INSERT INTO public."AbpSecurityLogs" ("Id","TenantId","ApplicationName","Identity","Action","UserId","UserName","CreationTime")
             VALUES ($1,$2,'test','Identity','LoginSucceeded',$3,$4,$5)`,
            [
              randomUUID(),
              tenantId,
              portalColleague.body.identityUserId,
              colleagueLogin,
              colleagueLastSeen.toISOString(),
            ],
          );
          const portal = await api('/portal', 'GET', undefined, tenantTicketToken);
          assert.equal(portal.status, 200, JSON.stringify(portal.body));
          assert.equal(portal.body.profile.id, adminId);
          assert.equal(portal.body.profile.organization.name, input.longName);
          const lightPortalTicket = portal.body.tickets.find(
            (item: { id: string }) => item.id === String(ticketId),
          );
          assert.deepEqual(lightPortalTicket?.attachments, []);
          assert.deepEqual(lightPortalTicket?.messages, []);
          const createdPortalEvent = await api(
            '/portal/events',
            'POST',
            {
              title: 'Личное событие из календаря клиента',
              description: 'Проверка создания и отметки выполнения.',
              eventDate: '2026-09-24T00:00:00.000Z',
            },
            tenantTicketToken,
          );
          assert.equal(
            createdPortalEvent.status,
            201,
            JSON.stringify(createdPortalEvent.body),
          );
          const portalEventId = String(createdPortalEvent.body.Id);
          const createdPortalEventRow = await db.query<{
            TenantId: string;
            CreatorId: string;
            EventType: number;
            ExtraProperties: string;
          }>(
            `SELECT "TenantId","CreatorId","EventType","ExtraProperties"
             FROM public."Events" WHERE "Id"=$1`,
            [portalEventId],
          );
          assert.equal(createdPortalEventRow.rows[0]?.TenantId, tenantId);
          assert.equal(createdPortalEventRow.rows[0]?.CreatorId, adminId);
          assert.equal(createdPortalEventRow.rows[0]?.EventType, 0);
          assert.deepEqual(JSON.parse(createdPortalEventRow.rows[0]!.ExtraProperties), {
            completed: false,
          });
          const completedPortalEvent = await api(
            `/portal/events/${portalEventId}`,
            'POST',
            { completed: true },
            tenantTicketToken,
          );
          assert.equal(
            completedPortalEvent.status,
            201,
            JSON.stringify(completedPortalEvent.body),
          );
          const completedPortalEventRow = await db.query<{ ExtraProperties: string }>(
            `SELECT "ExtraProperties" FROM public."Events" WHERE "Id"=$1`,
            [portalEventId],
          );
          assert.equal(
            JSON.parse(completedPortalEventRow.rows[0]!.ExtraProperties).completed,
            true,
          );
          await db.query(`DELETE FROM public."Events" WHERE "Id"=$1`, [portalEventId]);
          const portalExpectedStatusCounts = await db.query<{
            Name: string;
            Count: number;
          }>(
            `SELECT s."Name",count(t."Id")::int AS "Count" FROM public."TicketStatuses" s LEFT JOIN public."Tickets" t ON t."TicketStatusId"=s."Id" AND t."TenantId"=$1 AND NOT t."IsDeleted" AND (s."IsPublic" OR t."CreatorId"=$2) GROUP BY s."Id",s."Name"`,
            [tenantId, adminId],
          );
          const legacyMyTicketCount = await db.query(
            `SELECT count(*)::int AS "Count" FROM public."Tickets" WHERE "TenantId"=$1 AND NOT "IsDeleted"`,
            [tenantId],
          );
          const legacyFavoriteCount = await db.query(
            `SELECT count(*)::int AS "Count" FROM public."TicketClientFavorites" WHERE "ClientId"=$1`,
            [portal.body.profile.id],
          );
          assert.deepEqual(portal.body.ticketNavigationCounts, {
            my: legacyMyTicketCount.rows[0]?.Count,
            favorites: legacyFavoriteCount.rows[0]?.Count,
            byStatus: Object.fromEntries(
              portalExpectedStatusCounts.rows.map((row) => [row.Name, row.Count]),
            ),
          });
          const linkedPortalPackage = portal.body.servicePackages.find(
            (item: { id: string }) => item.id === linkedPortalPackageId,
          );
          const unlinkedPortalPackage = portal.body.servicePackages.find(
            (item: { id: string }) => item.id === unlinkedPortalPackageId,
          );
          assert.equal(linkedPortalPackage?.active, true);
          assert.equal(unlinkedPortalPackage?.active, false);
          assert.ok(
            portal.body.servicePackages.indexOf(linkedPortalPackage) <
              portal.body.servicePackages.indexOf(unlinkedPortalPackage),
            'Tenant-linked service packages appear before the inactive catalog.',
          );
          const originalSelfProfile = (
            await db.query(
              `SELECT p."FirstName",p."LastName",p."MiddleName",p."JobPost",p."Email" AS profile_email,p."DateOfBirthDay",u."Email" AS identity_email,u."NormalizedEmail",u."PhoneNumber"
               FROM public."CustomerUserProfiles" p JOIN public."AbpUsers" u ON u."Id"=p."IdentityUserId"
               WHERE p."IdentityUserId"=$1 AND p."TenantId"=$2`,
              [adminId, tenantId],
            )
          ).rows[0];
          assert.ok(
            originalSelfProfile,
            'The tenant user profile exists before editing.',
          );
          const editedProfileEmail = `profile-edit-${randomUUID()}@test.example`;
          const editedProfile = await api(
            '/portal/profile',
            'PATCH',
            {
              firstName: 'Мария',
              lastName: 'Тестова',
              middleName: 'Олеговна',
              position: 'Главный специалист',
              phone: '+7 999 123-45-67',
              email: editedProfileEmail,
              birthDate: '1988-07-06',
            },
            tenantTicketToken,
          );
          assert.equal(editedProfile.status, 200, JSON.stringify(editedProfile.body));
          assert.equal(editedProfile.body.firstName, 'Мария');
          assert.equal(editedProfile.body.lastName, 'Тестова');
          assert.equal(editedProfile.body.middleName, 'Олеговна');
          assert.equal(editedProfile.body.name, 'Тестова Мария Олеговна');
          const editedProfileRow = await db.query(
            `SELECT p."FirstName",p."LastName",p."MiddleName",p."JobPost",p."Email" AS profile_email,to_char(p."DateOfBirthDay",'YYYY-MM-DD') AS birth_date,u."Email" AS identity_email,u."PhoneNumber"
             FROM public."CustomerUserProfiles" p JOIN public."AbpUsers" u ON u."Id"=p."IdentityUserId"
             WHERE p."IdentityUserId"=$1 AND p."TenantId"=$2`,
            [adminId, tenantId],
          );
          assert.deepEqual(editedProfileRow.rows[0], {
            FirstName: 'Мария',
            LastName: 'Тестова',
            MiddleName: 'Олеговна',
            JobPost: 'Главный специалист',
            profile_email: editedProfileEmail,
            birth_date: '1988-07-06',
            identity_email: editedProfileEmail,
            PhoneNumber: '+7 999 123-45-67',
          });
          const hostProfileEdit = await api(
            '/portal/profile',
            'PATCH',
            {
              firstName: 'Недопустимо',
              lastName: 'Изменение',
              middleName: '',
              position: 'X',
              phone: '+7 999 000-00-00',
              email: `host-profile-${randomUUID()}@test.example`,
              birthDate: '1988-07-06',
            },
            adminToken,
          );
          assert.equal(hostProfileEdit.status, 403);
          await db.query(
            `UPDATE public."CustomerUserProfiles" SET "FirstName"=$2,"LastName"=$3,"MiddleName"=$4,"JobPost"=$5,"Email"=$6,"DateOfBirthDay"=$7 WHERE "IdentityUserId"=$1 AND "TenantId"=$8`,
            [
              adminId,
              originalSelfProfile.FirstName,
              originalSelfProfile.LastName,
              originalSelfProfile.MiddleName,
              originalSelfProfile.JobPost,
              originalSelfProfile.profile_email,
              originalSelfProfile.DateOfBirthDay,
              tenantId,
            ],
          );
          await db.query(
            `UPDATE public."AbpUsers" SET "Email"=$2,"NormalizedEmail"=$3,"PhoneNumber"=$4 WHERE "Id"=$1`,
            [
              adminId,
              originalSelfProfile.identity_email,
              originalSelfProfile.NormalizedEmail,
              originalSelfProfile.PhoneNumber,
            ],
          );
          assert.ok(
            !portal.body.profile.colleagues.some(
              (person: { id: string }) => person.id === portal.body.profile.id,
            ),
            'The profile page colleague list excludes the signed-in customer user.',
          );
          const portalColleagueRow = portal.body.profile.colleagues.find(
            (person: { id: string; lastSeenAt: string | null }) =>
              person.id === portalColleague.body.id,
          );
          assert.ok(portalColleagueRow, 'The same-tenant colleague appears in the list.');
          assert.equal(
            new Date(portalColleagueRow.lastSeenAt).getTime(),
            colleagueLastSeen.getTime(),
            'The profile page uses the colleague’s latest successful sign-in time.',
          );
          await db.query('DELETE FROM public."AbpSecurityLogs" WHERE "UserId"=$1', [
            portalColleague.body.identityUserId,
          ]);
          await db.query('DELETE FROM public."AbpUsers" WHERE "Id"=$1', [
            portalColleague.body.identityUserId,
          ]);
          assert.equal(portal.body.ticketEditContractId, null);
          assert.equal(portal.body.draftContractsExpired, false);
          assert.ok(
            portal.body.tickets.some(
              (item: { id: string }) => item.id === String(renewal.body.Id),
            ),
          );
          const renewalPortalTicket = portal.body.tickets.find(
            (item: { id: string }) => item.id === String(renewal.body.Id),
          );
          assert.equal(renewalPortalTicket.ticketTypeId, renewalTypeId);
          assert.equal(renewalPortalTicket.ticketSectionId, null);
          assert.equal(renewalPortalTicket.contractId, renewalContractId);
          assert.ok(
            portal.body.ticketTypes.some(
              (item: { id: string }) => item.id === renewalTypeId,
            ),
          );
          assert.ok(
            portal.body.ticketSections.some(
              (item: { id: string }) => item.id === sectionNewId,
            ),
          );
          assert.ok(
            portal.body.ticketContracts.some(
              (item: { id: string }) => item.id === activePortalContractId,
            ),
          );
          assert.equal(
            portal.body.ticketContracts.some(
              (item: { id: string }) => item.id === renewalContractId,
            ),
            false,
          );
          assert.equal(
            portal.body.ticketContracts.some(
              (item: { id: string }) => item.id === futurePortalContractId,
            ),
            false,
            'New ticket composition only offers contracts active now with in-progress status.',
          );
          const futureContractTicket = await api(
            '/tickets',
            'POST',
            {
              subject: 'Заявка на договор с будущей датой начала',
              description:
                'Новая форма не предлагает договор со статусом complete и будущим началом.',
              ticketTypeId: renewalTypeId,
              ticketSectionId: sectionNewId,
              contractId: futurePortalContractId,
              draft: false,
            },
            tenantTicketToken,
          );
          assert.equal(
            futureContractTicket.status,
            409,
            JSON.stringify(futureContractTicket.body),
          );
          const selectedDraft = await api(
            '/tickets',
            'POST',
            {
              subject: 'Проверка выбранных полей формы',
              description: 'Черновик с выбранными категорией, разделом и договором',
              ticketTypeId: renewalTypeId,
              ticketSectionId: sectionNewId,
              contractId: activePortalContractId,
              draft: true,
            },
            tenantTicketToken,
          );
          assert.equal(selectedDraft.status, 201, JSON.stringify(selectedDraft.body));
          const selectedDraftRow = await db.query(
            `SELECT t."TicketTypeId",t."TicketSectionId",t."ContractId",s."Name" AS "StatusName" FROM public."Tickets" t JOIN public."TicketStatuses" s ON s."Id"=t."TicketStatusId" WHERE t."Id"=$1`,
            [selectedDraft.body.Id],
          );
          assert.equal(selectedDraftRow.rows[0]?.TicketTypeId, renewalTypeId);
          assert.equal(selectedDraftRow.rows[0]?.TicketSectionId, sectionNewId);
          assert.equal(selectedDraftRow.rows[0]?.ContractId, activePortalContractId);
          assert.equal(
            String(selectedDraftRow.rows[0]?.StatusName).toLowerCase(),
            'draft',
          );
          const selectedFieldsPublishedDraft = await api(
            `/tickets/${selectedDraft.body.Id}/draft`,
            'POST',
            {
              subject: 'Опубликованный черновик формы',
              description: 'Публикация сохраняет выбранные поля',
              ticketTypeId: renewalTypeId,
              ticketSectionId: sectionNewId,
              contractId: null,
              draft: false,
            },
            tenantTicketToken,
          );
          assert.equal(
            selectedFieldsPublishedDraft.status,
            201,
            JSON.stringify(selectedFieldsPublishedDraft.body),
          );
          const selectedFieldsPublishedDraftRow = await db.query(
            `SELECT t."TicketTypeId",t."TicketSectionId",t."ContractId",s."Name" AS "StatusName" FROM public."Tickets" t JOIN public."TicketStatuses" s ON s."Id"=t."TicketStatusId" WHERE t."Id"=$1`,
            [selectedDraft.body.Id],
          );
          assert.equal(
            selectedFieldsPublishedDraftRow.rows[0]?.TicketTypeId,
            renewalTypeId,
          );
          assert.equal(
            selectedFieldsPublishedDraftRow.rows[0]?.TicketSectionId,
            sectionNewId,
          );
          assert.equal(
            selectedFieldsPublishedDraftRow.rows[0]?.ContractId,
            futurePortalContractId,
          );
          assert.notEqual(
            String(selectedFieldsPublishedDraftRow.rows[0]?.StatusName).toLowerCase(),
            'draft',
          );
          const draftPublicationCounters = await db.query(
            `SELECT (SELECT "Count" FROM public."ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1 AND "TicketTypeId"=$2 AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int) AS type_count,
                    (SELECT "Count" FROM public."ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=$1 AND "TicketSectionId"=$3 AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int) AS section_count`,
            [futurePortalContractId, renewalTypeId, sectionNewId],
          );
          assert.equal(Number(draftPublicationCounters.rows[0]?.type_count), 1);
          assert.equal(Number(draftPublicationCounters.rows[0]?.section_count), 1);
          const renewalConversation = await api(
            `/portal/tickets/${renewal.body.Id}/conversation`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(renewalConversation.status, 200);
          const unreadPortalMessage = renewalConversation.body.messages.find(
            (item: { id: string }) => item.id === renewalHistoryId,
          );
          assert.equal(unreadPortalMessage.readByClient, false);
          assert.equal(unreadPortalMessage.read, false);
          const markedPortalMessage = await api(
            `/tickets/${renewal.body.Id}/history/${renewalHistoryId}/read`,
            'POST',
            undefined,
            tenantTicketToken,
          );
          assert.equal(markedPortalMessage.status, 201);
          const portalAfterRead = await api(
            `/portal/tickets/${renewal.body.Id}/conversation`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          const readPortalMessage = portalAfterRead.body.messages.find(
            (item: { id: string }) => item.id === renewalHistoryId,
          );
          assert.equal(readPortalMessage.readByClient, true);
          assert.equal(readPortalMessage.read, false);
          assert.ok(
            portal.body.contracts.some(
              (item: { id: string }) => item.id === renewalContractId,
            ),
          );
          const originalPortalContractState = await db.query(
            `SELECT "Id","ContractFinishDate","IsDeleted" FROM public."Contracts" WHERE "TenantId"=$1`,
            [tenantId],
          );
          try {
            await db.query(
              `UPDATE public."Contracts" SET "ContractFinishDate"=now()-interval '1 day' WHERE "TenantId"=$1 AND NOT "IsDeleted"`,
              [tenantId],
            );
            const expiredDraftPortal = await api(
              '/portal',
              'GET',
              undefined,
              tenantTicketToken,
            );
            assert.equal(expiredDraftPortal.status, 200);
            assert.equal(expiredDraftPortal.body.ticketEditContractId, null);
            assert.equal(expiredDraftPortal.body.draftContractsExpired, true);

            await db.query(
              `UPDATE public."Contracts" SET "IsDeleted"=true WHERE "TenantId"=$1 AND "Id"<>$2`,
              [tenantId, activePortalContractId],
            );
            await db.query(
              `UPDATE public."Contracts" SET "ContractFinishDate"=now()+interval '1 day' WHERE "Id"=$1`,
              [activePortalContractId],
            );
            const singleDraftPortal = await api(
              '/portal',
              'GET',
              undefined,
              tenantTicketToken,
            );
            assert.equal(singleDraftPortal.status, 200);
            assert.equal(
              singleDraftPortal.body.ticketEditContractId,
              activePortalContractId,
            );
            assert.equal(singleDraftPortal.body.draftContractsExpired, false);
          } finally {
            for (const contract of originalPortalContractState.rows) {
              await db.query(
                `UPDATE public."Contracts" SET "ContractFinishDate"=$2,"IsDeleted"=$3 WHERE "Id"=$1`,
                [contract.Id, contract.ContractFinishDate, contract.IsDeleted],
              );
            }
          }
          const filterCompleteStatusId = (
            await db.query(
              `SELECT "Id" FROM public."ContractStatuses" WHERE "TenantId"=$1 AND lower("Code")='complete' LIMIT 1`,
              [tenantId],
            )
          ).rows[0]!.Id as string;
          const filterDraftStatusId = (
            await db.query(
              `SELECT "Id" FROM public."ContractStatuses" WHERE "TenantId"=$1 AND "Code"='draft' LIMIT 1`,
              [tenantId],
            )
          ).rows[0]!.Id as string;
          const filterCompleteContractId = randomUUID();
          const filterDraftContractId = randomUUID();
          await db.query(
            `INSERT INTO public."Contracts" ("Id","Name","ContractStartDate","CreationTime","StatusId","TenantId","ContractFinishDate")
             VALUES ($1,'Фильтр завершённых',now()-interval '60 days',now()-interval '60 days',$3,$4,now()-interval '30 days'),
                    ($2,'Фильтр черновиков',now()-interval '60 days',now()-interval '60 days',$5,$4,now()-interval '30 days')`,
            [
              filterCompleteContractId,
              filterDraftContractId,
              filterCompleteStatusId,
              tenantId,
              filterDraftStatusId,
            ],
          );
          const activeContractFilterResult = await api(
            `/contracts?tenantId=${tenantId}&searchByActive=active&maxResultCount=100`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            activeContractFilterResult.status,
            200,
            JSON.stringify(activeContractFilterResult.body),
          );
          assert.ok(
            activeContractFilterResult.body.items.some(
              (item: { id: string }) => item.id === filterCompleteContractId,
            ),
          );
          assert.ok(
            activeContractFilterResult.body.items.every(
              (item: { statusCode: string }) =>
                item.statusCode.toLowerCase() === 'complete',
            ),
          );
          const inactiveContractFilterResult = await api(
            `/contracts?tenantId=${tenantId}&searchByActive=inactive&maxResultCount=100`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            inactiveContractFilterResult.status,
            200,
            JSON.stringify(inactiveContractFilterResult.body),
          );
          assert.ok(
            inactiveContractFilterResult.body.items.some(
              (item: { id: string }) => item.id === filterDraftContractId,
            ),
          );
          assert.ok(
            inactiveContractFilterResult.body.items.every(
              (item: { statusCode: string }) =>
                item.statusCode.toLowerCase() !== 'complete',
            ),
          );
          const explicitStatusContractFilterResult = await api(
            `/contracts?tenantId=${tenantId}&searchByActive=active&searchStatusId=${filterDraftStatusId}&maxResultCount=100`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            explicitStatusContractFilterResult.status,
            200,
            JSON.stringify(explicitStatusContractFilterResult.body),
          );
          assert.ok(
            explicitStatusContractFilterResult.body.items.some(
              (item: { id: string }) => item.id === filterDraftContractId,
            ),
          );
          assert.ok(
            explicitStatusContractFilterResult.body.items.every(
              (item: { statusCode: string }) => item.statusCode === 'draft',
            ),
          );
          const previousContractManager = await db.query(
            `SELECT "ResponsibleManagerId" FROM public."TenantProfiles" WHERE "Id"=$1`,
            [tenantId],
          );
          const contractLinkManagerId = randomUUID();
          await db.query(
            `INSERT INTO public."CustomerUserProfiles"
              ("Id", "IdentityUserId", "FirstName", "LastName", "TenantId", "ExtraProperties", "ConcurrencyStamp", "CreationTime")
             VALUES ($1, $2, 'Дополнительный', 'Менеджер', NULL, '{}', $3, now())`,
            [contractLinkManagerId, hostAdminId, randomUUID()],
          );
          await db.query(
            `UPDATE public."TenantProfiles" SET "ResponsibleManagerId"=$2 WHERE "Id"=$1`,
            [tenantId, employeeProfileId],
          );
          await db.query(
            `INSERT INTO public."TenantProfileManagers" ("TenantProfileId","ManagerId") VALUES ($1,$2)`,
            [tenantId, contractLinkManagerId],
          );
          try {
            const responsibleManagerContracts = await api(
              `/contracts?tenantId=${tenantId}&managerId=${employeeProfileId}&searchName=${encodeURIComponent('Фильтр')}&maxResultCount=100`,
              'GET',
              undefined,
              adminToken,
            );
            assert.equal(responsibleManagerContracts.status, 200);
            assert.equal(responsibleManagerContracts.body.totalCount, 2);
            assert.deepEqual(
              responsibleManagerContracts.body.items
                .map((item: { id: string }) => item.id)
                .sort(),
              [filterCompleteContractId, filterDraftContractId].sort(),
            );
            const additionalManagerContracts = await api(
              `/contracts?tenantId=${tenantId}&managerId=${contractLinkManagerId}&searchName=${encodeURIComponent('Фильтр')}&maxResultCount=100`,
              'GET',
              undefined,
              adminToken,
            );
            assert.equal(additionalManagerContracts.status, 200);
            assert.equal(additionalManagerContracts.body.totalCount, 2);
            assert.deepEqual(
              additionalManagerContracts.body.items
                .map((item: { id: string }) => item.id)
                .sort(),
              [filterCompleteContractId, filterDraftContractId].sort(),
            );
            const unrelatedManagerContracts = await api(
              `/contracts?tenantId=${tenantId}&managerId=${randomUUID()}&searchName=${encodeURIComponent('Фильтр')}&maxResultCount=100`,
              'GET',
              undefined,
              adminToken,
            );
            assert.equal(unrelatedManagerContracts.status, 200);
            assert.equal(unrelatedManagerContracts.body.totalCount, 0);
            assert.deepEqual(unrelatedManagerContracts.body.items, []);
            for (const managerId of [employeeProfileId, contractLinkManagerId]) {
              const managerContractReport = await rawApi(
                `/reports/contracts?tenantId=${tenantId}&managerId=${managerId}&searchName=${encodeURIComponent('Фильтр')}`,
                adminToken,
              );
              assert.equal(managerContractReport.status, 200);
              const managerContractWorkbook = new ExcelJS.Workbook();
              const managerContractBytes = Buffer.from(
                await managerContractReport.arrayBuffer(),
              );
              await managerContractWorkbook.xlsx.load(
                managerContractBytes as unknown as Parameters<
                  typeof managerContractWorkbook.xlsx.load
                >[0],
              );
              const contractNames = managerContractWorkbook.worksheets[0]!.getColumn(2)
                .values.slice(2)
                .map(String)
                .sort();
              assert.deepEqual(contractNames, [
                'Фильтр завершённых',
                'Фильтр черновиков',
              ]);
            }
          } finally {
            await db.query(
              `UPDATE public."TenantProfiles" SET "ResponsibleManagerId"=$2 WHERE "Id"=$1`,
              [tenantId, previousContractManager.rows[0]!.ResponsibleManagerId],
            );
            await db.query(
              `DELETE FROM public."TenantProfileManagers" WHERE "TenantProfileId"=$1 AND "ManagerId"=$2`,
              [tenantId, contractLinkManagerId],
            );
            await db.query(`DELETE FROM public."CustomerUserProfiles" WHERE "Id"=$1`, [
              contractLinkManagerId,
            ]);
          }
          const editableContractId = randomUUID();
          await db.query(
            `INSERT INTO public."Contracts" ("Id","Name","ContractStartDate","CreationTime","StatusId","TenantId","ContractFinishDate")
             VALUES ($1,'Договор с редактируемой датой регистрации',now()-interval '60 days',now()-interval '60 days',$2,$3,now()+interval '60 days')`,
            [editableContractId, filterDraftStatusId, tenantId],
          );
          const registrationDate = '2018-05-06T00:00:00.000Z';
          const updateContractRegistrationDate = await api(
            `/contracts/${editableContractId}`,
            'PUT',
            {
              name: 'Договор с редактируемой датой регистрации',
              tenantId,
              statusId: filterDraftStatusId,
              contractStartDate: '2026-01-01T00:00:00.000Z',
              contractFinishDate: '2027-01-01T00:00:00.000Z',
              creationTime: registrationDate,
            },
            adminToken,
          );
          assert.equal(
            updateContractRegistrationDate.status,
            200,
            JSON.stringify(updateContractRegistrationDate.body),
          );
          assert.equal(
            new Date(updateContractRegistrationDate.body.creationTime).toLocaleDateString(
              'ru-RU',
              { timeZone: 'Europe/Moscow' },
            ),
            '06.05.2018',
          );
          const persistedRegistrationDate = await db.query(
            `SELECT "CreationTime" FROM public."Contracts" WHERE "Id"=$1`,
            [editableContractId],
          );
          assert.equal(
            new Date(
              persistedRegistrationDate.rows[0]!.CreationTime as Date,
            ).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' }),
            '06.05.2018',
          );
          const packageSortContractIds = [randomUUID(), randomUUID(), randomUUID()];
          const packageSortIds = [randomUUID(), randomUUID(), randomUUID()].sort();
          await db.query(
            `INSERT INTO public."Contracts" ("Id","Name","ContractStartDate","CreationTime","StatusId","TenantId","ContractFinishDate")
             VALUES ($1,'Пакетный порядок первый',now()-interval '90 days',now()-interval '90 days',$3,$4,now()-interval '60 days'),
                    ($2,'Пакетный порядок второй',now()-interval '90 days',now()-interval '90 days',$3,$4,now()-interval '60 days'),
                    ($5,'Пакетный порядок без пакета',now()-interval '90 days',now()-interval '90 days',$3,$4,now()-interval '60 days')`,
            [
              packageSortContractIds[0],
              packageSortContractIds[1],
              filterDraftStatusId,
              tenantId,
              packageSortContractIds[2],
            ],
          );
          await db.query(
            `INSERT INTO public."ServicePackages" ("Id","Name","Style") VALUES ($1,'Янтарный пакет',NULL),($2,'Бета пакет',NULL),($3,'Альфа пакет',NULL)`,
            packageSortIds,
          );
          await db.query(
            `INSERT INTO public."ContractServicePackages" ("ContractId","ServicePackageId","ContractStartDate","ContractFinishDate")
             VALUES ($1,$2,now()-interval '90 days',now()-interval '60 days'),
                   ($1,$3,now()-interval '90 days',now()-interval '60 days'),
                   ($4,$5,now()-interval '90 days',now()-interval '60 days')`,
            [
              packageSortContractIds[0],
              packageSortIds[0],
              packageSortIds[2],
              packageSortContractIds[1],
              packageSortIds[1],
            ],
          );
          const ascendingPackageSort = await api(
            `/contracts?tenantId=${tenantId}&searchName=${encodeURIComponent('Пакетный порядок')}&sorting=servicePackageName%20asc&maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            ascendingPackageSort.status,
            200,
            JSON.stringify(ascendingPackageSort.body),
          );
          assert.deepEqual(
            ascendingPackageSort.body.items.map((item: { id: string }) => item.id),
            [
              packageSortContractIds[2],
              packageSortContractIds[1],
              packageSortContractIds[0],
            ],
          );
          const descendingPackageSort = await api(
            `/contracts?tenantId=${tenantId}&searchName=${encodeURIComponent('Пакетный порядок')}&sorting=servicePackageName%20desc&maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            descendingPackageSort.status,
            200,
            JSON.stringify(descendingPackageSort.body),
          );
          assert.deepEqual(
            descendingPackageSort.body.items.map((item: { id: string }) => item.id),
            [
              packageSortContractIds[0],
              packageSortContractIds[1],
              packageSortContractIds[2],
            ],
          );
          await db.query(`DELETE FROM public."Contracts" WHERE "Id" = ANY($1::uuid[])`, [
            [
              filterCompleteContractId,
              filterDraftContractId,
              editableContractId,
              ...packageSortContractIds,
            ],
          ]);
          await db.query(
            `DELETE FROM public."ServicePackages" WHERE "Id" = ANY($1::uuid[])`,
            [packageSortIds],
          );
          const firstAvatarBytes = Buffer.from([
            137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3,
          ]);
          const firstAvatar = await apiAvatarUpload(
            'avatar.png',
            firstAvatarBytes,
            tenantTicketToken,
          );
          assert.equal(firstAvatar.status, 201, JSON.stringify(firstAvatar.body));
          const readAvatar = await rawApi('/portal/avatar', tenantTicketToken);
          assert.equal(readAvatar.status, 200);
          assert.equal(readAvatar.headers.get('content-type'), 'image/png');
          assert.deepEqual(Buffer.from(await readAvatar.arrayBuffer()), firstAvatarBytes);
          const secondAvatarBytes = Buffer.from([255, 216, 255, 4, 5, 6]);
          const secondAvatar = await apiAvatarUpload(
            'avatar.jpg',
            secondAvatarBytes,
            tenantTicketToken,
          );
          assert.equal(secondAvatar.status, 201, JSON.stringify(secondAvatar.body));
          assert.notEqual(secondAvatar.body.id, firstAvatar.body.id);
          assert.equal(
            (
              await db.query(
                `SELECT 1 FROM public."NextJobs" WHERE "Kind"='file.delete-if-unreferenced' AND "DedupeKey"=$1`,
                [`avatar-replaced:${firstAvatar.body.id}:${secondAvatar.body.id}`],
              )
            ).rowCount,
            1,
          );
          const currentAvatar = await rawApi('/portal/avatar', tenantTicketToken);
          assert.equal(currentAvatar.headers.get('content-type'), 'image/jpeg');
          assert.deepEqual(
            Buffer.from(await currentAvatar.arrayBuffer()),
            secondAvatarBytes,
          );
          await db.query(`DELETE FROM public."Tickets" WHERE "Id"=$1`, [renewal.body.Id]);
          await db.query(`UPDATE public."Contracts" SET "IsDeleted"=true WHERE "Id"=$1`, [
            renewalContractId,
          ]);
          assert.equal(
            (
              await api(
                '/portal/renewals',
                'POST',
                {
                  contractId: renewalContractId,
                  description: 'Не должен создаться от имени сотрудника',
                },
                adminToken,
              )
            ).status,
            403,
          );
          const operationTicket = await db.query(
            `INSERT INTO public."Tickets" ("Subject","Description","AttachmentsCount","TicketTypeId","TicketStatusId","TenantId","CreatorId","CreationTime","ContractId","TicketSectionId") VALUES ('Заявка для операций','Начальный текст',0,$1,$2,$3,$4,now(),$5,$6) RETURNING "Id"`,
            [
              ticketTypeId,
              ticketStatusId,
              tenantId,
              adminId,
              operationContractId,
              sectionOldId,
            ],
          );
          const operationTicketId = String(operationTicket.rows[0]!.Id);
          const standaloneHistoryTicket = await db.query(
            `INSERT INTO public."Tickets" ("Subject","Description","AttachmentsCount","TicketTypeId","TicketStatusId","TenantId","CreatorId","CreationTime") VALUES ('Standalone history API','Начальный статус',0,$1,$2,$3,$4,now()) RETURNING "Id"`,
            [ticketTypeId, ticketStatusId, tenantId, adminId],
          );
          const standaloneHistoryTicketId = Number(standaloneHistoryTicket.rows[0]!.Id);
          const adminHistoryTicket = await db.query(
            `INSERT INTO public."Tickets" ("Subject","Description","AttachmentsCount","TicketTypeId","TicketStatusId","TenantId","CreatorId","CreationTime") VALUES ('Admin history API','Начальный статус',0,$1,$2,$3,$4,now()) RETURNING "Id"`,
            [ticketTypeId, ticketStatusId, tenantId, adminId],
          );
          const adminHistoryTicketId = Number(adminHistoryTicket.rows[0]!.Id);
          const standaloneTargetStatus = await db.query<{
            Id: string;
            DisplayName: string;
          }>(
            `SELECT "Id","DisplayName" FROM public."TicketStatuses" WHERE "Id"<>$1 ORDER BY "Name" LIMIT 1`,
            [ticketStatusId],
          );
          assert.ok(standaloneTargetStatus.rows[0]);
          const adminHistoryTemplateId = randomUUID();
          await db.query(
            `INSERT INTO public."AnswerTemplates" ("Id","Title","Description") VALUES ($1,'Admin history fixture','Шаблон специалиста')`,
            [adminHistoryTemplateId],
          );
          const adminHistoryWithoutCreate = await api(
            '/ticket-histories/admin',
            'POST',
            {
              description: 'Сообщение без grant',
              ticketId: adminHistoryTicketId,
            },
            tenantTicketToken,
          );
          assert.equal(adminHistoryWithoutCreate.status, 403);
          const adminHistoryCreate = await api(
            '/ticket-histories/admin',
            'POST',
            {
              Description: 'Дополнение',
              TicketId: adminHistoryTicketId,
              TicketHoursSpentHistoryCount: 0,
              Type: 4,
              ConstraintTypeId: '00000000-0000-0000-0000-000000000000',
              TicketStatusId: standaloneTargetStatus.rows[0]!.Id,
              AnswerTemplateId: adminHistoryTemplateId,
              CreatorId: adminId,
              IsInternal: true,
            },
            adminToken,
          );
          assert.equal(
            adminHistoryCreate.status,
            201,
            JSON.stringify(adminHistoryCreate.body),
          );
          assert.equal(
            adminHistoryCreate.body.Description,
            'Шаблон специалиста Дополнение',
          );
          assert.equal(adminHistoryCreate.body.Type, 5);
          assert.equal(adminHistoryCreate.body.IsInternal, true);
          assert.equal(adminHistoryCreate.body.IsSpecialistMessage, true);
          assert.equal(adminHistoryCreate.body.CreatorId, adminId);
          const adminStatusEvent = await db.query(
            `SELECT "Description","CreatorId" FROM public."TicketHistory" WHERE "TicketId"=$1 AND "Type"=6 AND "TicketStatusId"=$2`,
            [adminHistoryTicketId, standaloneTargetStatus.rows[0]!.Id],
          );
          assert.equal(adminStatusEvent.rows.length, 1);
          assert.equal(adminStatusEvent.rows[0]!.CreatorId, null);
          assert.equal(
            adminStatusEvent.rows[0]!.Description,
            `Статус заявки изменён на "${standaloneTargetStatus.rows[0]!.DisplayName ?? ''}"`,
          );
          const missingAdminTemplate = await api(
            '/ticket-histories/admin',
            'POST',
            {
              description: 'Продолжение без шаблона',
              ticketId: adminHistoryTicketId,
              ticketStatusId: standaloneTargetStatus.rows[0]!.Id,
              answerTemplateId: randomUUID(),
              creatorId: null,
            },
            adminToken,
          );
          assert.equal(missingAdminTemplate.status, 201);
          assert.equal(missingAdminTemplate.body.Description, ' Продолжение без шаблона');
          assert.equal(missingAdminTemplate.body.Type, 1);
          assert.equal(missingAdminTemplate.body.CreatorId, null);
          const replySameStatus = await api(
            `/tickets/${adminHistoryTicketId}/reply`,
            'POST',
            {
              description: 'Ответ через композитный экран',
              statusId: standaloneTargetStatus.rows[0]!.Id,
            },
            adminToken,
          );
          assert.equal(replySameStatus.status, 201, JSON.stringify(replySameStatus.body));
          assert.equal(
            replySameStatus.body.Description,
            ' Ответ через композитный экран',
          );
          const replyTicketAudit = await db.query(
            `SELECT "LastModifierId" FROM public."Tickets" WHERE "Id"=$1`,
            [adminHistoryTicketId],
          );
          assert.equal(replyTicketAudit.rows[0]!.LastModifierId, hostAdminId);
          const adminSameStatusEvents = await db.query(
            `SELECT count(*)::int AS count FROM public."TicketHistory" WHERE "TicketId"=$1 AND "Type"=6`,
            [adminHistoryTicketId],
          );
          assert.equal(adminSameStatusEvents.rows[0]!.count, 1);
          const emptyStandaloneDescription = await api(
            '/ticket-histories',
            'POST',
            {
              description: '   ',
              ticketId: standaloneHistoryTicketId,
              ticketStatusId,
            },
            adminToken,
          );
          assert.equal(emptyStandaloneDescription.status, 400);
          const standaloneTicketGetKey = `standalone-${randomUUID()}`;
          await db.query(
            `UPDATE public."AbpPermissionGrants" SET "ProviderKey"=$1 WHERE "TenantId" IS NULL AND "ProviderName"='R' AND "ProviderKey"='admin' AND "Name"='Ticket.Get'`,
            [standaloneTicketGetKey],
          );
          try {
            const noCreateGrant = await api(
              '/ticket-histories',
              'POST',
              {
                description: 'Запрет без TicketHistory.Create',
                ticketId: standaloneHistoryTicketId,
                ticketStatusId: ticketStatusId,
              },
              tenantTicketToken,
            );
            assert.equal(noCreateGrant.status, 403);
            const standaloneHistoryIdInput = randomUUID();
            const standaloneHistoryCreate = await api(
              '/ticket-histories',
              'POST',
              {
                description: 'Отдельное сообщение с изменением статуса',
                ticketId: standaloneHistoryTicketId,
                ticketStatusId: standaloneTargetStatus.rows[0]!.Id,
                ticketHistoryId: standaloneHistoryIdInput,
                creatorId: adminId,
                type: 4,
                attachments: [],
              },
              adminToken,
            );
            assert.equal(
              standaloneHistoryCreate.status,
              201,
              JSON.stringify(standaloneHistoryCreate.body),
            );
            assert.notEqual(standaloneHistoryCreate.body.Id, standaloneHistoryIdInput);
            assert.equal(
              standaloneHistoryCreate.body.Description,
              'Отдельное сообщение с изменением статуса',
            );
            assert.equal(standaloneHistoryCreate.body.CreatorId, adminId);
            assert.equal(
              standaloneHistoryCreate.body.TicketStatusId,
              standaloneTargetStatus.rows[0]!.Id,
            );
            assert.equal(standaloneHistoryCreate.body.Type, 0);
            assert.equal(standaloneHistoryCreate.body.IsSpecialistMessage, false);
            assert.equal(standaloneHistoryCreate.body.Attachments, null);
            assert.equal(standaloneHistoryCreate.body.MiddleName, null);
            const standaloneStatusHistory = await db.query(
              `SELECT "Description","Type","CreatorId","TicketStatusId" FROM public."TicketHistory" WHERE "TicketId"=$1 ORDER BY "CreationTime","Id"`,
              [standaloneHistoryTicketId],
            );
            assert.equal(standaloneStatusHistory.rows.length, 2);
            const standalonePrimaryRow = standaloneStatusHistory.rows.find(
              (row) => row.Type === 0,
            );
            const standaloneStatusRow = standaloneStatusHistory.rows.find(
              (row) => row.Type === 6,
            );
            assert.ok(standalonePrimaryRow);
            assert.ok(standaloneStatusRow);
            assert.equal(standaloneStatusRow.CreatorId, null);
            assert.equal(
              standaloneStatusRow.Description,
              `Статус заявки изменён на "${
                (
                  await db.query<{ DisplayName: string }>(
                    `SELECT COALESCE("DisplayName",'') AS "DisplayName" FROM public."TicketStatuses" WHERE "Id"=$1`,
                    [ticketStatusId],
                  )
                ).rows[0]!.DisplayName
              }"`,
            );
            const standaloneTicketState = await db.query<{ TicketStatusId: string }>(
              `SELECT "TicketStatusId" FROM public."Tickets" WHERE "Id"=$1`,
              [standaloneHistoryTicketId],
            );
            assert.equal(
              standaloneTicketState.rows[0]!.TicketStatusId,
              standaloneTargetStatus.rows[0]!.Id,
            );
            const sameStatusHistory = await api(
              '/ticket-histories',
              'POST',
              {
                description: 'Повторное сообщение без смены статуса',
                ticketId: standaloneHistoryTicketId,
                ticketStatusId: standaloneTargetStatus.rows[0]!.Id,
                creatorId: null,
                type: 0,
                attachments: [],
              },
              adminToken,
            );
            assert.equal(
              sameStatusHistory.status,
              201,
              JSON.stringify(sameStatusHistory.body),
            );
            assert.equal(sameStatusHistory.body.Type, 1);
            const finalStandaloneStatusRows = await db.query(
              `SELECT "Id" FROM public."TicketHistory" WHERE "TicketId"=$1 AND "Type"=6 AND NOT "IsDeleted"`,
              [standaloneHistoryTicketId],
            );
            assert.equal(finalStandaloneStatusRows.rows.length, 1);
            const ignoredAttachments = await db.query(
              `SELECT count(*)::int AS count FROM public."TicketHistoryAttachments" WHERE "TicketHistoryId"=$1`,
              [sameStatusHistory.body.Id],
            );
            assert.equal(ignoredAttachments.rows[0]!.count, 0);
          } finally {
            await db.query(
              `UPDATE public."AbpPermissionGrants" SET "ProviderKey"='admin' WHERE "TenantId" IS NULL AND "ProviderName"='R' AND "ProviderKey"=$1 AND "Name"='Ticket.Get'`,
              [standaloneTicketGetKey],
            );
          }
          await db.query(`UPDATE public."Tickets" SET "IsDeleted"=true WHERE "Id"=$1`, [
            standaloneHistoryTicketId,
          ]);
          await db.query(`UPDATE public."Tickets" SET "IsDeleted"=true WHERE "Id"=$1`, [
            adminHistoryTicketId,
          ]);
          const oldSectionCount = await db.query(
            `SELECT "Count" FROM public."ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=$1 AND "TicketSectionId"=$2 AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int`,
            [operationContractId, sectionOldId],
          );
          assert.equal(oldSectionCount.rows[0]!.Count, 1);
          const descriptionDenied = await api(
            `/tickets/${operationTicketId}/description`,
            'PATCH',
            { description: 'Клиенту нельзя менять описание' },
          );
          assert.equal(descriptionDenied.status, 401);
          const tenantDescriptionUpdated = await api(
            `/tickets/${operationTicketId}/description`,
            'PATCH',
            { description: 'Клиент обновил описание' },
            tenantTicketToken,
          );
          assert.equal(tenantDescriptionUpdated.status, 403);
          const descriptionUpdated = await api(
            `/tickets/${operationTicketId}/description`,
            'PATCH',
            { description: 'Обновлённое описание' },
            adminToken,
          );
          assert.equal(descriptionUpdated.status, 200);
          assert.equal(descriptionUpdated.body.Description, 'Обновлённое описание');
          const sectionUpdated = await api(
            `/tickets/${operationTicketId}/section`,
            'POST',
            { sectionId: sectionNewId },
            adminToken,
          );
          assert.equal(sectionUpdated.status, 201);
          assert.equal(sectionUpdated.body.TicketSectionId, sectionNewId);
          const sectionCounters = await db.query(
            `SELECT "TicketSectionId","Count" FROM public."ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=$1 AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int ORDER BY "TicketSectionId"`,
            [operationContractId],
          );
          const sectionCounts = Object.fromEntries(
            sectionCounters.rows.map((row) => [row.TicketSectionId, row.Count]),
          );
          assert.deepEqual(sectionCounts, {
            [sectionOldId]: 0,
            [sectionNewId]: 1,
          });
          const fallbackSectionTicket = await db.query(
            `INSERT INTO public."Tickets" ("Subject","Description","AttachmentsCount","TicketTypeId","TicketStatusId","TenantId","CreatorId","CreationTime","TicketSectionId") VALUES ('Заявка без договора','Fallback выбора договора',0,$1,$2,$3,$4,now(),$5) RETURNING "Id"`,
            [ticketTypeId, ticketStatusId, tenantId, adminId, sectionOldId],
          );
          const fallbackSectionTicketId = Number(fallbackSectionTicket.rows[0]!.Id);
          const legacyFallbackContract = await db.query(
            `SELECT "Id","ContractFinishDate" FROM public."Contracts" WHERE "TenantId"=$1 AND NOT "IsDeleted" ORDER BY "ContractFinishDate" DESC LIMIT 1`,
            [tenantId],
          );
          assert.ok(legacyFallbackContract.rows[0]);
          assert.ok(
            new Date(legacyFallbackContract.rows[0]!.ContractFinishDate).getTime() >
              Date.now(),
            'The legacy fallback only updates counters when the latest non-deleted tenant contract is still active.',
          );
          await db.query(
            `UPDATE public."Contracts" SET "IsDeleted"=true,"ContractFinishDate"=(SELECT "ContractFinishDate" FROM public."Contracts" WHERE "Id"=$2)+interval '365 days' WHERE "Id"=$1`,
            [renewalContractId, legacyFallbackContract.rows[0]!.Id],
          );
          await db.query(
            `INSERT INTO public."ContractTicketsByTicketSectionByMonths" ("ContractId","TicketSectionId","Year","Month","Count") VALUES ($1,$3,extract(year FROM now())::int,extract(month FROM now())::int,4),($2,$3,extract(year FROM now())::int,extract(month FROM now())::int,9) ON CONFLICT ("ContractId","TicketSectionId","Year","Month") DO UPDATE SET "Count"=EXCLUDED."Count"`,
            [legacyFallbackContract.rows[0]!.Id, renewalContractId, sectionOldId],
          );
          const fallbackSectionUpdated = await api(
            `/tickets/${fallbackSectionTicketId}/section`,
            'POST',
            { sectionId: sectionNewId },
            adminToken,
          );
          assert.equal(fallbackSectionUpdated.status, 201);
          const fallbackSectionCounts = await db.query(
            `SELECT "ContractId","Count" FROM public."ContractTicketsByTicketSectionByMonths" WHERE "TicketSectionId"=$1 AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int AND "ContractId"=ANY($2::uuid[])`,
            [sectionOldId, [legacyFallbackContract.rows[0]!.Id, renewalContractId]],
          );
          assert.deepEqual(
            Object.fromEntries(
              fallbackSectionCounts.rows.map((row) => [row.ContractId, row.Count]),
            ),
            { [legacyFallbackContract.rows[0]!.Id]: 3, [renewalContractId]: 9 },
            'A soft-deleted latest contract is ignored when the legacy section update selects its fallback contract.',
          );
          await db.query(`DELETE FROM public."Tickets" WHERE "Id"=$1`, [
            fallbackSectionTicketId,
          ]);
          await db.query(
            `DELETE FROM public."ContractTicketsByTicketSectionByMonths" WHERE "TicketSectionId"=$1 AND "ContractId"=ANY($2::uuid[]) AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int`,
            [sectionOldId, [legacyFallbackContract.rows[0]!.Id, renewalContractId]],
          );
          const nextStatusId = randomUUID();
          await db.query(
            `INSERT INTO public."TicketStatuses" ("Id","Name","DisplayName") VALUES ($1,'IntegrationStatus','Готово')`,
            [nextStatusId],
          );
          const statusUpdated = await api(
            `/tickets/${operationTicketId}/status`,
            'POST',
            { statusId: nextStatusId },
            adminToken,
          );
          assert.equal(statusUpdated.status, 201, JSON.stringify(statusUpdated.body));
          assert.equal(statusUpdated.body.changed, true);
          const statusHistory = await db.query(
            `SELECT "Description","TicketStatusId","Type","CreatorId" FROM public."TicketHistory" WHERE "Id"=$1`,
            [statusUpdated.body.TicketHistoryId],
          );
          assert.equal(
            statusHistory.rows[0]!.Description,
            'Статус заявки изменён на "Готово"',
          );
          assert.equal(statusHistory.rows[0]!.TicketStatusId, nextStatusId);
          assert.equal(statusHistory.rows[0]!.Type, 6);
          assert.equal(statusHistory.rows[0]!.CreatorId, null);
          const sameStatus = await api(
            `/tickets/${operationTicketId}/status`,
            'POST',
            { statusId: nextStatusId },
            adminToken,
          );
          assert.equal(sameStatus.status, 201);
          assert.equal(sameStatus.body.changed, false);
          const ticketStatusHistoryCount = await db.query(
            `SELECT count(*)::int AS count FROM public."TicketHistory" WHERE "TicketId"=$1 AND "Type"=6`,
            [operationTicketId],
          );
          assert.equal(ticketStatusHistoryCount.rows[0]!.count, 1);
          const patchStatusId = randomUUID();
          await db.query(
            `INSERT INTO public."TicketStatuses" ("Id","Name","DisplayName") VALUES ($1,'PatchStatus','Изменён через PATCH')`,
            [patchStatusId],
          );
          const patchedStatus = await api(
            `/tickets/${operationTicketId}`,
            'PATCH',
            { statusId: patchStatusId },
            adminToken,
          );
          assert.equal(patchedStatus.status, 200, JSON.stringify(patchedStatus.body));
          assert.equal(patchedStatus.body.TicketStatusId, patchStatusId);
          const patchedStatusHistory = await db.query(
            `SELECT "Description","Type","CreatorId" FROM public."TicketHistory" WHERE "TicketId"=$1 AND "TicketStatusId"=$2 ORDER BY "CreationTime" DESC LIMIT 1`,
            [operationTicketId, patchStatusId],
          );
          assert.equal(
            patchedStatusHistory.rows[0]!.Description,
            'Статус заявки изменён на "Изменён через PATCH"',
          );
          assert.equal(patchedStatusHistory.rows[0]!.Type, 6);
          assert.equal(patchedStatusHistory.rows[0]!.CreatorId, hostAdminId);
          const tenantPatchDenied = await api(
            `/tickets/${operationTicketId}`,
            'PATCH',
            { subject: 'Клиенту запрещено менять заявку целиком' },
            tenantTicketToken,
          );
          assert.equal(tenantPatchDenied.status, 403);
          const tenantFullTicketUpdateDenied = await api(
            `/tickets/${operationTicketId}`,
            'PUT',
            {
              subject: 'Клиенту запрещено менять DTO заявки',
              description: 'Нет доступа',
              ticketTypeId,
              tenantId,
              ticketStatusId,
              ticketSectionId: sectionOldId,
              creatorId: adminId,
              contractId: operationContractId,
            },
            tenantTicketToken,
          );
          assert.equal(tenantFullTicketUpdateDenied.status, 403);
          const replacementTypeId = randomUUID();
          await db.query(
            `INSERT INTO public."TicketTypes" ("Id","Name","SLATime") VALUES ($1,'Тип с коротким SLA','02:00:00'::interval)`,
            [replacementTypeId],
          );
          const calendarYear = new Date().getUTCFullYear();
          await db.query(
            `INSERT INTO backend.work_calendar_cache(key,value,expires_at) VALUES($1,$2::jsonb,make_date($3+1,1,1)) ON CONFLICT(key) DO UPDATE SET value=excluded.value,expires_at=excluded.expires_at`,
            [
              `WorkCalendar_${calendarYear}`,
              JSON.stringify({ holidays: [], workDays: [] }),
              calendarYear,
            ],
          );
          const calendarTestYear = calendarYear + 1;
          const calendarTestKey = `WorkCalendar_${calendarTestYear}`;
          await db.query(
            `INSERT INTO backend.work_calendar_cache(key,value,expires_at) VALUES($1,$2::jsonb,make_date($3+1,1,1)) ON CONFLICT(key) DO UPDATE SET value=excluded.value,expires_at=excluded.expires_at`,
            [
              calendarTestKey,
              JSON.stringify({
                holidays: [`${calendarTestYear}-01-01`, `${calendarTestYear}-01-02`],
                workDays: [`${calendarTestYear}-01-04`, `${calendarTestYear}-01-09`],
              }),
              calendarTestYear,
            ],
          );
          try {
            const calendarCounts = await api(
              `/calendars/count-days?startDate=${calendarTestYear}-01-01&endDate=${calendarTestYear}-01-09`,
              'GET',
              undefined,
              tenantTicketToken,
            );
            assert.equal(calendarCounts.status, 200);
            assert.deepEqual(calendarCounts.body, {
              countWeekends: 1,
              countWorkdays: 2,
              countHolidays: 1,
              countDays: 9,
            });
            const calendarHolidays = await api(
              `/calendars/holidays?startDate=${calendarTestYear}-01-01&endDate=${calendarTestYear}-01-09`,
              'GET',
              undefined,
              tenantTicketToken,
            );
            assert.deepEqual(calendarHolidays.body, [
              `${calendarTestYear}-01-01T00:00:00.000Z`,
              `${calendarTestYear}-01-02T00:00:00.000Z`,
            ]);
            assert.equal(
              (
                await api(
                  `/calendars/count-days?startDate=${calendarTestYear}-01-01&endDate=${calendarTestYear}-01-09`,
                )
              ).status,
              401,
            );
          } finally {
            await db.query('DELETE FROM backend.work_calendar_cache WHERE key=$1', [
              calendarTestKey,
            ]);
          }
          const previousMonthTypeId = randomUUID();
          const updatedMonthTypeId = randomUUID();
          const previousMonthSectionId = randomUUID();
          const updatedMonthSectionId = randomUUID();
          await db.query(
            'INSERT INTO public."TicketTypes" ("Id","Name") VALUES ($1,$2),($3,$4)',
            [
              previousMonthTypeId,
              'Переход года: старый тип',
              updatedMonthTypeId,
              'Переход года: новый тип',
            ],
          );
          await db.query(
            'INSERT INTO public."TicketSections" ("Id","Name") VALUES ($1,$2),($3,$4)',
            [
              previousMonthSectionId,
              'Переход года: старый раздел',
              updatedMonthSectionId,
              'Переход года: новый раздел',
            ],
          );
          const previousMonthTicket = await db.query(
            `INSERT INTO public."Tickets" ("Subject","Description","AttachmentsCount","TicketTypeId","TicketStatusId","TenantId","CreatorId","CreationTime","ContractId","TicketSectionId")
             VALUES ('Граница календарного года','Проверка месячных счётчиков',0,$1,$2,$3,$4,date_trunc('year',now())-interval '1 second',$5,$6) RETURNING "Id"`,
            [
              previousMonthTypeId,
              ticketStatusId,
              tenantId,
              adminId,
              operationContractId,
              previousMonthSectionId,
            ],
          );
          const previousMonthTicketId = String(previousMonthTicket.rows[0]!.Id);
          const previousMonthTypeUpdate = await api(
            `/tickets/${previousMonthTicketId}/type`,
            'POST',
            { typeId: updatedMonthTypeId },
            adminToken,
          );
          assert.equal(
            previousMonthTypeUpdate.status,
            201,
            JSON.stringify(previousMonthTypeUpdate.body),
          );
          const previousMonthSectionUpdate = await api(
            `/tickets/${previousMonthTicketId}/section`,
            'POST',
            { sectionId: updatedMonthSectionId },
            adminToken,
          );
          assert.equal(
            previousMonthSectionUpdate.status,
            201,
            JSON.stringify(previousMonthSectionUpdate.body),
          );
          const priorYearBoundaryCounters = await db.query(
            `SELECT
              (SELECT "Count" FROM public."ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1 AND "TicketTypeId"=$2 AND "Year"=extract(year FROM date_trunc('year',now())-interval '1 second')::int AND "Month"=extract(month FROM date_trunc('year',now())-interval '1 second')::int) AS old_type,
              (SELECT "Count" FROM public."ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1 AND "TicketTypeId"=$3 AND "Year"=extract(year FROM date_trunc('year',now())-interval '1 second')::int AND "Month"=extract(month FROM date_trunc('year',now())-interval '1 second')::int) AS new_type,
              (SELECT "Count" FROM public."ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=$1 AND "TicketSectionId"=$4 AND "Year"=extract(year FROM date_trunc('year',now())-interval '1 second')::int AND "Month"=extract(month FROM date_trunc('year',now())-interval '1 second')::int) AS old_section,
              (SELECT "Count" FROM public."ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=$1 AND "TicketSectionId"=$5 AND "Year"=extract(year FROM date_trunc('year',now())-interval '1 second')::int AND "Month"=extract(month FROM date_trunc('year',now())-interval '1 second')::int) AS new_section`,
            [
              operationContractId,
              previousMonthTypeId,
              updatedMonthTypeId,
              previousMonthSectionId,
              updatedMonthSectionId,
            ],
          );
          assert.deepEqual(priorYearBoundaryCounters.rows[0], {
            old_type: 0,
            new_type: 1,
            old_section: 0,
            new_section: 1,
          });
          await db.query('DELETE FROM public."Tickets" WHERE "Id"=$1', [
            previousMonthTicketId,
          ]);
          await db.query(
            'DELETE FROM public."ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1 AND "TicketTypeId"=ANY($2::uuid[])',
            [operationContractId, [previousMonthTypeId, updatedMonthTypeId]],
          );
          await db.query(
            'DELETE FROM public."ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=$1 AND "TicketSectionId"=ANY($2::uuid[])',
            [operationContractId, [previousMonthSectionId, updatedMonthSectionId]],
          );
          await db.query('DELETE FROM public."TicketTypes" WHERE "Id"=ANY($1::uuid[])', [
            [previousMonthTypeId, updatedMonthTypeId],
          ]);
          await db.query(
            'DELETE FROM public."TicketSections" WHERE "Id"=ANY($1::uuid[])',
            [[previousMonthSectionId, updatedMonthSectionId]],
          );
          const fallbackOldTypeId = randomUUID();
          const fallbackNewTypeId = randomUUID();
          await db.query(
            'INSERT INTO public."TicketTypes" ("Id","Name") VALUES ($1,$2),($3,$4)',
            [
              fallbackOldTypeId,
              'Fallback-счётчик: старый тип',
              fallbackNewTypeId,
              'Fallback-счётчик: новый тип',
            ],
          );
          const noContractFallbackTicket = await db.query(
            `INSERT INTO public."Tickets" ("Subject","Description","AttachmentsCount","TicketTypeId","TicketStatusId","TenantId","CreatorId","CreationTime")
             VALUES ('Fallback-счётчик без договора','Legacy fallback type counters',0,$1,$2,$3,$4,now()) RETURNING "Id"`,
            [fallbackOldTypeId, ticketStatusId, tenantId, adminId],
          );
          const noContractFallbackTicketId = String(noContractFallbackTicket.rows[0]!.Id);
          await db.query(
            `INSERT INTO public."ContractTicketsByTicketTypeByMonths" ("ContractId","TicketTypeId","Year","Month","Count")
             VALUES ($1,$3,extract(year FROM now())::int,extract(month FROM now())::int,4),($2,$3,extract(year FROM now())::int,extract(month FROM now())::int,9)
             ON CONFLICT ("ContractId","TicketTypeId","Year","Month") DO UPDATE SET "Count"=EXCLUDED."Count"`,
            [legacyFallbackContract.rows[0]!.Id, renewalContractId, fallbackOldTypeId],
          );
          const noContractFallbackTypeUpdate = await api(
            `/tickets/${noContractFallbackTicketId}/type`,
            'POST',
            { typeId: fallbackNewTypeId },
            adminToken,
          );
          assert.equal(
            noContractFallbackTypeUpdate.status,
            201,
            JSON.stringify(noContractFallbackTypeUpdate.body),
          );
          assert.equal(noContractFallbackTypeUpdate.body.TicketTypeId, fallbackNewTypeId);
          const fallbackTypeCounters = await db.query(
            `SELECT "ContractId","TicketTypeId","Count" FROM public."ContractTicketsByTicketTypeByMonths"
             WHERE "ContractId"=ANY($1::uuid[]) AND "TicketTypeId"=ANY($2::uuid[]) AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int`,
            [
              [legacyFallbackContract.rows[0]!.Id, renewalContractId],
              [fallbackOldTypeId, fallbackNewTypeId],
            ],
          );
          assert.deepEqual(
            Object.fromEntries(
              fallbackTypeCounters.rows.map((row) => [
                `${row.ContractId}:${row.TicketTypeId}`,
                row.Count,
              ]),
            ),
            {
              [`${legacyFallbackContract.rows[0]!.Id}:${fallbackOldTypeId}`]: 3,
              [`${renewalContractId}:${fallbackOldTypeId}`]: 9,
            },
            'A no-ContractId ticket decrements only the active legacy fallback contract and does not add a new group through the SQL trigger.',
          );
          await db.query('DELETE FROM public."Tickets" WHERE "Id"=$1', [
            noContractFallbackTicketId,
          ]);
          await db.query(
            'DELETE FROM public."ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=ANY($1::uuid[]) AND "TicketTypeId"=ANY($2::uuid[]) AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int',
            [
              [legacyFallbackContract.rows[0]!.Id, renewalContractId],
              [fallbackOldTypeId, fallbackNewTypeId],
            ],
          );
          await db.query('DELETE FROM public."TicketTypes" WHERE "Id"=ANY($1::uuid[])', [
            [fallbackOldTypeId, fallbackNewTypeId],
          ]);
          const fullTicketUpdateStartedAt = Date.now();
          const fullTicketUpdate = await api(
            `/tickets/${operationTicketId}`,
            'PUT',
            {
              subject: 'Заявка обновлена через полный DTO',
              description: 'Обновлённое описание',
              ticketTypeId: replacementTypeId,
              tenantId,
              ticketStatusId,
              ticketSectionId: sectionOldId,
              creatorId: adminId,
              contractId: operationContractId,
              readByClientDate: null,
              readBySpecialistDate: null,
            },
            adminToken,
          );
          assert.equal(
            fullTicketUpdate.status,
            200,
            JSON.stringify(fullTicketUpdate.body),
          );
          assert.equal(
            fullTicketUpdate.body.Subject,
            'Заявка обновлена через полный DTO',
          );
          assert.equal(fullTicketUpdate.body.Description, 'Обновлённое описание');
          assert.equal(fullTicketUpdate.body.TicketTypeId, replacementTypeId);
          assert.equal(fullTicketUpdate.body.TenantId, tenantId);
          assert.equal(fullTicketUpdate.body.TicketStatusId, ticketStatusId);
          assert.equal(fullTicketUpdate.body.TicketSectionId, sectionOldId);
          assert.equal(fullTicketUpdate.body.CreatorId, adminId);
          assert.equal(fullTicketUpdate.body.ContractId, operationContractId);
          assert.equal(fullTicketUpdate.body.ReadByClientDate, null);
          assert.equal(fullTicketUpdate.body.ReadBySpecialistDate, null);
          assert.equal(fullTicketUpdate.body.LastModifierId, hostAdminId);
          const fullUpdateDueDate = new Date(fullTicketUpdate.body.DueDate).getTime();
          assert.ok(
            fullUpdateDueDate >= fullTicketUpdateStartedAt + 2 * 60 * 60 * 1000 - 5000,
          );
          assert.ok(
            fullUpdateDueDate <= fullTicketUpdateStartedAt + 2 * 60 * 60 * 1000 + 5000,
          );
          const partialTicketUpdate = await api(
            `/tickets/${operationTicketId}`,
            'PATCH',
            {
              subject: 'Частично изменённая заявка',
              ticketTypeId,
            },
            adminToken,
          );
          assert.equal(
            partialTicketUpdate.status,
            200,
            JSON.stringify(partialTicketUpdate.body),
          );
          assert.equal(partialTicketUpdate.body.Subject, 'Частично изменённая заявка');
          assert.equal(partialTicketUpdate.body.TicketTypeId, ticketTypeId);
          assert.ok(partialTicketUpdate.body.DueDate);
          const typeUpdated = await api(
            `/tickets/${operationTicketId}/type`,
            'POST',
            { typeId: replacementTypeId },
            adminToken,
          );
          assert.equal(typeUpdated.status, 201, JSON.stringify(typeUpdated.body));
          assert.equal(typeUpdated.body.TicketTypeId, replacementTypeId);
          const dueDate = new Date(typeUpdated.body.DueDate).getTime();
          const now = Date.now();
          assert.ok(dueDate >= now + 2 * 60 * 60 * 1000 - 5000);
          assert.ok(dueDate <= now + 26 * 60 * 60 * 1000);
          const typeCounters = await db.query(
            `SELECT "TicketTypeId","Count" FROM public."ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1 AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int ORDER BY "TicketTypeId"`,
            [operationContractId],
          );
          const typeCounts = Object.fromEntries(
            typeCounters.rows.map((row) => [row.TicketTypeId, row.Count]),
          );
          assert.equal(typeCounts[ticketTypeId], 0);
          assert.equal(typeCounts[replacementTypeId], 1);
          const ticketConstraintTypeId = randomUUID();
          await db.query(
            `INSERT INTO public."ConstraintTypes" ("Id","Name") VALUES ($1,'Часы')`,
            [ticketConstraintTypeId],
          );
          const noContractLimit = await api(
            `/tickets/${ticketId}/constraint`,
            'POST',
            { constraintTypeId: ticketConstraintTypeId, value: 3 },
            adminToken,
          );
          assert.equal(noContractLimit.status, 409);
          const emptyConstraint = await api(
            `/tickets/${operationTicketId}/constraint`,
            'POST',
            { constraintTypeId: '00000000-0000-0000-0000-000000000000', value: 3 },
            adminToken,
          );
          assert.equal(emptyConstraint.status, 201);
          assert.equal(emptyConstraint.body.ignored, true);
          const constraintUpdated = await api(
            `/tickets/${operationTicketId}/constraint`,
            'POST',
            { constraintTypeId: ticketConstraintTypeId, value: 3 },
            adminToken,
          );
          assert.equal(
            constraintUpdated.status,
            201,
            JSON.stringify(constraintUpdated.body),
          );
          assert.equal(constraintUpdated.body.Spent, 3);
          const constraintAudit = await db.query(
            `SELECT "Id","Type","Description" FROM public."TicketHistory" WHERE "Id"=ANY($1::uuid[]) ORDER BY "Type"`,
            [
              [
                constraintUpdated.body.TicketHistoryId,
                constraintUpdated.body.LimitHistoryId,
              ],
            ],
          );
          assert.deepEqual(
            constraintAudit.rows.map((row) => row.Type),
            [1, 4],
          );
          assert.match(
            constraintAudit.rows[1]!.Description,
            /ограничение типа "Часы" в размере 3/,
          );
          const spentAudit = await db.query(
            `SELECT "Spent","ConstraintTypeId","TicketHistoryId" FROM public."TicketHoursSpentHistories" WHERE "Id"=$1`,
            [constraintUpdated.body.Id],
          );
          assert.equal(spentAudit.rows[0]!.Spent, 3);
          assert.equal(spentAudit.rows[0]!.ConstraintTypeId, ticketConstraintTypeId);
          assert.equal(
            spentAudit.rows[0]!.TicketHistoryId,
            constraintUpdated.body.TicketHistoryId,
          );
          const constraintMonth = await db.query(
            `SELECT "Sum" FROM public."ContractConstraintsByMonths" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int`,
            [operationContractId, ticketConstraintTypeId],
          );
          assert.equal(constraintMonth.rows[0]!.Sum, 3);
          const zeroConstraint = await api(
            `/tickets/${operationTicketId}/constraint`,
            'POST',
            { constraintTypeId: ticketConstraintTypeId, value: 0 },
            adminToken,
          );
          assert.equal(zeroConstraint.status, 201, JSON.stringify(zeroConstraint.body));
          assert.equal(zeroConstraint.body.Spent, 0);
          assert.equal(zeroConstraint.body.LimitHistoryId, null);
          const zeroSpentHistory = await db.query(
            `SELECT "Spent" FROM public."TicketHoursSpentHistories" WHERE "Id"=$1`,
            [zeroConstraint.body.Id],
          );
          assert.equal(zeroSpentHistory.rows[0]!.Spent, 0);
          const constraintCatalog = await api(
            '/ticket-hours-spent-history/to-list-constraint-types',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(constraintCatalog.status, 200);
          assert.ok(
            constraintCatalog.body.some(
              (item: any) => item.id === ticketConstraintTypeId && item.nowCount === 0,
            ),
          );
          const contractSpentSummary = await api(
            `/ticket-hours-spent-history/to-list-display-constraint-types-contract-id/${operationContractId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            contractSpentSummary.status,
            200,
            JSON.stringify(contractSpentSummary.body),
          );
          assert.deepEqual(contractSpentSummary.body, [
            {
              month: new Date().getUTCMonth() + 1,
              contractId: null,
              constraintTypes: [
                {
                  id: '00000000-0000-0000-0000-000000000000',
                  name: 'Часы',
                  nowCount: 3,
                  maxCount: 10,
                },
              ],
            },
          ]);
          const otherYearSameMonthSettingId = randomUUID();
          const currentMonthSettingsBeforeRollover = await db.query<{ count: number }>(
            `SELECT count(*)::int AS count FROM public."ContractSettings" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 AND extract(year FROM "CreationTime")=extract(year FROM now()) AND extract(month FROM "CreationTime")=extract(month FROM now())`,
            [operationContractId, ticketConstraintTypeId],
          );
          await db.query(
            `INSERT INTO public."ContractSettings" ("Id","ContractId","ConstraintTypeId","Max","CreationTime") VALUES ($1,$2,$3,11,date_trunc('month',now()) + interval '1 year')`,
            [otherYearSameMonthSettingId, operationContractId, ticketConstraintTypeId],
          );
          const latestContractSettingBeforeReply = await db.query<{ Id: string }>(
            `SELECT "Id" FROM public."ContractSettings" ORDER BY "CreationTime" DESC LIMIT 1`,
          );
          assert.equal(
            latestContractSettingBeforeReply.rows[0]?.Id,
            otherYearSameMonthSettingId,
          );
          const replyNotificationCountBefore = await db.query(
            `SELECT count(*)::integer AS count FROM public."UserNotifications" WHERE "IdentityUserId"=$1`,
            [adminId],
          );
          const rolloverReply = await api(
            `/tickets/${operationTicketId}/reply`,
            'POST',
            {
              description: 'Списание с переносом месячного ограничения',
              constraintTypeId: ticketConstraintTypeId,
              spent: 2,
            },
            adminToken,
          );
          assert.equal(rolloverReply.status, 201, JSON.stringify(rolloverReply.body));
          const replyNotificationCountAfter = await db.query(
            `SELECT count(*)::integer AS count FROM public."UserNotifications" WHERE "IdentityUserId"=$1`,
            [adminId],
          );
          assert.equal(
            replyNotificationCountAfter.rows[0]!.count,
            replyNotificationCountBefore.rows[0]!.count + 1,
          );
          const replyNotification = await db.query(
            `SELECT "Title","Url","IdentityUserId","CreatorId"
             FROM public."UserNotifications" WHERE "IdentityUserId"=$1 AND "CreatorId"=$2 AND "Title"=$3
             ORDER BY "CreationTime" DESC LIMIT 1`,
            [adminId, hostAdminId, `Ответ по заявке ${operationTicketId}`],
          );
          assert.deepEqual(replyNotification.rows[0], {
            Title: `Ответ по заявке ${operationTicketId}`,
            Url: `/client/ticket?id=${operationTicketId}`,
            IdentityUserId: adminId,
            CreatorId: hostAdminId,
          });
          const rolledSetting = await db.query(
            `SELECT "Id","Max",extract(month FROM "CreationTime")::int AS "Month",extract(year FROM "CreationTime")::int AS "Year" FROM public."ContractSettings" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 ORDER BY "CreationTime" DESC,"Id" DESC LIMIT 1`,
            [operationContractId, ticketConstraintTypeId],
          );
          assert.equal(rolledSetting.rows[0]!.Id, otherYearSameMonthSettingId);
          assert.equal(rolledSetting.rows[0]!.Max, 11);
          const databaseMonthYear = await db.query<{ Month: number; Year: number }>(
            `SELECT extract(month FROM now())::int AS "Month",extract(year FROM now())::int AS "Year"`,
          );
          assert.equal(rolledSetting.rows[0]!.Month, databaseMonthYear.rows[0]!.Month);
          assert.equal(
            Number(rolledSetting.rows[0]!.Year),
            databaseMonthYear.rows[0]!.Year + 1,
            'legacy rollover compares month number only; a setting in another year with the same month does not create a current-year setting.',
          );
          const currentMonthSettingsAfterRollover = await db.query<{ count: number }>(
            `SELECT count(*)::int AS count FROM public."ContractSettings" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 AND extract(year FROM "CreationTime")=extract(year FROM now()) AND extract(month FROM "CreationTime")=extract(month FROM now())`,
            [operationContractId, ticketConstraintTypeId],
          );
          assert.equal(
            currentMonthSettingsAfterRollover.rows[0]!.count,
            currentMonthSettingsBeforeRollover.rows[0]!.count,
          );
          const rolledMonthlySum = await db.query(
            `SELECT "Sum","MaxCount" FROM public."ContractConstraintsByMonths" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int`,
            [operationContractId, ticketConstraintTypeId],
          );
          assert.equal(rolledMonthlySum.rows[0]!.Sum, 5);
          assert.equal(rolledMonthlySum.rows[0]!.MaxCount, 11);
          const ticketRanges = await api(
            `/ticket-hours-spent-history/to-list-ticket-range-by-ticket-id/${operationTicketId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(ticketRanges.status, 200, JSON.stringify(ticketRanges.body));
          assert.deepEqual(ticketRanges.body, [
            {
              id: '00000000-0000-0000-0000-000000000000',
              name: 'Часы',
              nowCount: 5,
              maxCount: 11,
            },
          ]);
          const adminSpentConstraintTypeId = randomUUID();
          await db.query(
            `INSERT INTO public."ConstraintTypes" ("Id","Name") VALUES ($1,'Отдельное API-списание')`,
            [adminSpentConstraintTypeId],
          );
          const adminSpentHistory = await api(
            '/ticket-histories/admin',
            'POST',
            {
              description: 'Отдельное списание',
              ticketId: operationTicketId,
              ticketHoursSpentHistoryCount: 2,
              constraintTypeId: adminSpentConstraintTypeId,
              ticketStatusId,
              creatorId: adminId,
            },
            adminToken,
          );
          assert.equal(
            adminSpentHistory.status,
            201,
            JSON.stringify(adminSpentHistory.body),
          );
          assert.equal(adminSpentHistory.body.Description, ' Отдельное списание');
          const adminSpentRecord = await db.query(
            `SELECT "Spent","ConstraintTypeId" FROM public."TicketHoursSpentHistories" WHERE "TicketHistoryId"=$1`,
            [adminSpentHistory.body.Id],
          );
          assert.deepEqual(adminSpentRecord.rows[0], {
            Spent: 2,
            ConstraintTypeId: adminSpentConstraintTypeId,
          });
          const differentMonthConstraintTypeId = randomUUID();
          const differentMonthSettingId = randomUUID();
          await db.query(
            `INSERT INTO public."ConstraintTypes" ("Id","Name") VALUES ($1,'Смена месяца')`,
            [differentMonthConstraintTypeId],
          );
          await db.query(
            `INSERT INTO public."ContractSettings" ("Id","ContractId","ConstraintTypeId","Max","CreationTime") VALUES ($1,$2,$3,17,date_trunc('month',now()) + interval '1 year' + interval '1 month')`,
            [differentMonthSettingId, renewalContractId, differentMonthConstraintTypeId],
          );
          const differentMonthLatestSetting = await db.query<{ Id: string }>(
            `SELECT "Id" FROM public."ContractSettings" ORDER BY "CreationTime" DESC LIMIT 1`,
          );
          assert.equal(differentMonthLatestSetting.rows[0]?.Id, differentMonthSettingId);
          const rolloverSettingsBefore = await db.query<{ count: number }>(
            `SELECT count(*)::int AS count FROM public."ContractSettings" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 AND extract(year FROM "CreationTime")=extract(year FROM now()) AND extract(month FROM "CreationTime")=extract(month FROM now())`,
            [operationContractId, differentMonthConstraintTypeId],
          );
          const nextMonthReply = await api(
            `/tickets/${operationTicketId}/reply`,
            'POST',
            {
              description: 'Проверка создания настройки при другом месяце',
              constraintTypeId: differentMonthConstraintTypeId,
              spent: 0,
            },
            adminToken,
          );
          assert.equal(nextMonthReply.status, 201, JSON.stringify(nextMonthReply.body));
          const rolloverSettingsAfter = await db.query<{
            Id: string;
            Max: number;
            Month: number;
            Year: number;
          }>(
            `SELECT "Id","Max",extract(month FROM "CreationTime")::int AS "Month",extract(year FROM "CreationTime")::int AS "Year" FROM public."ContractSettings" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 AND extract(year FROM "CreationTime")=extract(year FROM now()) AND extract(month FROM "CreationTime")=extract(month FROM now()) ORDER BY "CreationTime" DESC LIMIT 1`,
            [operationContractId, differentMonthConstraintTypeId],
          );
          assert.equal(rolloverSettingsAfter.rows.length, 1);
          assert.equal(
            rolloverSettingsAfter.rows[0]!.Id === differentMonthSettingId,
            false,
          );
          assert.equal(rolloverSettingsAfter.rows[0]!.Max, 17);
          assert.equal(
            rolloverSettingsAfter.rows[0]!.Month,
            databaseMonthYear.rows[0]!.Month,
          );
          assert.equal(
            rolloverSettingsAfter.rows[0]!.Year,
            databaseMonthYear.rows[0]!.Year,
          );
          const rolloverSettingCountAfter = await db.query<{ count: number }>(
            `SELECT count(*)::int AS count FROM public."ContractSettings" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 AND extract(year FROM "CreationTime")=extract(year FROM now()) AND extract(month FROM "CreationTime")=extract(month FROM now())`,
            [operationContractId, differentMonthConstraintTypeId],
          );
          assert.equal(
            rolloverSettingCountAfter.rows[0]!.count,
            rolloverSettingsBefore.rows[0]!.count + 1,
          );
          const differentMonthAggregate = await db.query<{
            MaxCount: number;
            Sum: number;
          }>(
            `SELECT "MaxCount","Sum" FROM public."ContractConstraintsByMonths" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int`,
            [operationContractId, differentMonthConstraintTypeId],
          );
          assert.equal(differentMonthAggregate.rows[0]!.MaxCount, 17);
          assert.equal(differentMonthAggregate.rows[0]!.Sum, 0);
          const standaloneHistoryId = randomUUID();
          await db.query(
            `INSERT INTO public."TicketHistory" ("Id","TicketId","TicketStatusId","CreationTime","Description") VALUES ($1,$2,$3,now(),'Standalone spent row')`,
            [standaloneHistoryId, operationTicketId, ticketStatusId],
          );
          const spentWrite = await api(
            '/ticket-hours-spent-history/set-spent-time',
            'POST',
            {
              spent: 1,
              constraintTypeId: ticketConstraintTypeId,
              ticketHistoryId: standaloneHistoryId,
            },
            adminToken,
          );
          assert.equal(spentWrite.status, 200, JSON.stringify(spentWrite.body));
          assert.equal(spentWrite.body.spent, 1);
          assert.equal(spentWrite.body.constraintTypeName, 'Часы');
          await db.query(
            `UPDATE public."TicketHoursSpentHistories" SET "Spent"=3 WHERE "TicketHistoryId"=$1`,
            [standaloneHistoryId],
          );
          const spentUpdateAggregate = await db.query<{ Sum: number }>(
            `SELECT "Sum" FROM public."ContractConstraintsByMonths" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int`,
            [operationContractId, ticketConstraintTypeId],
          );
          assert.equal(
            spentUpdateAggregate.rows[0]!.Sum,
            8,
            'Updating a spent row recalculates the month aggregate through the legacy trigger.',
          );
          const spentDisplayBeforeHistoryDelete = await api(
            `/ticket-hours-spent-history/to-list-display-constraint-types-contract-id/${operationContractId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(spentDisplayBeforeHistoryDelete.status, 200);
          const hoursDisplayEntriesBeforeHistoryDelete =
            spentDisplayBeforeHistoryDelete.body
              .flatMap((month: any) => month.constraintTypes)
              .filter((constraint: any) => constraint.name === 'Часы');
          assert.deepEqual(
            hoursDisplayEntriesBeforeHistoryDelete.map(
              (constraint: any) => constraint.nowCount,
            ),
            [3, 6],
            'The legacy display projection removes the final item when aggregating a matching type; an interleaved constraint leaves duplicate entries.',
          );
          const spentWriteDenied = await api(
            '/ticket-hours-spent-history/set-spent-time',
            'POST',
            {
              spent: 1,
              constraintTypeId: ticketConstraintTypeId,
              ticketHistoryId: standaloneHistoryId,
            },
            tenantTicketToken,
          );
          assert.equal(spentWriteDenied.status, 403);
          const monthlyAggregateBeforeHistoryDelete = await db.query<{ Sum: number }>(
            `SELECT "Sum" FROM public."ContractConstraintsByMonths" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int`,
            [operationContractId, ticketConstraintTypeId],
          );
          assert.equal(monthlyAggregateBeforeHistoryDelete.rows[0]!.Sum, 8);
          const deleteSpentHistory = await api(
            `/tickets/${operationTicketId}/history/${standaloneHistoryId}`,
            'DELETE',
            undefined,
            adminToken,
          );
          assert.equal(
            deleteSpentHistory.status,
            200,
            JSON.stringify(deleteSpentHistory.body),
          );
          const spentHistoryDeletion = await db.query<{ IsDeleted: boolean }>(
            `SELECT "IsDeleted" FROM public."TicketHistory" WHERE "Id"=$1`,
            [standaloneHistoryId],
          );
          assert.equal(spentHistoryDeletion.rows[0]!.IsDeleted, true);
          const monthlyAggregateAfterHistoryDelete = await db.query<{ Sum: number }>(
            `SELECT "Sum" FROM public."ContractConstraintsByMonths" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 AND "Year"=extract(year FROM now())::int AND "Month"=extract(month FROM now())::int`,
            [operationContractId, ticketConstraintTypeId],
          );
          assert.equal(
            monthlyAggregateAfterHistoryDelete.rows[0]!.Sum,
            5,
            'Runtime migration 005 refreshes the aggregate after history soft-delete; legacy baseline behavior is covered separately.',
          );
          const spentDisplayAfterHistoryDelete = await api(
            `/ticket-hours-spent-history/to-list-display-constraint-types-contract-id/${operationContractId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(spentDisplayAfterHistoryDelete.status, 200);
          const visibleSpentTotal = spentDisplayAfterHistoryDelete.body
            .flatMap((month: any) => month.constraintTypes)
            .find((constraint: any) => constraint.name === 'Часы')?.nowCount;
          assert.equal(visibleSpentTotal, 5);
          const specialistCreated = await api(
            '/employees',
            'POST',
            {
              login: 'assignment-specialist-' + randomUUID().slice(0, 8),
              password: 'Assignment-Specialist-Password!',
              email:
                'assignment-specialist-' + randomUUID().slice(0, 8) + '@test.example',
              firstName: 'Иван',
              lastName: 'Сотрудник теста',
              middleName: '',
              jobPost: 'Специалист',
              workPhone: '+79990000000',
              roleNames: [],
            },
            adminToken,
          );
          assert.equal(
            specialistCreated.status,
            201,
            JSON.stringify(specialistCreated.body),
          );
          const specialistProfileId = specialistCreated.body.id as string;
          const assignmentOptions = await api(
            '/ticket-specialists',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(assignmentOptions.status, 200);
          assert.ok(
            assignmentOptions.body.some(
              (specialist: any) => specialist.Id === specialistProfileId,
            ),
            'assignment options return the EmployeeProfile ID consumed by the assignment route',
          );
          const assignmentOptionsDenied = await api(
            '/ticket-specialists',
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(assignmentOptionsDenied.status, 403);
          const assignDenied = await api(
            `/tickets/${operationTicketId}/assign`,
            'POST',
            { specialistId: specialistProfileId },
            tenantTicketToken,
          );
          assert.equal(assignDenied.status, 403);
          const assigned = await api(
            `/tickets/${operationTicketId}/assign`,
            'POST',
            { specialistId: specialistProfileId },
            adminToken,
          );
          assert.equal(assigned.status, 201, JSON.stringify(assigned.body));
          assert.equal(assigned.body.Id, specialistProfileId);
          await db.query(
            `UPDATE public."Tickets" SET "TicketStatusId"=$2 WHERE "Id"=$1`,
            [operationTicketId, operationStatusId],
          );
          const olderAssignedTicket = await db.query(
            `INSERT INTO public."Tickets" ("Subject","Description","AttachmentsCount","TicketTypeId","TicketStatusId","TenantId","CreatorId","CreationTime","ContractId","ResponsibleId") VALUES ('Старая заявка специалиста','Описание',0,$1,$2,$3,$4,now()-interval '45 days',$5,$6) RETURNING "Id"`,
            [
              ticketTypeId,
              operationStatusId,
              tenantId,
              adminId,
              operationContractId,
              specialistProfileId,
            ],
          );
          const operationCreatedAt = await db.query<{ CreationTime: Date }>(
            `SELECT "CreationTime" FROM public."Tickets" WHERE "Id"=$1`,
            [operationTicketId],
          );
          const createdAt = new Date(operationCreatedAt.rows[0]!.CreationTime).getTime();
          const workloadStart = new Date(createdAt - 60_000).toISOString();
          const workloadEnd = new Date(createdAt + 60_000).toISOString();
          const workload = await api(
            `/specialists/workload?start=${encodeURIComponent(workloadStart)}&end=${encodeURIComponent(workloadEnd)}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(workload.status, 200, JSON.stringify(workload.body));
          const specialistLoad = workload.body.find(
            (row: Record<string, unknown>) => row.Id === specialistProfileId,
          );
          assert.equal(specialistLoad.CountTicketTake, 2);
          assert.equal(specialistLoad.FirstName, 'Иван');
          assert.equal(specialistLoad.LastName, 'Сотрудник теста');
          const tenantWorkloadDenied = await api(
            `/specialists/workload?start=${encodeURIComponent(workloadStart)}&end=${encodeURIComponent(workloadEnd)}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(tenantWorkloadDenied.status, 403);
          await db.query('DELETE FROM public."Tickets" WHERE "Id"=$1', [
            olderAssignedTicket.rows[0]!.Id,
          ]);
          await db.query(
            `UPDATE public."Tickets" SET "TicketStatusId"=$2 WHERE "Id"=$1`,
            [operationTicketId, ticketStatusId],
          );
          const notPickedUp = await api(
            `/tickets/${operationTicketId}/not-pick-up`,
            'POST',
            {},
            adminToken,
          );
          assert.equal(notPickedUp.status, 201, JSON.stringify(notPickedUp.body));
          assert.equal(notPickedUp.body.Type, 3);
          assert.match(notPickedUp.body.Description, /\+79990000000/);
          const notPickedUpRowsBefore = await db.query<{ count: number }>(
            `SELECT count(*)::int AS count FROM public."TicketHistory" WHERE "TicketId"=$1 AND "Type"=3 AND NOT "IsDeleted"`,
            [operationTicketId],
          );
          const temporaryNotPickUpTicketGetKey = `admin-no-pickup-get-${randomUUID()}`;
          await db.query(
            `UPDATE public."AbpPermissionGrants" SET "ProviderKey"=$1 WHERE "TenantId" IS NULL AND "ProviderName"='R' AND "ProviderKey"='admin' AND "Name"='Ticket.Get'`,
            [temporaryNotPickUpTicketGetKey],
          );
          await db.query(
            `UPDATE public."EmployeeProfiles" SET "Phone"=NULL WHERE "Id"=$1`,
            [specialistProfileId],
          );
          try {
            const notPickedUpWithoutTicketGet = await api(
              `/tickets/${operationTicketId}/not-pick-up`,
              'POST',
              {},
              adminToken,
            );
            assert.equal(
              notPickedUpWithoutTicketGet.status,
              201,
              JSON.stringify(notPickedUpWithoutTicketGet.body),
            );
            assert.equal(notPickedUpWithoutTicketGet.body.Type, 3);
            assert.match(notPickedUpWithoutTicketGet.body.Description, /с номера\s+в/);
            const notPickedUpRowsAfter = await db.query<{ count: number }>(
              `SELECT count(*)::int AS count FROM public."TicketHistory" WHERE "TicketId"=$1 AND "Type"=3 AND NOT "IsDeleted"`,
              [operationTicketId],
            );
            assert.equal(
              notPickedUpRowsAfter.rows[0]!.count,
              notPickedUpRowsBefore.rows[0]!.count + 1,
              'Ticket.UpdateStatus with the unchanged status adds no extra history row.',
            );
            await db.query(`DELETE FROM public."TicketHistory" WHERE "Id"=$1`, [
              notPickedUpWithoutTicketGet.body.Id,
            ]);
          } finally {
            await db.query(
              `UPDATE public."EmployeeProfiles" SET "Phone"='+79990000000' WHERE "Id"=$1`,
              [specialistProfileId],
            );
            await db.query(
              `UPDATE public."AbpPermissionGrants" SET "ProviderKey"='admin' WHERE "TenantId" IS NULL AND "ProviderName"='R' AND "ProviderKey"=$1 AND "Name"='Ticket.Get'`,
              [temporaryNotPickUpTicketGetKey],
            );
          }
          const unassigned = await api(
            `/tickets/${operationTicketId}/assign`,
            'POST',
            { specialistId: null },
            adminToken,
          );
          assert.equal(unassigned.status, 201);
          const reassigned = await api(
            `/tickets/${operationTicketId}/assign`,
            'POST',
            { specialistId: specialistProfileId },
            adminToken,
          );
          assert.equal(reassigned.status, 201);
          const removedAssignment = await api(
            `/tickets/${operationTicketId}/assign`,
            'DELETE',
            { specialistId: specialistProfileId },
            adminToken,
          );
          assert.equal(removedAssignment.status, 200);
          const operationHistory = await db.query(
            `SELECT "Type","Description" FROM public."TicketHistory" WHERE "TicketId"=$1 AND "Type" IN (2,3) ORDER BY "CreationTime","Id"`,
            [operationTicketId],
          );
          assert.deepEqual(
            operationHistory.rows.map((row) => row.Type),
            [2, 3, 2, 2, 2],
          );
          assert.match(operationHistory.rows[0]!.Description, /назначена на сотрудника/);
          assert.match(operationHistory.rows[2]!.Description, /снята со специалиста/);
          assert.match(operationHistory.rows[3]!.Description, /назначена на сотрудника/);
          assert.equal(
            operationHistory.rows[4]!.Description,
            'Снят специалист по заявки',
          );
          const tenantDelete = await api(
            `/tickets/${operationTicketId}`,
            'DELETE',
            undefined,
            tenantTicketToken,
          );
          assert.equal(tenantDelete.status, 403);
          const deletedTicket = await api(
            `/tickets/${operationTicketId}`,
            'DELETE',
            undefined,
            adminToken,
          );
          assert.equal(deletedTicket.status, 200, JSON.stringify(deletedTicket.body));
          assert.equal(deletedTicket.body.IsDeleted, true);
          assert.equal(deletedTicket.body.DeleterId, hostAdminId);
          assert.ok(deletedTicket.body.DeletionTime);
          const hiddenTicket = await api(
            `/tickets/${operationTicketId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(hiddenTicket.status, 404);
          const retainedHistory = await db.query(
            `SELECT count(*)::int AS count FROM public."TicketHistory" WHERE "TicketId"=$1`,
            [operationTicketId],
          );
          assert.ok(retainedHistory.rows[0]!.count >= 1);
          await db.query(
            `DELETE FROM public."TicketHoursSpentHistories" WHERE "TicketHistoryId" IN (SELECT "Id" FROM public."TicketHistory" WHERE "TicketId"=$1)`,
            [operationTicketId],
          );
          await db.query('DELETE FROM public."TicketHistory" WHERE "TicketId"=$1', [
            operationTicketId,
          ]);
          await db.query('DELETE FROM public."Tickets" WHERE "Id"=$1', [
            operationTicketId,
          ]);
          await db.query('DELETE FROM public."TicketStatuses" WHERE "Id"=$1', [
            nextStatusId,
          ]);
          await db.query('DELETE FROM public."EmployeeProfiles" WHERE "Id"=$1', [
            specialistProfileId,
          ]);
          await db.query(
            'DELETE FROM public."ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=$1',
            [operationContractId],
          );
          await db.query(
            'DELETE FROM public."ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1',
            [operationContractId],
          );
          await db.query(
            'DELETE FROM public."ContractConstraintsByMonths" WHERE "ContractId"=$1',
            [operationContractId],
          );
          await db.query('DELETE FROM public."ConstraintTypes" WHERE "Id"=$1', [
            ticketConstraintTypeId,
          ]);
          await db.query('DELETE FROM public."Contracts" WHERE "Id"=$1', [
            operationContractId,
          ]);
          await db.query(
            `DELETE FROM public."TicketHoursSpentHistories" WHERE "TicketHistoryId" IN (SELECT "Id" FROM public."TicketHistory" WHERE "TicketId"=$1)`,
            [selectedDraft.body.Id],
          );
          await db.query('DELETE FROM public."TicketHistory" WHERE "TicketId"=$1', [
            selectedDraft.body.Id,
          ]);
          await db.query('DELETE FROM public."Tickets" WHERE "Id"=$1', [
            selectedDraft.body.Id,
          ]);
          await db.query(
            'DELETE FROM public."ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=$1',
            [activePortalContractId],
          );
          await db.query(
            'DELETE FROM public."ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1',
            [activePortalContractId],
          );
          await db.query(
            'DELETE FROM public."ContractConstraintsByMonths" WHERE "ContractId"=$1',
            [activePortalContractId],
          );
          await db.query('DELETE FROM public."Contracts" WHERE "Id"=$1', [
            activePortalContractId,
          ]);
          await db.query(
            'DELETE FROM public."ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=$1',
            [futurePortalContractId],
          );
          await db.query(
            'DELETE FROM public."ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1',
            [futurePortalContractId],
          );
          await db.query('DELETE FROM public."Contracts" WHERE "Id"=$1', [
            futurePortalContractId,
          ]);
          await db.query(
            'DELETE FROM public."TicketSections" WHERE "Id"=ANY($1::uuid[])',
            [[sectionOldId, sectionNewId]],
          );
          await db.query('DELETE FROM public."TicketTypes" WHERE "Id"=$1', [
            replacementTypeId,
          ]);
          await db.query('DELETE FROM backend.work_calendar_cache WHERE key=$1', [
            `WorkCalendar_${calendarYear}`,
          ]);
          const customerTickets = await api(
            `/customers/${tenantId}/tickets?searchStr=${encodeURIComponent('Тема заявки')}&skipCount=0&maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(customerTickets.status, 200, JSON.stringify(customerTickets.body));
          assert.equal(customerTickets.body.totalCount, 1);
          assert.equal(customerTickets.body.items[0].id, String(ticketId));
          assert.equal(customerTickets.body.items[0].subject, 'Тема заявки');
          assert.equal(customerTickets.body.items[0].statusName, 'Тестовый статус');
          const nestTickets = await api(
            `/tickets?tenantId=${tenantId}&search=${encodeURIComponent('Тема заявки')}&skip=0&take=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(nestTickets.status, 200, JSON.stringify(nestTickets.body));
          assert.equal(nestTickets.body.totalCount, 1);
          assert.equal(nestTickets.body.items[0].Id, String(ticketId));
          assert.equal(nestTickets.body.items[0].Subject, 'Тема заявки');
          assert.equal(nestTickets.body.items[0].StatusDisplayName, 'Тестовый статус');
          const answered = (await db.query<{ Id: string }>(
            'SELECT "Id" FROM public."TicketStatuses" WHERE "Name"=$1 LIMIT 1', ['Answered'],
          )).rows[0]!.Id;
          const closureIds = [randomUUID(), randomUUID()];
          const firstClosure = '2026-09-10T09:00:00.000Z';
          const latestClosure = '2026-09-14T09:00:00.000Z';
          try {
            for (const [index, time] of [firstClosure, latestClosure].entries()) {
              await db.query(
                'INSERT INTO public."TicketHistory" ("Id","TicketId","CreationTime","TicketStatusId","Type") VALUES ($1,$2,$3,$4,6)',
                [closureIds[index], ticketId, time, answered],
              );
            }
            for (const [statusId, expected] of [[answered, latestClosure], [ticketStatusId, null]] as const) {
              await db.query('UPDATE public."Tickets" SET "TicketStatusId"=$2 WHERE "Id"=$1', [ticketId, statusId]);
              const byCustomer = await api(`/customers/${tenantId}/tickets?searchTicketId=${ticketId}`, 'GET', undefined, adminToken);
              const byUser = await api(`/tickets?tenantId=${tenantId}&identityUserId=${adminId}&searchTicketId=${ticketId}`, 'GET', undefined, adminToken);
              assert.equal(byCustomer.status, 200, JSON.stringify(byCustomer.body));
              assert.equal(byUser.status, 200, JSON.stringify(byUser.body));
              assert.equal(byCustomer.body.items[0]?.closedAt, expected);
              assert.equal(byUser.body.items[0]?.ClosedAt, expected);
            }
          } finally {
            await db.query('UPDATE public."Tickets" SET "TicketStatusId"=$2 WHERE "Id"=$1', [ticketId, ticketStatusId]);
            await db.query('DELETE FROM public."TicketHistory" WHERE "Id"=ANY($1::uuid[])', [closureIds]);
          }
          const nestStatuses = await api(
            '/catalogs/ticket-statuses',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(nestStatuses.status, 200, JSON.stringify(nestStatuses.body));
          assert.equal(
            nestStatuses.body.items.some(
              (status: { Id: string }) => status.Id === ticketStatusId,
            ),
            true,
          );
          await verifyAnswerTemplateParity(api, adminToken, tenantTicketToken);
          const legacyStatusesUnauthenticated = await api(
            '/ticket-status/statuses',
            'GET',
          );
          assert.equal(legacyStatusesUnauthenticated.status, 401);
          const legacyStatuses = await api(
            '/ticket-status/statuses',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(legacyStatuses.status, 200, JSON.stringify(legacyStatuses.body));
          assert.equal(Array.isArray(legacyStatuses.body), true);
          assert.equal(
            legacyStatuses.body.some(
              (status: { Id: string }) => status.Id === ticketStatusId,
            ),
            true,
          );
          const legacyStatus = await api(
            `/ticket-status/${ticketStatusId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(legacyStatus.status, 200, JSON.stringify(legacyStatus.body));
          assert.equal(legacyStatus.body.Id, ticketStatusId);
          const legacyStatusList = await api(
            '/ticket-status',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            legacyStatusList.status,
            200,
            JSON.stringify(legacyStatusList.body),
          );
          assert.equal(
            legacyStatusList.body.totalCount,
            legacyStatusList.body.items.length,
          );
          const legacyStatusCounts = await api(
            `/ticket-status/ticket-status-by-creator-id-and-tenant/${adminId}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(
            legacyStatusCounts.status,
            200,
            JSON.stringify(legacyStatusCounts.body),
          );
          const targetLegacyStatus = legacyStatusCounts.body.find(
            (status: { Id: string }) => status.Id === ticketStatusId,
          );
          assert.ok(targetLegacyStatus);
          const targetStatusPublic = await db.query<{ IsPublic: boolean }>(
            'SELECT "IsPublic" FROM public."TicketStatuses" WHERE "Id"=$1',
            [ticketStatusId],
          );
          const expectedStatusCount = await db.query<{ Count: string }>(
            `SELECT count(*)::text AS "Count" FROM public."Tickets" WHERE "TenantId"=$1 AND "TicketStatusId"=$2 AND NOT "IsDeleted" ${targetStatusPublic.rows[0]!.IsPublic ? '' : 'AND "CreatorId"=$3'}`,
            targetStatusPublic.rows[0]!.IsPublic
              ? [tenantId, ticketStatusId]
              : [tenantId, ticketStatusId, adminId],
          );
          assert.equal(
            Number(targetLegacyStatus.Count),
            Number(expectedStatusCount.rows[0]!.Count),
          );
          const clientMyStatus = await api(
            `/ticket-status/my-ticket-status-by-responsible-id/${randomUUID()}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(clientMyStatus.status, 200, JSON.stringify(clientMyStatus.body));
          const tenantTicketCount = await db.query<{ Count: string }>(
            'SELECT count(*)::text AS "Count" FROM public."Tickets" WHERE "TenantId"=$1 AND NOT "IsDeleted"',
            [tenantId],
          );
          assert.equal(
            clientMyStatus.body.Count,
            Number(tenantTicketCount.rows[0]!.Count),
          );
          assert.equal(clientMyStatus.body.Id, '00000000-0000-0000-0000-000000000000');
          const clientFavoriteStatus = await api(
            '/ticket-status/ticket-favorite-info',
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(
            clientFavoriteStatus.status,
            200,
            JSON.stringify(clientFavoriteStatus.body),
          );
          const clientFavoriteCount = await db.query<{ Count: string }>(
            `SELECT count(*)::text AS "Count" FROM public."TicketClientFavorites" WHERE "ClientId"=(SELECT "Id" FROM public."CustomerUserProfiles" WHERE "IdentityUserId"=$1 AND "TenantId"=$2 LIMIT 1)`,
            [adminId, tenantId],
          );
          assert.equal(
            clientFavoriteStatus.body.Count,
            Number(clientFavoriteCount.rows[0]!.Count),
          );
          assert.equal(
            clientFavoriteStatus.body.Id,
            '00000000-0000-0000-0000-000000000000',
          );
          const staffFavoriteStatus = await api(
            '/ticket-status/ticket-favorite-info',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            staffFavoriteStatus.status,
            200,
            JSON.stringify(staffFavoriteStatus.body),
          );
          const staffFavoriteCount = await db.query<{ Count: string }>(
            'SELECT count(*)::text AS "Count" FROM public."TicketSpecialistFavorites" WHERE "SpecialistId"=$1',
            [adminId],
          );
          assert.equal(
            staffFavoriteStatus.body.Count,
            Number(staffFavoriteCount.rows[0]!.Count),
          );
          const hostMyStatus = await api(
            `/ticket-status/my-ticket-status-by-responsible-id/${specialistProfileId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(hostMyStatus.status, 200, JSON.stringify(hostMyStatus.body));
          const answeredStatus = await db.query<{ Id: string }>(
            `SELECT "Id" FROM public."TicketStatuses" WHERE lower("Name")='answered' LIMIT 1`,
          );
          const expectedMyTicketCount = await db.query<{ Count: string }>(
            `SELECT count(*)::text AS "Count" FROM public."Tickets" WHERE "TenantId" IS NULL AND "ResponsibleId"=$1 AND NOT "IsDeleted" ${answeredStatus.rows[0] ? 'AND "TicketStatusId"<>$2' : ''}`,
            answeredStatus.rows[0]
              ? [specialistProfileId, answeredStatus.rows[0].Id]
              : [specialistProfileId],
          );
          assert.equal(
            hostMyStatus.body.Count,
            Number(expectedMyTicketCount.rows[0]!.Count),
          );
          assert.equal(hostMyStatus.body.Id, '00000000-0000-0000-0000-000000000000');
          const hostTicketCount = await api(
            `/ticket-status/count-ticket-by-ticket-status/${ticketStatusId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(hostTicketCount.status, 200, JSON.stringify(hostTicketCount.body));
          const expectedHostTicketCount = await db.query<{ Count: string }>(
            'SELECT count(*)::text AS "Count" FROM public."Tickets" WHERE "TenantId" IS NULL AND "TicketStatusId"=$1 AND NOT "IsDeleted"',
            [ticketStatusId],
          );
          assert.equal(
            Number(hostTicketCount.body),
            Number(expectedHostTicketCount.rows[0]!.Count),
          );
          const hostTicketCountAllStatuses = await api(
            '/ticket-status/count-ticket-by-ticket-status/null',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(hostTicketCountAllStatuses.status, 200);
          const expectedHostTicketCountAllStatuses = await db.query<{ Count: string }>(
            'SELECT count(*)::text AS "Count" FROM public."Tickets" WHERE "TenantId" IS NULL AND NOT "IsDeleted"',
          );
          assert.equal(
            Number(hostTicketCountAllStatuses.body),
            Number(expectedHostTicketCountAllStatuses.rows[0]!.Count),
          );
          const byCreator = await api(
            `/customers/${tenantId}/tickets?identityUserId=${adminId}&maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(byCreator.body.totalCount, 1);
          const byCreatorName = await api(
            `/customers/${tenantId}/tickets?searchCreatorFullName=${encodeURIComponent('Иванов Иван')}&maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(byCreatorName.status, 200, JSON.stringify(byCreatorName.body));
          assert.equal(byCreatorName.body.totalCount, 1);
          for (const filter of [
            `searchTicketTypeId=${ticketTypeId}`,
            `searchTicketStatusId=${ticketStatusId}`,
            `searchCustomerLongName=${encodeURIComponent(input.longName)}`,
            `searchTicketId=${ticketId}`,
          ]) {
            const filtered = await api(
              `/customers/${tenantId}/tickets?${filter}&maxResultCount=10`,
              'GET',
              undefined,
              adminToken,
            );
            assert.equal(filtered.status, 200, JSON.stringify(filtered.body));
            assert.equal(filtered.body.totalCount, 1, filter);
          }
          const byUnmatchedManager = await api(
            `/customers/${tenantId}/tickets?managerId=${randomUUID()}&maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(byUnmatchedManager.status, 200);
          assert.equal(byUnmatchedManager.body.totalCount, 0);
          const olderEventId = randomUUID();
          const newerEventId = randomUUID();
          await db.query(
            `INSERT INTO public."TicketHistory" ("Id", "Description", "TicketId", "CreationTime", "CreatorId", "TicketStatusId", "Type")
             VALUES ($1, 'Ответственный снят', $3, now() - interval '1 minute', $4, $5, 2),
                    ($2, 'Изменён лимит', $3, now(), $4, $5, 4)`,
            [olderEventId, newerEventId, ticketId, adminId, ticketStatusId],
          );
          const previousCustomerExtra = (
            await db.query(
              'SELECT "ExtraProperties" FROM public."TenantProfiles" WHERE "Id"=$1',
              [tenantId],
            )
          ).rows[0]!.ExtraProperties;
          const customerExtra = JSON.parse(previousCustomerExtra || '{}');
          customerExtra.NextCustomerUi = {
            ...(customerExtra.NextCustomerUi ?? {}),
            bitrixUrl: 'https://crm.example.test/customer/42',
          };
          await db.query(
            'UPDATE public."TenantProfiles" SET "ExtraProperties"=$2 WHERE "Id"=$1',
            [tenantId, JSON.stringify(customerExtra)],
          );
          const nestDetails = await api(
            `/tickets/${ticketId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(nestDetails.status, 200, JSON.stringify(nestDetails.body));
          assert.equal(nestDetails.body.Id, String(ticketId));
          assert.equal(nestDetails.body.Description, 'Описание');
          assert.equal(nestDetails.body.status.Name, 'Тестовый статус');
          assert.equal(nestDetails.body.customer.LongName, input.longName);
          assert.equal(
            nestDetails.body.customer.bitrixUrl,
            'https://crm.example.test/customer/42',
          );
          assert.equal('ExtraProperties' in nestDetails.body.customer, false);
          assert.equal(nestDetails.body.history.length, 2);
          assert.deepEqual(
            nestDetails.body.history.map((item: { Id: string }) => item.Id),
            [olderEventId, newerEventId],
          );
          const clientDetails = await api(
            `/tickets/${ticketId}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(clientDetails.status, 200, JSON.stringify(clientDetails.body));
          assert.equal(clientDetails.body.customer.bitrixUrl, null);
          assert.equal('ExtraProperties' in clientDetails.body.customer, false);
          assert.equal(clientDetails.body.history.length, 2);
          await db.query(
            'UPDATE public."TenantProfiles" SET "ExtraProperties"=$2 WHERE "Id"=$1',
            [tenantId, previousCustomerExtra],
          );
          const foreignTicket = await db.query(
            `INSERT INTO public."Tickets" ("Subject", "Description", "AttachmentsCount", "TicketTypeId", "TicketStatusId", "TenantId", "CreatorId", "CreationTime")
             VALUES ('Чужая заявка', 'Чужое описание', 0, $1, $2, $3, $4, now()) RETURNING "Id"`,
            [ticketTypeId, ticketStatusId, tenants[1], adminId],
          );
          const hiddenForeignDetails = await api(
            `/tickets/${foreignTicket.rows[0]!.Id}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(hiddenForeignDetails.status, 404);
          const clientTicketParentGrant = await db.query(
            `SELECT 1 FROM public."AbpPermissionGrants" WHERE "TenantId"=$1 AND "Name"='Ticket' AND "ProviderName"='U' AND "ProviderKey"=$2`,
            [tenantId, adminId],
          );
          if (!clientTicketParentGrant.rowCount) {
            await db.query(
              `INSERT INTO public."AbpPermissionGrants" ("Id","TenantId","Name","ProviderName","ProviderKey") VALUES ($1,$2,'Ticket','U',$3)`,
              [randomUUID(), tenantId, adminId],
            );
          }
          const legacyCrossTenantTag = await api(
            `/tickets/${foreignTicket.rows[0]!.Id}/tags`,
            'POST',
            {
              TagName: 'Клиентский tag create на чужой заявке',
              TicketId: Number(foreignTicket.rows[0]!.Id),
            },
            tenantTicketToken,
          );
          assert.equal(
            legacyCrossTenantTag.status,
            201,
            JSON.stringify(legacyCrossTenantTag.body),
          );
          const crossTenantTagLink = await db.query(
            'SELECT 1 FROM public."TicketTags" WHERE "TicketId"=$1 AND "TagId"=$2',
            [foreignTicket.rows[0]!.Id, legacyCrossTenantTag.body.id],
          );
          assert.equal(
            crossTenantTagLink.rowCount,
            1,
            'Legacy TagsAppService checks Ticket.Create but does not apply ticket tenant visibility to TicketTag links.',
          );
          await db.query(
            'DELETE FROM public."TicketTags" WHERE "TicketId"=$1 AND "TagId"=$2',
            [foreignTicket.rows[0]!.Id, legacyCrossTenantTag.body.id],
          );
          await db.query('DELETE FROM public."Tags" WHERE "Id"=$1', [
            legacyCrossTenantTag.body.id,
          ]);
          if (!clientTicketParentGrant.rowCount) {
            await db.query(
              `DELETE FROM public."AbpPermissionGrants" WHERE "TenantId"=$1 AND "Name"='Ticket' AND "ProviderName"='U' AND "ProviderKey"=$2`,
              [tenantId, adminId],
            );
          }
          const constraintPermissionGrantIds: string[] = [];
          for (const permission of ['Ticket', 'Ticket.Edit']) {
            const existingGrant = await db.query(
              `SELECT 1 FROM public."AbpPermissionGrants" WHERE "TenantId"=$1 AND "Name"=$2 AND "ProviderName"='U' AND "ProviderKey"=$3`,
              [tenantId, permission, adminId],
            );
            if (!existingGrant.rowCount) {
              const grantId = randomUUID();
              await db.query(
                `INSERT INTO public."AbpPermissionGrants" ("Id","TenantId","Name","ProviderName","ProviderKey") VALUES ($1,$2,$3,'U',$4)`,
                [grantId, tenantId, permission, adminId],
              );
              constraintPermissionGrantIds.push(grantId);
            }
          }
          try {
            const legacyCrossTenantConstraint = await api(
              `/tickets/${foreignTicket.rows[0]!.Id}/constraint`,
              'POST',
              { constraintTypeId: ticketConstraintTypeId, value: 2 },
              tenantTicketToken,
            );
            assert.equal(
              legacyCrossTenantConstraint.status,
              409,
              'The legacy method disables IMultiTenant, so a foreign ticket without a contract reaches the contract validation instead of a visibility 404.',
            );
          } finally {
            for (const grantId of constraintPermissionGrantIds) {
              await db.query(`DELETE FROM public."AbpPermissionGrants" WHERE "Id"=$1`, [
                grantId,
              ]);
            }
          }
          const events = await api(
            `/customers/${tenantId}/events?startPeriod=${encodeURIComponent(new Date(Date.now() - 86400000).toISOString())}&endPeriod=${encodeURIComponent(new Date(Date.now() + 86400000).toISOString())}&maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(events.status, 200, JSON.stringify(events.body));
          assert.equal(events.body.totalCount, 2);
          assert.deepEqual(
            events.body.items.map((item: any) => item.action),
            ['Изменён лимит', `Закрывает заявку № ${ticketId}`],
          );
          assert.equal(events.body.items[0].subject, '“Тема заявки”');
          assert.equal(events.body.items[0].url, `/tickets/details/${ticketId}`);
          const eventPage = await api(
            `/customers/${tenantId}/events?startPeriod=${encodeURIComponent(new Date(Date.now() - 86400000).toISOString())}&endPeriod=${encodeURIComponent(new Date(Date.now() + 86400000).toISOString())}&maxResultCount=1`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(eventPage.body.totalCount, 2);
          assert.equal(eventPage.body.items.length, 1);
          assert.equal(eventPage.body.items[0].action, 'Изменён лимит');
          const eventBoundaryIds = [randomUUID(), randomUUID(), randomUUID()];
          const eventBoundaryStart = '2001-02-03T04:05:06.000Z';
          const eventBoundaryMiddle = '2001-02-03T04:05:07.000Z';
          const eventBoundaryEnd = '2001-02-03T04:05:08.000Z';
          await db.query(
            `INSERT INTO public."TicketHistory" ("Id", "Description", "TicketId", "CreationTime", "CreatorId", "TicketStatusId", "Type")
             VALUES ($1, 'At start boundary', $4, $5, $7, $8, 4),
                    ($2, 'Inside interval', $4, $6, $7, $8, 4),
                    ($3, 'At end boundary', $4, $9, $7, $8, 4)`,
            [
              eventBoundaryIds[0],
              eventBoundaryIds[1],
              eventBoundaryIds[2],
              ticketId,
              eventBoundaryStart,
              eventBoundaryMiddle,
              adminId,
              ticketStatusId,
              eventBoundaryEnd,
            ],
          );
          const exactEventBoundaries = await api(
            `/customers/${tenantId}/events?startPeriod=${encodeURIComponent(eventBoundaryStart)}&endPeriod=${encodeURIComponent(eventBoundaryEnd)}&maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            exactEventBoundaries.status,
            200,
            JSON.stringify(exactEventBoundaries.body),
          );
          assert.equal(exactEventBoundaries.body.totalCount, 1);
          assert.deepEqual(
            exactEventBoundaries.body.items.map((item: any) => item.description),
            ['Inside interval'],
          );
          await db.query(
            'DELETE FROM public."TicketHistory" WHERE "Id" = ANY($1::uuid[])',
            [eventBoundaryIds],
          );
          const zeroLimitEventIds = Array.from({ length: 11 }, () => randomUUID());
          await db.query(
            `INSERT INTO public."TicketHistory" ("Id", "Description", "TicketId", "CreationTime", "CreatorId", "TicketStatusId", "Type")
             SELECT event_id, 'Zero limit fallback', $2,
                    '2001-02-04T00:00:00Z'::timestamptz + ordinal * interval '1 second',
                    $3, $4, 4
             FROM unnest($1::uuid[]) WITH ORDINALITY AS events(event_id, ordinal)`,
            [zeroLimitEventIds, ticketId, adminId, ticketStatusId],
          );
          const zeroLimitEvents = await api(
            `/customers/${tenantId}/events?startPeriod=${encodeURIComponent('2001-02-03T00:00:00.000Z')}&endPeriod=${encodeURIComponent('2001-02-05T00:00:00.000Z')}&maxResultCount=0`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(zeroLimitEvents.status, 200, JSON.stringify(zeroLimitEvents.body));
          assert.equal(zeroLimitEvents.body.totalCount, 11);
          assert.equal(zeroLimitEvents.body.items.length, 10);
          await db.query(
            'DELETE FROM public."TicketHistory" WHERE "Id" = ANY($1::uuid[])',
            [zeroLimitEventIds],
          );
          const eventPermissionQuery = `startPeriod=${encodeURIComponent(new Date(Date.now() - 86400000).toISOString())}&endPeriod=${encodeURIComponent(new Date(Date.now() + 86400000).toISOString())}&maxResultCount=10`;
          const tenantEventsWithoutGrant = await api(
            `/customers/${tenantId}/events?${eventPermissionQuery}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(tenantEventsWithoutGrant.status, 403);
          const foreignCustomerUsersWithoutGrant = await rawApi(
            `/reports/customer-users?CustomerId=${tenants[1]}`,
            tenantTicketToken,
          );
          assert.equal(foreignCustomerUsersWithoutGrant.status, 403);
          const tenantEventsGrantId = randomUUID();
          await db.query(
            `INSERT INTO public."AbpPermissionGrants" ("Id", "TenantId", "Name", "ProviderName", "ProviderKey")
             VALUES ($1, $2, 'CustomerManagement.Get', 'U', $3)`,
            [tenantEventsGrantId, tenantId, adminId],
          );
          const foreignCustomerProfileId = randomUUID();
          const foreignCustomerProfile = {
            firstName: 'Экспорт',
            lastName: 'Профиль',
            middleName: 'Проверка',
            jobPost: 'Ответственный клиентский специалист',
          };
          await db.query(
            `INSERT INTO public."CustomerUserProfiles" ("Id", "IdentityUserId", "FirstName", "LastName", "MiddleName", "JobPost", "TenantId", "CreationTime")
             VALUES ($1, $2, $3, $4, $5, $6, $7, now())`,
            [
              foreignCustomerProfileId,
              adminId,
              foreignCustomerProfile.firstName,
              foreignCustomerProfile.lastName,
              foreignCustomerProfile.middleName,
              foreignCustomerProfile.jobPost,
              tenants[1],
            ],
          );
          const foreignCustomerReport = await rawApi(
            `/reports/customer-users?CustomerId=${tenants[1]}`,
            tenantTicketToken,
          );
          assert.equal(
            foreignCustomerReport.status,
            200,
            await foreignCustomerReport.clone().text(),
          );
          const foreignCustomerWorkbook = new ExcelJS.Workbook();
          await foreignCustomerWorkbook.xlsx.load(
            Buffer.from(
              await foreignCustomerReport.arrayBuffer(),
            ) as unknown as Parameters<typeof foreignCustomerWorkbook.xlsx.load>[0],
          );
          const foreignCustomerName = (
            await db.query<{ DisplayName: string | null }>(
              'SELECT "DisplayName" FROM public."TenantProfiles" WHERE "Id"=$1',
              [tenants[1]],
            )
          ).rows[0]!.DisplayName;
          const foreignCustomerRows =
            foreignCustomerWorkbook.worksheets[0]!.getSheetValues()
              .slice(2)
              .map((row: any) => (Array.isArray(row) ? row.slice(1) : []));
          assert.ok(
            foreignCustomerRows.some(
              (row: any[]) =>
                row[0] === 'Профиль Экспорт Проверка' &&
                row[1] === foreignCustomerProfile.jobPost &&
                row[2] === (foreignCustomerName ?? ''),
            ),
            JSON.stringify(foreignCustomerRows),
          );
          await db.query('DELETE FROM public."CustomerUserProfiles" WHERE "Id"=$1', [
            foreignCustomerProfileId,
          ]);
          const ownTenantEvents = await api(
            `/customers/${tenantId}/events?${eventPermissionQuery}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(ownTenantEvents.status, 200, JSON.stringify(ownTenantEvents.body));
          await db.query(
            `INSERT INTO public."TicketHistory" ("Id","Description","TicketId","CreationTime","CreatorId","TicketStatusId","Type") VALUES ($1,'Событие другого клиента',$2,now(),$3,$4,4)`,
            [randomUUID(), foreignTicket.rows[0]!.Id, adminId, ticketStatusId],
          );
          const foreignTenantEvents = await api(
            `/customers/${tenants[1]}/events?${eventPermissionQuery}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(
            foreignTenantEvents.status,
            200,
            JSON.stringify(foreignTenantEvents.body),
          );
          assert.ok(
            foreignTenantEvents.body.items.some(
              (item: any) => item.description === 'Событие другого клиента',
            ),
          );
          const unknownTenantEvents = await api(
            `/customers/${randomUUID()}/events?${eventPermissionQuery}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(unknownTenantEvents.status, 200);
          assert.equal(unknownTenantEvents.body.totalCount, 0);
          assert.deepEqual(unknownTenantEvents.body.items, []);
          await db.query('DELETE FROM public."AbpPermissionGrants" WHERE "Id"=$1', [
            tenantEventsGrantId,
          ]);

          const originalResponsible = await db.query<{ ResponsibleId: string | null }>(
            'SELECT "ResponsibleId" FROM public."Tickets" WHERE "Id"=$1',
            [ticketId],
          );
          await db.query('UPDATE public."Tickets" SET "ResponsibleId"=$1 WHERE "Id"=$2', [
            employeeProfileId,
            ticketId,
          ]);
          const assignedEvent = await api(
            `/customers/${tenantId}/events?${eventPermissionQuery}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.ok(
            assignedEvent.body.items.some(
              (item: any) =>
                item.action === `Назначает ответственного на заявку № ${ticketId}`,
            ),
          );
          await db.query('UPDATE public."Tickets" SET "ResponsibleId"=$1 WHERE "Id"=$2', [
            originalResponsible.rows[0]!.ResponsibleId,
            ticketId,
          ]);
          const hiddenClientEventId = randomUUID();
          await db.query(
            `INSERT INTO public."TicketHistory" ("Id", "Description", "TicketId", "CreationTime", "CreatorId", "TicketStatusId", "Type", "IsInternal")
             VALUES ($1, 'Скрытый текст', $2, now() + interval '1 second', $3, $4, 5, true)`,
            [hiddenClientEventId, ticketId, adminId, ticketStatusId],
          );
          const hiddenClientEvent = await api(
            `/customers/${tenantId}/events?${eventPermissionQuery}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.ok(
            hiddenClientEvent.body.items.some(
              (item: any) =>
                item.action ===
                'Отправляет скрытое для клиента сообщение: Скрытый текст ',
            ),
          );
          await db.query('DELETE FROM public."TicketHistory" WHERE "Id"=$1', [
            hiddenClientEventId,
          ]);
          const internalHistoryId = randomUUID();
          await db.query(
            `INSERT INTO public."TicketHistory" ("Id", "Description", "TicketId", "CreationTime", "CreatorId", "TicketStatusId", "Type", "IsInternal")
             VALUES ($1, 'Внутренняя запись', $2, now(), $3, $4, 5, true)`,
            [internalHistoryId, ticketId, adminId, ticketStatusId],
          );
          const tenantDetailsWithInternal = await api(
            `/tickets/${ticketId}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          const hostDetailsWithInternal = await api(
            `/tickets/${ticketId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(tenantDetailsWithInternal.status, 200);
          assert.equal(tenantDetailsWithInternal.body.history.length, 2);
          assert.equal(hostDetailsWithInternal.status, 200);
          assert.equal(hostDetailsWithInternal.body.history.length, 3);
          const staffPdf = await rawApi(`/tickets/${ticketId}/pdf`, adminToken);
          assert.equal(staffPdf.status, 200);
          assert.equal(staffPdf.headers.get('content-type'), 'application/pdf');
          assert.equal(
            staffPdf.headers.get('content-disposition'),
            `attachment; filename="ticket-${ticketId}.pdf"`,
          );
          const staffPdfBytes = Buffer.from(await staffPdf.arrayBuffer());
          assert.deepEqual(staffPdfBytes.subarray(0, 5), Buffer.from('%PDF-'));
          assert.equal(staffPdfBytes.includes(Buffer.from('/Type /Page')), true);
          const staffPrintPreview = await rawApi(
            `/tickets/${ticketId}/pdf?inline=true`,
            adminToken,
          );
          assert.equal(staffPrintPreview.status, 200);
          assert.equal(
            staffPrintPreview.headers.get('content-disposition'),
            `inline; filename="ticket-${ticketId}.pdf"`,
          );
          assert.deepEqual(
            Buffer.from(await staffPrintPreview.arrayBuffer()).subarray(0, 5),
            Buffer.from('%PDF-'),
          );
          const tenantPdf = await rawApi(`/tickets/${ticketId}/pdf`, tenantTicketToken);
          assert.equal(tenantPdf.status, 200);
          assert.deepEqual(
            Buffer.from(await tenantPdf.arrayBuffer()).subarray(0, 5),
            Buffer.from('%PDF-'),
          );

          const answeredStatusId = randomUUID();
          const renewedStatusId = randomUUID();
          await db.query(
            `INSERT INTO public."TicketStatuses" ("Id", "Name", "DisplayName", "IsPublic")
             VALUES ($1, 'Answered', 'Отвечена', true), ($2, 'Renewed', 'Повторно открыта', true)`,
            [answeredStatusId, renewedStatusId],
          );
          const internalHostReply = await apiMultipart(
            `/tickets/${ticketId}/reply`,
            {
              description: 'Внутренний ответ',
              internal: true,
              statusId: answeredStatusId,
            },
            [{ name: 'internal.txt', content: 'Только для сотрудников' }],
            adminToken,
          );
          assert.equal(
            internalHostReply.status,
            201,
            JSON.stringify(internalHostReply.body),
          );
          assert.equal(internalHostReply.body.Type, 5);
          assert.equal(internalHostReply.body.IsInternal, true);
          const internalAttachment = await db.query(
            `SELECT "UploadedFileId" FROM public."TicketHistoryAttachments" WHERE "TicketHistoryId"=$1`,
            [internalHostReply.body.Id],
          );
          assert.equal(internalAttachment.rows.length, 1);
          const invalidReplyStatus = await api(
            `/tickets/${ticketId}/reply`,
            'POST',
            { description: 'Неизвестный статус', statusId: randomUUID() },
            adminToken,
          );
          assert.equal(invalidReplyStatus.status, 400);
          const hostReplyWithFile = await apiMultipart(
            `/tickets/${ticketId}/reply`,
            { description: 'Ответ с документом', internal: false },
            [{ name: 'answer.txt', content: 'Проверка вложения' }],
            adminToken,
          );
          assert.equal(
            hostReplyWithFile.status,
            201,
            JSON.stringify(hostReplyWithFile.body),
          );
          const storedAttachment = await db.query(
            `SELECT f."Id",f."FileName",a."TicketHistoryId" FROM public."UploadedFiles" f JOIN public."TicketHistoryAttachments" a ON a."UploadedFileId"=f."Id" WHERE a."TicketHistoryId"=$1`,
            [hostReplyWithFile.body.Id],
          );
          assert.equal(storedAttachment.rows.length, 1);
          assert.equal(storedAttachment.rows[0]!.FileName, 'answer.txt');
          const historyBlobReferences = await collectLocalServerBlobReferences(db);
          assert.ok(
            historyBlobReferences.some(
              (reference) =>
                reference.id === storedAttachment.rows[0]!.Id &&
                reference.container === 'attachments' &&
                reference.tenantId === tenantId &&
                !reference.scopeMissing,
            ),
            'Legacy staff history uploads use the ticket tenant scope even when the creator is host-side.',
          );
          assert.equal(
            [...storedObjects].some(
              ([key, value]) =>
                key.includes(`/tenants/${tenantId}/`) &&
                value.toString() === 'Проверка вложения',
            ),
            true,
          );
          const ticketRootUpload = await apiFileUpload(
            `/tickets/${ticketId}/files`,
            {},
            [{ name: 'ticket-root.txt', content: 'Вложение исходной заявки' }],
            adminToken,
          );
          assert.equal(
            ticketRootUpload.status,
            201,
            JSON.stringify(ticketRootUpload.body),
          );
          const legacyPdfFileStream = await rawApi(
            `/ticket-file/pdf-file-stream?ticketId=${ticketId}&fileId=${storedAttachment.rows[0]!.Id}`,
            tenantTicketToken,
          );
          assert.equal(legacyPdfFileStream.status, 200);
          assert.equal(legacyPdfFileStream.headers.get('content-type'), 'text/plain');
          assert.match(
            legacyPdfFileStream.headers.get('content-disposition') ?? '',
            /filename\*=UTF-8''answer\.txt/,
          );
          assert.deepEqual(
            Buffer.from(await legacyPdfFileStream.arrayBuffer()).subarray(0, 5),
            Buffer.from('%PDF-'),
          );
          const internalFileDownload = await rawApi(
            `/tickets/${ticketId}/files/${internalAttachment.rows[0]!.UploadedFileId}`,
            adminToken,
          );
          assert.equal(internalFileDownload.status, 200);
          assert.equal(await internalFileDownload.text(), 'Только для сотрудников');
          const forbiddenInternalFileDownload = await rawApi(
            `/tickets/${ticketId}/files/${internalAttachment.rows[0]!.UploadedFileId}`,
            tenantTicketToken,
          );
          assert.equal(forbiddenInternalFileDownload.status, 404);
          const publicFileDownload = await rawApi(
            `/tickets/${ticketId}/files/${storedAttachment.rows[0]!.Id}`,
            tenantTicketToken,
          );
          assert.equal(publicFileDownload.status, 200);
          assert.equal(await publicFileDownload.text(), 'Проверка вложения');
          const publicHistoryZip = await rawApi(
            `/tickets/${ticketId}/files/zip?scope=history&historyId=${hostReplyWithFile.body.Id}`,
            tenantTicketToken,
          );
          assert.equal(publicHistoryZip.status, 200);
          assert.match(
            publicHistoryZip.headers.get('content-disposition') ?? '',
            /^attachment; filename="attachments_\d{4}_\d{2}_\d{2}_\d{2}_\d{2}\.zip"$/,
          );
          const publicZipBytes = Buffer.from(await publicHistoryZip.arrayBuffer());
          assert.deepEqual(publicZipBytes.subarray(0, 2), Buffer.from([0x50, 0x4b]));
          assert.deepEqual(
            zipEntries(publicZipBytes).map((entry) => entry.name),
            ['answer.txt'],
          );
          assert.equal(publicZipBytes.includes(Buffer.from('internal.txt')), false);
          const ticketOnlyZip = await rawApi(
            `/tickets/${ticketId}/files/zip?scope=ticket`,
            adminToken,
          );
          assert.equal(ticketOnlyZip.status, 200);
          assert.match(
            ticketOnlyZip.headers.get('content-disposition') ?? '',
            new RegExp(
              `^attachment; filename="${ticketId}_\\d{4}_\\d{2}_\\d{2}_\\d{2}_\\d{2}\\.zip"$`,
            ),
          );
          const ticketOnlyZipBytes = Buffer.from(await ticketOnlyZip.arrayBuffer());
          assert.deepEqual(
            zipEntries(ticketOnlyZipBytes).map((entry) => entry.name),
            ['ticket-root.txt'],
            'ticket scope includes only original ticket attachments and excludes history files.',
          );
          const privateHistoryZip = await rawApi(
            `/tickets/${ticketId}/files/zip?scope=history&historyId=${internalHostReply.body.Id}`,
            tenantTicketToken,
          );
          assert.equal(privateHistoryZip.status, 404);
          const missingObjectFileId = randomUUID();
          await db.query(
            `INSERT INTO public."UploadedFiles" ("Id","FileName","ContentType","SizeInBytes","CreationTime")
             VALUES ($1,'missing.txt','text/plain',13,now())`,
            [missingObjectFileId],
          );
          await db.query(
            `INSERT INTO public."TicketAttachments" ("UploadedFileId","TicketId") VALUES ($1,$2)`,
            [missingObjectFileId, ticketId],
          );
          const staffZip = await rawApi(`/tickets/${ticketId}/files/zip`, adminToken);
          assert.equal(staffZip.status, 200);
          assert.match(
            staffZip.headers.get('content-disposition') ?? '',
            new RegExp(
              `^attachment; filename="${ticketId}_\\d{4}_\\d{2}_\\d{2}_\\d{2}_\\d{2}\\.zip"$`,
            ),
          );
          const staffZipBytes = Buffer.from(await staffZip.arrayBuffer());
          const staffZipEntries = zipEntries(staffZipBytes);
          assert.ok(staffZipEntries.some((entry) => entry.name === 'answer.txt'));
          assert.ok(staffZipEntries.some((entry) => entry.name === 'internal.txt'));
          assert.equal(
            staffZipEntries.find((entry) => entry.name === 'missing.txt')?.size,
            0,
            'all-files ZIP retains a zero-byte entry when the legacy object is missing',
          );
          const tenantReplyForUpload = await api(
            `/tickets/${ticketId}/reply`,
            'POST',
            { description: 'Сообщение для отдельного вложения' },
            tenantTicketToken,
          );
          assert.equal(tenantReplyForUpload.status, 201);
          const separateUpload = await apiFileUpload(
            `/tickets/${ticketId}/files`,
            { historyId: tenantReplyForUpload.body.Id },
            [{ name: 'separate.txt', content: 'Отдельная загрузка' }],
            tenantTicketToken,
          );
          assert.equal(separateUpload.status, 201, JSON.stringify(separateUpload.body));
          const listedHistoryFiles = await api(
            `/tickets/${ticketId}/files?scope=history&historyId=${tenantReplyForUpload.body.Id}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(listedHistoryFiles.status, 200);
          assert.equal(listedHistoryFiles.body.length, 1);
          assert.equal(listedHistoryFiles.body[0].FileName, 'separate.txt');
          const forbiddenSeparateUpload = await apiFileUpload(
            `/tickets/${ticketId}/files`,
            { historyId: internalHostReply.body.Id },
            [{ name: 'forbidden.txt', content: 'Недоступно' }],
            tenantTicketToken,
          );
          assert.equal(forbiddenSeparateUpload.status, 404);
          const storedObjectCount = storedObjects.size;
          const rolledBackReply = await apiMultipart(
            `/tickets/${ticketId}/reply`,
            {
              description: 'Этот ответ должен откатиться',
              constraintTypeId: randomUUID(),
              spent: 1,
            },
            [{ name: 'rollback.txt', content: 'Не оставлять объект' }],
            adminToken,
          );
          assert.equal(rolledBackReply.status, 409);
          assert.equal(storedObjects.size, storedObjectCount);
          const rolledBackHistory = await db.query(
            `SELECT count(*)::int AS count FROM public."TicketHistory" WHERE "TicketId"=$1 AND "Description"=$2`,
            [ticketId, 'Этот ответ должен откатиться'],
          );
          assert.equal(rolledBackHistory.rows[0]!.count, 0);
          const forbiddenClientReply = await api(
            `/tickets/${ticketId}/reply`,
            'POST',
            { description: 'Скрытый ответ', internal: true },
            tenantTicketToken,
          );
          assert.equal(forbiddenClientReply.status, 403);
          const clientReply = await api(
            `/tickets/${ticketId}/reply`,
            'POST',
            { description: 'Спасибо, получил ответ.' },
            tenantTicketToken,
          );
          assert.equal(clientReply.status, 201, JSON.stringify(clientReply.body));
          assert.equal(clientReply.body.Type, 0);
          const reopened = await db.query(
            'SELECT "TicketStatusId" FROM public."Tickets" WHERE "Id"=$1',
            [ticketId],
          );
          assert.equal(reopened.rows[0]!.TicketStatusId, renewedStatusId);
          const reopenedStatusHistory = await db.query(
            `SELECT "Description" FROM public."TicketHistory"
             WHERE "TicketId"=$1 AND "Type"=6 AND "TicketStatusId"=$2
             ORDER BY "CreationTime" DESC,"Id" DESC LIMIT 1`,
            [ticketId, renewedStatusId],
          );
          assert.equal(
            reopenedStatusHistory.rows[0]!.Description,
            'Статус заявки изменён на "Отвечена"',
          );
          const statusHistoryCount = await db.query(
            'SELECT count(*)::int AS count FROM public."TicketHistory" WHERE "TicketId"=$1 AND "Type"=6',
            [ticketId],
          );
          assert.equal(statusHistoryCount.rows[0]!.count, 2);

          const portalBeforeRead = await api('/portal', 'GET', undefined, tenantTicketToken);
          assert.equal(portalBeforeRead.status, 200);
          assert.equal(
            portalBeforeRead.body.tickets.find((ticket: { id: string }) => ticket.id === ticketId)?.readByClient,
            false,
          );

          const clientRead = await api(
            `/tickets/${ticketId}/read`,
            'POST',
            undefined,
            tenantTicketToken,
          );
          assert.equal(clientRead.status, 201, JSON.stringify(clientRead.body));
          assert.ok(clientRead.body.ReadByClientDate);
          const portalAfterTicketRead = await api('/portal', 'GET', undefined, tenantTicketToken);
          assert.equal(portalAfterTicketRead.status, 200);
          assert.equal(
            portalAfterTicketRead.body.tickets.find((ticket: { id: string }) => ticket.id === ticketId)?.readByClient,
            true,
          );
          const clientReadMarkers = await db.query(
            `SELECT "Type","IsInternal","ReadByClientDate" FROM public."TicketHistory" WHERE "TicketId"=$1 AND NOT "IsDeleted"`,
            [ticketId],
          );
          assert.ok(
            clientReadMarkers.rows.some((row) => row.ReadByClientDate && row.Type === 0),
          );
          assert.ok(
            clientReadMarkers.rows.some((row) => row.Type === 5 && row.ReadByClientDate),
          );
          const clientHistoryRead = await api(
            `/tickets/${ticketId}/history/${hostReplyWithFile.body.Id}/read`,
            'POST',
            undefined,
            tenantTicketToken,
          );
          assert.equal(clientHistoryRead.status, 201);
          const hiddenHistoryRead = await api(
            `/tickets/${ticketId}/history/${internalHostReply.body.Id}/read`,
            'POST',
            undefined,
            tenantTicketToken,
          );
          assert.equal(hiddenHistoryRead.status, 404);
          const staffHistoryPage = await api(
            `/tickets/${ticketId}/history?skipCount=0&maxResultCount=10&sorting=CreationTime%20ASC`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            staffHistoryPage.status,
            200,
            JSON.stringify(staffHistoryPage.body),
          );
          assert.ok(
            staffHistoryPage.body.items.some(
              (row: { Id: string }) => row.Id === hostReplyWithFile.body.Id,
            ),
          );
          const staffHistoryDto = staffHistoryPage.body.items.find(
            (row: { Id: string }) => row.Id === hostReplyWithFile.body.Id,
          );
          const historyCreator = await db.query<{
            Name: string | null;
            Surname: string | null;
            UserName: string | null;
          }>(`SELECT "Name","Surname","UserName" FROM public."AbpUsers" WHERE "Id"=$1`, [
            staffHistoryDto.CreatorId,
          ]);
          verifyTicketHistoryDtoParity(staffHistoryDto, historyCreator.rows[0]!);
          const clientHistoryPage = await api(
            `/tickets/${ticketId}/history?skip=0&take=100`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(clientHistoryPage.status, 200);
          assert.equal(
            clientHistoryPage.body.items.some(
              (row: { Id: string }) => row.Id === internalHostReply.body.Id,
            ),
            false,
          );
          const portalConversation = await api(
            `/portal/tickets/${ticketId}/conversation`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(portalConversation.status, 200, JSON.stringify(portalConversation.body));
          assert.ok(
            portalConversation.body.messages.some(
              (row: { id: string; attachments: Array<{ name: string }> }) =>
                row.id === tenantReplyForUpload.body.Id &&
                row.attachments.some((file) => file.name === 'separate.txt'),
            ),
            'The scoped portal conversation includes per-message attachments.',
          );
          assert.equal(
            portalConversation.body.messages.some(
              (row: { id: string }) => row.id === internalHostReply.body.Id,
            ),
            false,
            'Internal staff history is hidden from the client portal.',
          );
          const foreignPortalConversation = await api(
            `/portal/tickets/${foreignTicket.rows[0]!.Id}/conversation`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(foreignPortalConversation.status, 404);
          const staffTicketDetails = await api(
            `/tickets/${ticketId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(staffTicketDetails.status, 200);
          const legacyTicketDetails = await db.query<{
            Id: string;
            CreatorEmail: string | null;
            CreatorPhoneNumber: string | null;
            CreatorUserName: string | null;
            IdentityFirstName: string | null;
            IdentityLastName: string | null;
            CustomerMiddleName: string | null;
            CustomerJobPost: string | null;
            StaffCreatorFirstName: string | null;
            StaffCreatorLastName: string | null;
            StaffCreatorMiddleName: string | null;
            StaffCreatorJobPost: string | null;
            ResponsibleId: string | null;
            ResponsibleJobPost: string | null;
            ResponsibleEmail: string | null;
            ResponsibleFirstName: string | null;
            ResponsibleLastName: string | null;
            ResponsibleMiddleName: string | null;
            ResponsiblePhoneNumber: string | null;
            ResponsibleUserName: string | null;
            ResponsibleAvatarId: string | null;
            ResponsibleFileNameAvatar: string | null;
            ClientCompanyShortName: string | null;
            AttachmentsCount: number;
            Rating: number;
            TicketStatusName: string | null;
            TicketStatusDisplayName: string | null;
            TicketStatusStyle: string | null;
            TicketTypeName: string | null;
            TicketSection: string | null;
            TicketTypeId: string;
            TicketSectionId: string | null;
            ServicePackages: string | null;
            TenantId: string | null;
            TicketStatusId: string;
          }>(
            `SELECT t."Id"::text AS "Id", u."Email" AS "CreatorEmail", u."PhoneNumber" AS "CreatorPhoneNumber", u."UserName" AS "CreatorUserName", u."Name" AS "IdentityFirstName", u."Surname" AS "IdentityLastName", c."MiddleName" AS "CustomerMiddleName", c."JobPost" AS "CustomerJobPost", CASE WHEN e."Id" IS NOT NULL THEN e."FirstName" ELSE c_staff."FirstName" END AS "StaffCreatorFirstName", CASE WHEN e."Id" IS NOT NULL THEN e."LastName" ELSE c_staff."LastName" END AS "StaffCreatorLastName", CASE WHEN e."Id" IS NOT NULL THEN e."MiddleName" ELSE c_staff."MiddleName" END AS "StaffCreatorMiddleName", CASE WHEN e."Id" IS NOT NULL THEN e."JobPost" ELSE c_staff."JobPost" END AS "StaffCreatorJobPost", t."ResponsibleId"::text AS "ResponsibleId", responsible."JobPost" AS "ResponsibleJobPost", responsible_user."Email" AS "ResponsibleEmail", responsible."FirstName" AS "ResponsibleFirstName", responsible."LastName" AS "ResponsibleLastName", responsible."MiddleName" AS "ResponsibleMiddleName", responsible."Phone" AS "ResponsiblePhoneNumber", responsible_user."UserName" AS "ResponsibleUserName", responsible."UserAvatarFileId"::text AS "ResponsibleAvatarId", avatar."FileName" AS "ResponsibleFileNameAvatar", tenant."ShortName" AS "ClientCompanyShortName", t."AttachmentsCount", t."Rating", status."Name" AS "TicketStatusName", status."DisplayName" AS "TicketStatusDisplayName", status."Style" AS "TicketStatusStyle", type."Name" AS "TicketTypeName", section."Name" AS "TicketSection", t."TicketTypeId"::text AS "TicketTypeId", t."TicketSectionId"::text AS "TicketSectionId", t."ServicePackages", t."TenantId"::text AS "TenantId", t."TicketStatusId"::text AS "TicketStatusId" FROM public."Tickets" t LEFT JOIN public."AbpUsers" u ON u."Id"=t."CreatorId" LEFT JOIN public."CustomerUserProfiles" c ON c."IdentityUserId"=u."Id" LEFT JOIN public."CustomerUserProfiles" c_staff ON c_staff."Id"=t."CreatorId" LEFT JOIN public."EmployeeProfiles" e ON e."IdentityUserId"=u."Id" LEFT JOIN public."EmployeeProfiles" responsible ON responsible."Id"=t."ResponsibleId" LEFT JOIN public."AbpUsers" responsible_user ON responsible_user."Id"=responsible."IdentityUserId" LEFT JOIN public."UploadedFiles" avatar ON avatar."Id"=responsible."UserAvatarFileId" LEFT JOIN public."TenantProfiles" tenant ON tenant."Id"=t."TenantId" LEFT JOIN public."TicketStatuses" status ON status."Id"=t."TicketStatusId" LEFT JOIN public."TicketTypes" type ON type."Id"=t."TicketTypeId" LEFT JOIN public."TicketSections" section ON section."Id"=t."TicketSectionId" WHERE t."Id"=$1`,
            [ticketId],
          );
          const expectedDetails = legacyTicketDetails.rows[0]!;
          assert.equal(staffTicketDetails.body.Code, `KB-${ticketId}`);
          assert.equal(
            staffTicketDetails.body.CreatorEmail,
            expectedDetails.CreatorEmail,
          );
          assert.equal(
            staffTicketDetails.body.CreatorFirstName,
            expectedDetails.StaffCreatorFirstName,
          );
          assert.equal(
            staffTicketDetails.body.CreatorLastName,
            expectedDetails.StaffCreatorLastName,
          );
          assert.equal(
            staffTicketDetails.body.CreatorMiddleName,
            expectedDetails.StaffCreatorMiddleName,
          );
          assert.equal(
            staffTicketDetails.body.CreatorJobPost,
            expectedDetails.StaffCreatorJobPost,
          );
          assert.equal(
            staffTicketDetails.body.CreatorPhoneNumber,
            expectedDetails.CreatorPhoneNumber,
          );
          assert.equal(
            staffTicketDetails.body.CreatorUserName,
            expectedDetails.CreatorUserName,
          );
          assert.equal(
            staffTicketDetails.body.ResponsibleId,
            expectedDetails.ResponsibleId,
          );
          assert.equal(
            staffTicketDetails.body.ResponsibleJobPost,
            expectedDetails.ResponsibleJobPost,
          );
          assert.equal(
            staffTicketDetails.body.ResponsibleEmail,
            expectedDetails.ResponsibleEmail,
          );
          assert.equal(
            staffTicketDetails.body.ResponsibleFirstName,
            expectedDetails.ResponsibleFirstName,
          );
          assert.equal(
            staffTicketDetails.body.ResponsibleLastName,
            expectedDetails.ResponsibleLastName,
          );
          assert.equal(
            staffTicketDetails.body.ResponsibleMiddleName,
            expectedDetails.ResponsibleMiddleName,
          );
          assert.equal(
            staffTicketDetails.body.ResponsiblePhoneNumber,
            expectedDetails.ResponsiblePhoneNumber,
          );
          assert.equal(
            staffTicketDetails.body.ResponsibleUserName,
            expectedDetails.ResponsibleUserName,
          );
          assert.equal(
            staffTicketDetails.body.ResponsibleAvatarId,
            expectedDetails.ResponsibleAvatarId,
          );
          assert.equal(
            staffTicketDetails.body.ResponsibleFileNameAvatar,
            expectedDetails.ResponsibleFileNameAvatar,
          );
          assert.equal(
            staffTicketDetails.body.ClientCompanyShortName,
            expectedDetails.ClientCompanyShortName,
          );
          assert.equal(
            staffTicketDetails.body.AttachmentsCount,
            expectedDetails.AttachmentsCount,
          );
          assert.equal(staffTicketDetails.body.Rating, expectedDetails.Rating);
          assert.equal(
            staffTicketDetails.body.TicketStatusName,
            expectedDetails.TicketStatusName,
          );
          assert.equal(
            staffTicketDetails.body.TicketStatusDisplayName,
            expectedDetails.TicketStatusDisplayName,
          );
          assert.equal(
            staffTicketDetails.body.TicketStatusStyle,
            expectedDetails.TicketStatusStyle,
          );
          assert.equal(
            staffTicketDetails.body.TicketTypeName,
            expectedDetails.TicketTypeName,
          );
          assert.equal(
            staffTicketDetails.body.TicketSection,
            expectedDetails.TicketSection,
          );
          assert.equal(
            staffTicketDetails.body.TicketTypeId,
            expectedDetails.TicketTypeId,
          );
          assert.equal(
            staffTicketDetails.body.TicketSectionId,
            expectedDetails.TicketSectionId,
          );
          assert.equal(
            staffTicketDetails.body.ServicePackages,
            expectedDetails.ServicePackages,
          );
          assert.equal(staffTicketDetails.body.TenantId, expectedDetails.TenantId);
          assert.equal(
            staffTicketDetails.body.TicketStatusId,
            expectedDetails.TicketStatusId,
          );
          assert.deepEqual(
            staffTicketDetails.body.Tags,
            (
              await db.query(
                `SELECT tag."Id",tag."Name" FROM public."TicketTags" link JOIN public."Tags" tag ON tag."Id"=link."TagId" WHERE link."TicketId"=$1 ORDER BY tag."Name"`,
                [ticketId],
              )
            ).rows,
          );
          assert.ok(
            staffTicketDetails.body.historyAttachments.some(
              (row: { TicketHistoryId: string; FileName: string }) =>
                row.TicketHistoryId === hostReplyWithFile.body.Id &&
                row.FileName === 'answer.txt',
            ),
          );
          const clientTicketDetails = await api(
            `/tickets/${ticketId}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(clientTicketDetails.status, 200);
          assert.equal(clientTicketDetails.body.Code, `KB-${ticketId}`);
          assert.equal(
            clientTicketDetails.body.CreatorFirstName,
            expectedDetails.IdentityFirstName,
          );
          assert.equal(
            clientTicketDetails.body.CreatorLastName,
            expectedDetails.IdentityLastName,
          );
          assert.equal(
            clientTicketDetails.body.CreatorMiddleName,
            expectedDetails.CustomerMiddleName,
          );
          assert.equal(
            clientTicketDetails.body.CreatorJobPost,
            expectedDetails.CustomerJobPost,
          );
          assert.equal(
            clientTicketDetails.body.historyAttachments.some(
              (row: { TicketHistoryId: string }) =>
                row.TicketHistoryId === internalHostReply.body.Id,
            ),
            false,
          );
          const singleHistory = await api(
            `/tickets/${ticketId}/history/${hostReplyWithFile.body.Id}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(singleHistory.status, 200);
          assert.equal(singleHistory.body.Id, hostReplyWithFile.body.Id);
          const temporaryTicketGetForHistoryKey = `admin-no-ticket-get-history-${randomUUID()}`;
          await db.query(
            `UPDATE public."AbpPermissionGrants" SET "ProviderKey"=$1 WHERE "TenantId" IS NULL AND "ProviderName"='R' AND "ProviderKey"='admin' AND "Name"='Ticket.Get'`,
            [temporaryTicketGetForHistoryKey],
          );
          try {
            const detailWithoutTicketGet = await api(
              `/tickets/${randomUUID()}/history/${hostReplyWithFile.body.Id}`,
              'GET',
              undefined,
              adminToken,
            );
            assert.equal(detailWithoutTicketGet.status, 200);
            assert.equal(detailWithoutTicketGet.body.Id, hostReplyWithFile.body.Id);
          } finally {
            await db.query(
              `UPDATE public."AbpPermissionGrants" SET "ProviderKey"='admin' WHERE "TenantId" IS NULL AND "ProviderName"='R' AND "ProviderKey"=$1 AND "Name"='Ticket.Get'`,
              [temporaryTicketGetForHistoryKey],
            );
          }
          const temporaryHistoryGetKey = `admin-no-history-get-${randomUUID()}`;
          await db.query(
            `UPDATE public."AbpPermissionGrants" SET "ProviderKey"=$1 WHERE "TenantId" IS NULL AND "ProviderName"='R' AND "ProviderKey"='admin' AND "Name"='TicketHistory.Get'`,
            [temporaryHistoryGetKey],
          );
          try {
            const listWithoutHistoryGet = await api(
              `/tickets/${ticketId}/history?skipCount=0&maxResultCount=10`,
              'GET',
              undefined,
              adminToken,
            );
            assert.equal(listWithoutHistoryGet.status, 200);
            const detailWithoutHistoryGet = await api(
              `/tickets/${ticketId}/history/${hostReplyWithFile.body.Id}`,
              'GET',
              undefined,
              adminToken,
            );
            assert.equal(detailWithoutHistoryGet.status, 403);
          } finally {
            await db.query(
              `UPDATE public."AbpPermissionGrants" SET "ProviderKey"='admin' WHERE "TenantId" IS NULL AND "ProviderName"='R' AND "ProviderKey"=$1 AND "Name"='TicketHistory.Get'`,
              [temporaryHistoryGetKey],
            );
          }
          const firstClientRead = clientRead.body.ReadByClientDate;
          await api(`/tickets/${ticketId}/read`, 'POST', undefined, tenantTicketToken);
          const repeatedClientRead = await db.query(
            `SELECT "ReadByClientDate" FROM public."Tickets" WHERE "Id"=$1`,
            [ticketId],
          );
          assert.equal(
            repeatedClientRead.rows[0]!.ReadByClientDate.toISOString(),
            new Date(firstClientRead).toISOString(),
          );

          const staffRead = await api(
            `/tickets/${ticketId}/read`,
            'POST',
            undefined,
            adminToken,
          );
          assert.equal(staffRead.status, 201, JSON.stringify(staffRead.body));
          assert.equal(staffRead.body.ReadBySpecialistDate, null);
          const staffReadMarkers = await db.query(
            `SELECT count(*)::int AS count FROM public."TicketHistory" WHERE "TicketId"=$1 AND NOT "IsDeleted" AND "ReadBySpecialistDate" IS NOT NULL`,
            [ticketId],
          );
          assert.equal(staffReadMarkers.rows[0]!.count, 0);
          await db.query(`UPDATE public."Tickets" SET "ResponsibleId"=$2 WHERE "Id"=$1`, [
            ticketId,
            employeeProfileId,
          ]);
          const assignedSpecialistSource = await db.query<{
            FirstName: string | null;
            UserName: string | null;
          }>(
            `SELECT e."FirstName",u."UserName" FROM public."EmployeeProfiles" e JOIN public."AbpUsers" u ON u."Id"=e."IdentityUserId" WHERE e."Id"=$1`,
            [employeeProfileId],
          );
          const staffSpecialist = await api(
            `/tickets/specialist-by-ticket-id/${ticketId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(staffSpecialist.status, 200, JSON.stringify(staffSpecialist.body));
          assert.equal(staffSpecialist.body.Id, employeeProfileId);
          assert.equal(
            staffSpecialist.body.FirstName,
            assignedSpecialistSource.rows[0]!.FirstName,
          );
          assert.equal(
            staffSpecialist.body.Login,
            assignedSpecialistSource.rows[0]!.UserName,
          );
          const publicSpecialist = await api(
            `/tickets-public/specialist-by-ticket-id/${ticketId}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(
            publicSpecialist.status,
            200,
            JSON.stringify(publicSpecialist.body),
          );
          assert.equal(publicSpecialist.body.Id, employeeProfileId);
          assert.equal(
            publicSpecialist.body.FirstName,
            assignedSpecialistSource.rows[0]!.FirstName,
          );
          assert.equal(publicSpecialist.body.Login, null);
          const anonymousPublicSpecialist = await api(
            `/tickets-public/specialist-by-ticket-id/${ticketId}`,
          );
          assert.equal(anonymousPublicSpecialist.status, 401);
          const deniedStaffSpecialist = await api(
            `/tickets/specialist-by-ticket-id/${ticketId}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(deniedStaffSpecialist.status, 403);
          const assignedRead = await api(
            `/tickets/${ticketId}/read`,
            'POST',
            undefined,
            adminToken,
          );
          assert.equal(assignedRead.status, 201, JSON.stringify(assignedRead.body));
          assert.ok(assignedRead.body.ReadBySpecialistDate);
          await verifyReadMarkerDtoParity(
            api,
            ticketId,
            hostReplyWithFile.body.Id,
            adminToken,
          );

          const clientFavorite = await api(
            `/tickets/${ticketId}/favorite`,
            'POST',
            { favorite: true },
            tenantTicketToken,
          );
          assert.equal(clientFavorite.status, 201);
          const clientFavoriteDetails = await api(
            `/tickets/${ticketId}`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(clientFavoriteDetails.body.favorite, true);
          const clientFavorites = await api(
            '/tickets/favorites?skipCount=0&maxResultCount=10',
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(clientFavorites.status, 200);
          assert.equal(clientFavorites.body.totalCount, 1);
          assert.equal(String(clientFavorites.body.items[0].TicketId), ticketId);
          const clientFavoriteTickets = await api(
            '/tickets?favoritesOnly=true&skip=0&take=10',
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(clientFavoriteTickets.status, 200);
          assert.equal(clientFavoriteTickets.body.totalCount, 1);
          assert.equal(String(clientFavoriteTickets.body.items[0].Id), ticketId);
          await api(
            `/tickets/${ticketId}/favorite`,
            'POST',
            { favorite: false },
            tenantTicketToken,
          );
          const otherFavoriteOwner = await db.query<{ Id: string }>(
            `SELECT "Id" FROM public."AbpUsers" WHERE "Id"<>$1 ORDER BY "Id" LIMIT 1`,
            [hostAdminId],
          );
          assert.ok(
            otherFavoriteOwner.rows[0],
            'another user exists for favorite parity',
          );
          await db.query(
            `INSERT INTO public."TicketSpecialistFavorites" ("SpecialistId","TicketId") VALUES ($1,$2)`,
            [otherFavoriteOwner.rows[0]!.Id, ticketId],
          );
          const otherSpecialistFavoriteDetails = await api(
            `/tickets/${ticketId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(otherSpecialistFavoriteDetails.body.favorite, true);
          await db.query(
            `DELETE FROM public."TicketSpecialistFavorites" WHERE "SpecialistId"=$1 AND "TicketId"=$2`,
            [otherFavoriteOwner.rows[0]!.Id, ticketId],
          );
          const staffFavorite = await api(
            `/tickets/${ticketId}/favorite`,
            'POST',
            { favorite: true },
            adminToken,
          );
          assert.equal(staffFavorite.status, 201);
          const staffFavoritesLegacyStatus = await api(
            '/tickets?searchTicketStatusId=infavorite&skip=0&take=10',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(staffFavoritesLegacyStatus.status, 200);
          assert.equal(staffFavoritesLegacyStatus.body.totalCount, 1);
          const staffFavoriteDetails = await api(
            `/tickets/${ticketId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(staffFavoriteDetails.body.favorite, true);
          const staffFavorites = await api(
            '/tickets/favorites?skipCount=0&maxResultCount=10',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(staffFavorites.status, 200);
          assert.equal(staffFavorites.body.totalCount, 1);
          assert.equal(String(staffFavorites.body.items[0].TicketId), ticketId);
          const staffFavoriteTickets = await api(
            '/tickets?favoritesOnly=true&skip=0&take=10',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(staffFavoriteTickets.status, 200);
          assert.equal(staffFavoriteTickets.body.totalCount, 1);
          assert.equal(String(staffFavoriteTickets.body.items[0].Id), ticketId);
          const staffUnfavorite = await api(
            `/tickets/${ticketId}/favorite`,
            'POST',
            { favorite: false },
            adminToken,
          );
          assert.equal(staffUnfavorite.status, 201);

          const ratingCategoryId = randomUUID();
          await db.query(
            `INSERT INTO public."NotificationCategories" ("Id", "Name", "Style") VALUES ($1, 'Оценка ответа', 'color: #f8ac59')`,
            [ratingCategoryId],
          );
          await db.query(`UPDATE public."Tickets" SET "ResponsibleId"=$2 WHERE "Id"=$1`, [
            ticketId,
            employeeProfileId,
          ]);

          const rated = await api(
            `/tickets/${ticketId}/rating`,
            'POST',
            { rating: 4.5, comment: 'Очень приятно с вами работать.' },
            tenantTicketToken,
          );
          assert.equal(rated.status, 201, JSON.stringify(rated.body));
          assert.equal(Number(rated.body.Rating), 4.5);
          assert.equal(rated.body.Comment, 'Очень приятно с вами работать.');
          const currentRating = await api(
            `/tickets/${ticketId}/rating`,
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(currentRating.status, 200);
          assert.equal(Number(currentRating.body.Rating), 4.5);
          assert.equal(currentRating.body.Comment, 'Очень приятно с вами работать.');
          const ratingNotificationRows = await db.query(
            `SELECT "Rating", "RatingComment", "NotificationCategoryId", "CreatorId", "Url"
             FROM public."UserNotifications"
             WHERE "IdentityUserId"=$1 AND "NotificationCategoryId"=$2
             ORDER BY "CreationTime" DESC LIMIT 1`,
            [hostAdminId, ratingCategoryId],
          );
          assert.deepEqual(ratingNotificationRows.rows[0], {
            Rating: 4.5,
            RatingComment: 'Очень приятно с вами работать.',
            NotificationCategoryId: ratingCategoryId,
            CreatorId: adminId,
            Url: `/tickets/details/${ticketId}`,
          });
          const ratingFeed = await api(
            `/notifications?read=all&search=${encodeURIComponent(String(ticketId))}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(ratingFeed.status, 200, JSON.stringify(ratingFeed.body));
          assert.equal(ratingFeed.body.items[0].Rating, 4.5);
          assert.equal(
            ratingFeed.body.items[0].Comment,
            'Очень приятно с вами работать.',
          );
          assert.equal(ratingFeed.body.items[0].CategoryName, 'Оценка ответа');
          const legacyUnboundedRating = await api(
            `/tickets/${ticketId}/rating`,
            'POST',
            { rating: 6 },
            tenantTicketToken,
          );
          assert.equal(
            legacyUnboundedRating.status,
            201,
            JSON.stringify(legacyUnboundedRating.body),
          );
          assert.equal(Number(legacyUnboundedRating.body.Rating), 6);
          const ratingSnapshots = await db.query(
            `SELECT "Rating", "RatingComment" FROM public."UserNotifications"
             WHERE "IdentityUserId"=$1 AND "NotificationCategoryId"=$2
             ORDER BY "CreationTime" ASC`,
            [hostAdminId, ratingCategoryId],
          );
          assert.deepEqual(ratingSnapshots.rows, [
            { Rating: 4.5, RatingComment: 'Очень приятно с вами работать.' },
            { Rating: 6, RatingComment: null },
          ]);
          assert.equal(
            (await api(`/tickets/${ticketId}/rating`, 'POST', { rating: 4 }, adminToken))
              .status,
            403,
          );

          const clientHistoryEdit = await api(
            `/tickets/${ticketId}/history/${hostReplyWithFile.body.Id}`,
            'PATCH',
            { description: 'Клиенту нельзя менять историю' },
            tenantTicketToken,
          );
          assert.equal(clientHistoryEdit.status, 403);
          const temporaryTicketGetKey = `admin-no-ticket-get-${randomUUID()}`;
          await db.query(
            `UPDATE public."AbpPermissionGrants" SET "ProviderKey"=$1 WHERE "TenantId" IS NULL AND "ProviderName"='R' AND "ProviderKey"='admin' AND "Name"='Ticket.Get'`,
            [temporaryTicketGetKey],
          );
          try {
            const historyEditWithoutTicketRead = await api(
              `/tickets/${randomUUID()}/history/${hostReplyWithFile.body.Id}`,
              'PATCH',
              { description: 'Редактирование только по TicketHistory.Edit' },
              adminToken,
            );
            assert.equal(
              historyEditWithoutTicketRead.status,
              200,
              JSON.stringify(historyEditWithoutTicketRead.body),
            );
            assert.equal(
              historyEditWithoutTicketRead.body.Description,
              'Редактирование только по TicketHistory.Edit',
            );
          } finally {
            await db.query(
              `UPDATE public."AbpPermissionGrants" SET "ProviderKey"='admin' WHERE "TenantId" IS NULL AND "ProviderName"='R' AND "ProviderKey"=$1 AND "Name"='Ticket.Get'`,
              [temporaryTicketGetKey],
            );
          }
          const temporaryDeleteKey = `admin-no-history-delete-${randomUUID()}`;
          const temporaryDeleteTicketGetKey = `admin-no-hist-del-get-${randomUUID()}`;
          await db.query(
            `UPDATE public."AbpPermissionGrants" SET "ProviderKey"=$1 WHERE "TenantId" IS NULL AND "ProviderName"='R' AND "ProviderKey"='admin' AND "Name"='TicketHistory.Delete'`,
            [temporaryDeleteKey],
          );
          await db.query(
            `UPDATE public."AbpPermissionGrants" SET "ProviderKey"=$1 WHERE "TenantId" IS NULL AND "ProviderName"='R' AND "ProviderKey"='admin' AND "Name"='Ticket.Get'`,
            [temporaryDeleteTicketGetKey],
          );
          try {
            const apiDeleteWithoutUiOrReadGrant = await api(
              `/tickets/${ticketId}/history/${hostReplyWithFile.body.Id}`,
              'DELETE',
              undefined,
              adminToken,
            );
            assert.equal(
              apiDeleteWithoutUiOrReadGrant.status,
              200,
              `The C# service requires Ticket.Delete; TicketHistory.Delete and Ticket.Get gate the Razor UI/read flow only. Response: ${JSON.stringify(apiDeleteWithoutUiOrReadGrant.body)}`,
            );
          } finally {
            await db.query(
              `UPDATE public."AbpPermissionGrants" SET "ProviderKey"='admin' WHERE "TenantId" IS NULL AND "ProviderName"='R' AND "ProviderKey"=$1 AND "Name"='TicketHistory.Delete'`,
              [temporaryDeleteKey],
            );
            await db.query(
              `UPDATE public."AbpPermissionGrants" SET "ProviderKey"='admin' WHERE "TenantId" IS NULL AND "ProviderName"='R' AND "ProviderKey"=$1 AND "Name"='Ticket.Get'`,
              [temporaryDeleteTicketGetKey],
            );
          }
          const deletedHistory = await db.query(
            `SELECT "IsDeleted" FROM public."TicketHistory" WHERE "Id"=$1`,
            [hostReplyWithFile.body.Id],
          );
          assert.equal(deletedHistory.rows[0]!.IsDeleted, true);

          const draftStatus = (
            await db.query(
              'SELECT "Id" FROM public."ContractStatuses" WHERE "TenantId" = $1 AND "Code" = \'draft\'',
              [tenantId],
            )
          ).rows[0]!.Id as string;
          const contractIds = [randomUUID(), randomUUID()];
          await db.query(
            `INSERT INTO public."Contracts" ("Id", "Name", "ContractStartDate", "CreationTime", "StatusId", "TenantId", "ContractFinishDate")
             VALUES ($1, 'Альфа основной', now() - interval '10 days', now() - interval '10 days', $3, $4, now() + interval '10 days'),
                    ($2, 'Бета дополнительный', now() - interval '20 days', now() - interval '20 days', $3, $4, now() + interval '20 days')`,
            [contractIds[0], contractIds[1], draftStatus, tenantId],
          );
          const servicePackageId = randomUUID();
          await db.query(
            'INSERT INTO public."ServicePackages" ("Id", "Name", "Style") VALUES ($1, $2, $3)',
            [servicePackageId, 'Поддержка', 'blue'],
          );
          await db.query(
            `INSERT INTO public."ContractServicePackages" ("ContractId", "ServicePackageId", "ContractStartDate", "ContractFinishDate")
             VALUES ($1, $2, now() - interval '10 days', now() + interval '10 days')`,
            [contractIds[0], servicePackageId],
          );
          const contracts = await api(
            `/customers/${tenantId}/contracts?searchName=${encodeURIComponent('Альфа')}&searchStatusId=${draftStatus}&searchContractStartDate=${encodeURIComponent(new Date(Date.now() - 20 * 86400000).toISOString())}&searchContractFinishDate=${encodeURIComponent(new Date(Date.now() + 20 * 86400000).toISOString())}&sorting=${encodeURIComponent('statusTitle asc')}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(contracts.status, 200, JSON.stringify(contracts.body));
          assert.equal(contracts.body.totalCount, 1);
          assert.equal(contracts.body.items[0].id, contractIds[0]);
          assert.equal(contracts.body.items[0].tenantProfileShortName, input.shortName);
          assert.equal(contracts.body.items[0].statusCode, 'draft');
          assert.deepEqual(contracts.body.items[0].servicePackages, [
            { id: servicePackageId, name: 'Поддержка', style: 'blue' },
          ]);
          const contractStatusOptions = await api(
            `/customers/${tenantId}/contracts/statuses`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(contractStatusOptions.status, 200);
          assert.ok(
            contractStatusOptions.body.some(
              (status: { id: string }) => status.id === draftStatus,
            ),
          );
          assert.ok(
            contractStatusOptions.body.every(
              (status: { tenantId: string }) => status.tenantId === tenantId,
            ),
          );
          const boundaryContractId = randomUUID();
          const exactStartBoundary = '2001-02-03T04:05:06.000Z';
          const exactFinishBoundary = '2001-03-04T05:06:07.000Z';
          await db.query(
            `INSERT INTO public."Contracts" ("Id", "Name", "ContractStartDate", "CreationTime", "StatusId", "TenantId", "ContractFinishDate")
             VALUES ($1, 'Граничный договор', '2001-02-03 04:05:06', now(), $2, $3, '2001-03-04 05:06:07')`,
            [boundaryContractId, draftStatus, tenantId],
          );
          const contractDateQuery = (field: string, value: string) =>
            `/customers/${tenantId}/contracts?searchName=${encodeURIComponent('Граничный договор')}&${field}=${encodeURIComponent(value)}&maxResultCount=10`;
          const exactStartMatch = await api(
            contractDateQuery('searchContractStartDate', exactStartBoundary),
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(exactStartMatch.status, 200);
          assert.equal(exactStartMatch.body.totalCount, 0);
          const beforeStartMatch = await api(
            contractDateQuery('searchContractStartDate', '2001-02-03T04:05:05.000Z'),
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(beforeStartMatch.body.totalCount, 1);
          const exactFinishMatch = await api(
            contractDateQuery('searchContractFinishDate', exactFinishBoundary),
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(exactFinishMatch.status, 200);
          assert.equal(exactFinishMatch.body.totalCount, 0);
          const afterFinishMatch = await api(
            contractDateQuery('searchContractFinishDate', '2001-03-04T05:06:08.000Z'),
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(afterFinishMatch.body.totalCount, 1);
          await db.query('DELETE FROM public."Contracts" WHERE "Id"=$1', [
            boundaryContractId,
          ]);

          const sortInProgressStatus = (
            await db.query<{ Id: string }>(
              'SELECT "Id" FROM public."ContractStatuses" WHERE "TenantId"=$1 AND "Code"=\'in progress\'',
              [tenantId],
            )
          ).rows[0]!.Id;
          const originalSecondContractStatus = await db.query<{ StatusId: string }>(
            'SELECT "StatusId" FROM public."Contracts" WHERE "Id"=$1',
            [contractIds[1]],
          );
          await db.query('UPDATE public."Contracts" SET "StatusId"=$1 WHERE "Id"=$2', [
            sortInProgressStatus,
            contractIds[1],
          ]);
          for (const direction of ['asc', 'desc']) {
            const sortedCustomerContracts = await api(
              `/customers/${tenantId}/contracts?searchName=${encodeURIComponent('а')}&sorting=${encodeURIComponent(`statusTitle ${direction}`)}&maxResultCount=10`,
              'GET',
              undefined,
              adminToken,
            );
            assert.equal(
              sortedCustomerContracts.status,
              200,
              JSON.stringify(sortedCustomerContracts.body),
            );
            const expectedOrder = await db.query<{ Id: string }>(
              `SELECT c."Id" FROM public."Contracts" c
               JOIN public."ContractStatuses" s ON s."Id"=c."StatusId"
               WHERE c."TenantId"=$1 AND NOT c."IsDeleted" AND c."Name" LIKE '%а%'
               ORDER BY s."Title" ${direction.toUpperCase()}`,
              [tenantId],
            );
            assert.deepEqual(
              sortedCustomerContracts.body.items.map((item: any) => item.id),
              expectedOrder.rows.map((row) => row.Id),
            );
          }
          for (const orderField of [
            { request: 'name', sql: 'c."Name"' },
            { request: 'contractStartDate', sql: 'c."ContractStartDate"' },
            { request: 'contractFinishDate', sql: 'c."ContractFinishDate"' },
          ]) {
            for (const direction of ['asc', 'desc']) {
              const sortedCustomerContracts = await api(
                `/customers/${tenantId}/contracts?searchName=${encodeURIComponent('а')}&sorting=${encodeURIComponent(`${orderField.request} ${direction}`)}&maxResultCount=10`,
                'GET',
                undefined,
                adminToken,
              );
              assert.equal(
                sortedCustomerContracts.status,
                200,
                JSON.stringify(sortedCustomerContracts.body),
              );
              const expectedOrder = await db.query<{ Id: string }>(
                `SELECT c."Id" FROM public."Contracts" c
                 WHERE c."TenantId"=$1 AND NOT c."IsDeleted" AND c."Name" LIKE '%а%'
                 ORDER BY ${orderField.sql} ${direction.toUpperCase()}`,
                [tenantId],
              );
              assert.deepEqual(
                sortedCustomerContracts.body.items.map((item: any) => item.id),
                expectedOrder.rows.map((row) => row.Id),
              );
            }
          }
          await db.query('UPDATE public."Contracts" SET "StatusId"=$1 WHERE "Id"=$2', [
            originalSecondContractStatus.rows[0]!.StatusId,
            contractIds[1],
          ]);
          const activePackages = await api(
            `/customers/${tenantId}/service-packages`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(activePackages.status, 200);
          assert.equal(activePackages.body.length, 1);
          assert.equal(activePackages.body[0].id, servicePackageId);
          assert.equal(activePackages.body[0].name, 'Поддержка');
          assert.equal(activePackages.body[0].style, 'blue');
          assert.equal(activePackages.body[0].contractName, 'Альфа основной');
          assert.ok(new Date(activePackages.body[0].finishDate).getTime() > Date.now());
          const activeContractPackages = await api(
            `/customers/${tenantId}/contracts/${contractIds[0]}/service-packages`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(activeContractPackages.status, 200);
          assert.equal(activeContractPackages.body[0].id, servicePackageId);
          await db.query('UPDATE public."Contracts" SET "IsDeleted"=true WHERE "Id"=$1', [
            contractIds[0],
          ]);
          try {
            const softDeletedActivePackages = await api(
              `/customers/${tenantId}/service-packages`,
              'GET',
              undefined,
              adminToken,
            );
            assert.deepEqual(softDeletedActivePackages.body, []);
            const softDeletedActiveContractPackages = await api(
              `/customers/${tenantId}/contracts/${contractIds[0]}/service-packages`,
              'GET',
              undefined,
              adminToken,
            );
            assert.deepEqual(softDeletedActiveContractPackages.body, []);
          } finally {
            await db.query(
              'UPDATE public."Contracts" SET "IsDeleted"=false WHERE "Id"=$1',
              [contractIds[0]],
            );
          }
          const previousContractFinishDate = await db.query(
            'SELECT "ContractFinishDate" FROM public."Contracts" WHERE "Id"=$1',
            [contractIds[0]],
          );
          await db.query(
            `UPDATE public."Contracts" SET "ContractFinishDate"=now()-interval '1 second' WHERE "Id"=$1`,
            [contractIds[0]],
          );
          const expiredContractPackages = await api(
            `/customers/${tenantId}/contracts/${contractIds[0]}/service-packages`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(expiredContractPackages.status, 200);
          assert.deepEqual(expiredContractPackages.body, []);
          const expiredCustomerPackages = await api(
            `/customers/${tenantId}/service-packages`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(expiredCustomerPackages.status, 200);
          assert.equal(expiredCustomerPackages.body.length, 0);
          await db.query(
            'UPDATE public."Contracts" SET "ContractFinishDate"=$2 WHERE "Id"=$1',
            [contractIds[0], previousContractFinishDate.rows[0]!.ContractFinishDate],
          );

          const ticketSectionId = randomUUID();
          const constraintTypeId = randomUUID();
          const unusedConstraintTypeId = randomUUID();
          const duplicateNameConstraintTypeId = randomUUID();
          await db.query(
            'INSERT INTO public."TicketSections" ("Id", "Name") VALUES ($1, $2)',
            [ticketSectionId, 'Техподдержка'],
          );
          await db.query(
            `INSERT INTO public."ConstraintTypes" ("Id", "Name")
             VALUES ($1, 'Часы'), ($2, 'Не использовано'), ($3, 'Часы')`,
            [constraintTypeId, unusedConstraintTypeId, duplicateNameConstraintTypeId],
          );
          const existingNewStatus = await db.query(
            `SELECT "Id" FROM public."TicketStatuses" WHERE lower("Name")='new' LIMIT 1`,
          );
          const newTicketStatusId = existingNewStatus.rows[0]?.Id ?? randomUUID();
          const draftTicketStatusId = randomUUID();
          if (!existingNewStatus.rows[0]) {
            await db.query(
              `INSERT INTO public."TicketStatuses" ("Id","Name","DisplayName","IsPublic") VALUES ($1,'New','Новая заявка',true)`,
              [newTicketStatusId],
            );
          }
          await db.query(
            `INSERT INTO public."TicketStatuses" ("Id","Name","DisplayName","IsPublic") VALUES ($1,'Draft','Черновик',false)`,
            [draftTicketStatusId],
          );
          const legacyStaffTicket = await apiMultipart(
            '/tickets/legacy-create',
            {
              Subject: 'Создано старым staff-сервисом',
              Description: 'Поля должны остаться из DTO',
              TicketTypeId: ticketTypeId,
              TicketStatusId: newTicketStatusId,
              TenantId: tenantId,
              TicketSectionId: ticketSectionId,
              CreatorId: adminId,
              ContractId: contractIds[0],
              Attachments: [],
            },
            [
              { name: 'legacy-create.txt', content: 'Вложение staff-сценария' },
              { name: 'legacy-second.txt', content: 'Второе вложение staff-сценария' },
            ],
            adminToken,
          );
          assert.equal(
            legacyStaffTicket.status,
            201,
            JSON.stringify(legacyStaffTicket.body),
          );
          const legacyStaffTicketId = legacyStaffTicket.body.Id;
          assert.equal(legacyStaffTicket.body.Code, `KB-${legacyStaffTicketId}`);
          const legacyStaffTicketRow = await db.query<{
            Subject: string;
            CreatorId: string;
            TenantId: string;
            ContractId: string;
            TicketTypeId: string;
            TicketStatusId: string;
            TicketSectionId: string;
            AttachmentsCount: number;
            DueSeconds: number;
          }>(
            `SELECT "Subject","CreatorId"::text AS "CreatorId","TenantId"::text AS "TenantId","ContractId"::text AS "ContractId","TicketTypeId"::text AS "TicketTypeId","TicketStatusId"::text AS "TicketStatusId","TicketSectionId"::text AS "TicketSectionId","AttachmentsCount",extract(epoch FROM ("DueDate"-"CreationTime"))::int AS "DueSeconds" FROM public."Tickets" WHERE "Id"=$1`,
            [legacyStaffTicketId],
          );
          assert.deepEqual(legacyStaffTicketRow.rows[0], {
            Subject: 'Создано старым staff-сервисом',
            CreatorId: adminId,
            TenantId: tenantId,
            ContractId: contractIds[0],
            TicketTypeId: ticketTypeId,
            TicketStatusId: newTicketStatusId,
            TicketSectionId: ticketSectionId,
            AttachmentsCount: 2,
            DueSeconds: 216000,
          });
          const legacyStaffJsonTicket = await api(
            '/tickets/legacy-create',
            'POST',
            {
              subject: 'Создано из формы профиля клиента',
              description: '<p>HTML-описание обращения</p>',
              ticketTypeId,
              ticketStatusId: newTicketStatusId,
              tenantId,
              ticketSectionId: null,
              creatorId: adminId,
              contractId: contractIds[0],
            },
            adminToken,
          );
          assert.equal(
            legacyStaffJsonTicket.status,
            201,
            JSON.stringify(legacyStaffJsonTicket.body),
          );
          const legacyStaffJsonRow = await db.query(
            `SELECT "Subject","Description","CreatorId"::text AS "CreatorId",
                    "TenantId"::text AS "TenantId","ContractId"::text AS "ContractId",
                    "TicketTypeId"::text AS "TicketTypeId","TicketStatusId"::text AS "TicketStatusId",
                    "TicketSectionId","AttachmentsCount",
                    extract(epoch FROM ("DueDate"-"CreationTime"))::int AS "DueSeconds"
             FROM public."Tickets" WHERE "Id"=$1`,
            [legacyStaffJsonTicket.body.Id],
          );
          assert.deepEqual(legacyStaffJsonRow.rows[0], {
            Subject: 'Создано из формы профиля клиента',
            Description: '<p>HTML-описание обращения</p>',
            CreatorId: adminId,
            TenantId: tenantId,
            ContractId: contractIds[0],
            TicketTypeId: ticketTypeId,
            TicketStatusId: newTicketStatusId,
            TicketSectionId: null,
            AttachmentsCount: 0,
            DueSeconds: 216000,
          });
          const legacyStaffAttachments = await db.query<{
            Id: string;
            FileName: string;
            Title: string;
            OriginalFileName: string | null;
            StorageProvider: string | null;
            ContentType: string | null;
            CreatorId: string;
            CreationTime: Date;
          }>(
            `SELECT f."Id",f."FileName",f."Title",f."OriginalFileName",f."StorageProvider",f."ContentType",f."CreatorId",f."CreationTime" FROM public."UploadedFiles" f JOIN public."TicketAttachments" a ON a."UploadedFileId"=f."Id" WHERE a."TicketId"=$1 ORDER BY f."FileName"`,
            [legacyStaffTicketId],
          );
          assert.deepEqual(
            legacyStaffAttachments.rows.map((file) => file.FileName),
            ['legacy-create.txt', 'legacy-second.txt'],
          );
          for (const [index, attachment] of legacyStaffAttachments.rows.entries()) {
            assert.match(
              attachment.Title,
              new RegExp(
                `^${index === 0 ? 'legacy-create' : 'legacy-second'}\\.txt от \\d{2}\\.\\d{2}\\.\\d{4} \\d{2}:\\d{2}$`,
              ),
            );
            assert.equal(attachment.OriginalFileName, null);
            assert.equal(attachment.StorageProvider, null);
            assert.equal(attachment.ContentType, 'text/plain');
            // ABP audit CreatorId comes from the authenticated uploader, not the
            // ticket CreatorId supplied by the legacy staff DTO.
            assert.equal(attachment.CreatorId, hostAdminId);
            assert.ok(attachment.CreationTime.getFullYear() > 2000);
            assert.ok(
              [...storedObjects.keys()].some((key) =>
                key.endsWith(`/tenants/${tenantId}/${attachment.Id}`),
              ),
            );
          }
          const publishedWithFile = await apiMultipart(
            '/tickets',
            {
              subject: 'Создано через Nest',
              description: 'Публичная заявка',
              ticketTypeId,
              ticketSectionId,
              draft: false,
            },
            [{ name: 'initial.txt', content: 'Исходное вложение' }],
            tenantTicketToken,
          );
          assert.equal(
            publishedWithFile.status,
            201,
            JSON.stringify(publishedWithFile.body),
          );
          const createdTicketId = publishedWithFile.body.Id;
          const createdTicket = await db.query(
            `SELECT "TicketStatusId","ContractId","TenantId","CustomerUserProfileId" FROM public."Tickets" WHERE "Id"=$1`,
            [createdTicketId],
          );
          assert.equal(createdTicket.rows[0]!.TicketStatusId, newTicketStatusId);
          assert.equal(createdTicket.rows[0]!.TenantId, tenantId);
          assert.equal(createdTicket.rows[0]!.ContractId, contractIds[1]);
          assert.ok(createdTicket.rows[0]!.CustomerUserProfileId);
          const portalAfterPublishedTicket = await api(
            '/portal',
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(portalAfterPublishedTicket.status, 200);
          assert.ok(
            portalAfterPublishedTicket.body.tickets.some(
              (ticket: { id: string; specialist: string }) =>
                ticket.id === String(createdTicketId) &&
                ticket.specialist === 'Не назначен',
            ),
            'A new public client ticket remains visible before a specialist is assigned.',
          );
          const initialAttachment = await db.query(
            `SELECT f."Id",f."FileName" FROM public."UploadedFiles" f JOIN public."TicketAttachments" a ON a."UploadedFileId"=f."Id" WHERE a."TicketId"=$1`,
            [createdTicketId],
          );
          assert.equal(initialAttachment.rows[0]!.FileName, 'initial.txt');
          assert.ok(
            [...storedObjects.keys()].some((key) =>
              key.includes(`/tenants/${tenantId}/${initialAttachment.rows[0]!.Id}`),
            ),
          );
          const createdCounts = await db.query(
            `SELECT (SELECT "Count" FROM public."ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1 AND "TicketTypeId"=$2 AND "Year"=extract(year from now())::int AND "Month"=extract(month from now())::int) AS type_count,
                    (SELECT "Count" FROM public."ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=$1 AND "TicketSectionId"=$3 AND "Year"=extract(year from now())::int AND "Month"=extract(month from now())::int) AS section_count`,
            [contractIds[1], ticketTypeId, ticketSectionId],
          );
          assert.equal(createdCounts.rows[0]!.type_count, 1);
          assert.equal(createdCounts.rows[0]!.section_count, 1);

          const createdDraft = await apiMultipart(
            '/tickets',
            {
              subject: 'Черновик через Nest',
              description: 'Не опубликован',
              ticketTypeId,
              ticketSectionId,
              draft: true,
            },
            [{ name: 'draft-old.txt', content: 'Заменить файл' }],
            tenantTicketToken,
          );
          assert.equal(createdDraft.status, 201, JSON.stringify(createdDraft.body));
          const draftId = createdDraft.body.Id;
          const createdDraftStatus = await db.query(
            `SELECT s."Name",s."IsPublic" FROM public."Tickets" t JOIN public."TicketStatuses" s ON s."Id"=t."TicketStatusId" WHERE t."Id"=$1`,
            [draftId],
          );
          assert.equal(createdDraftStatus.rows[0]!.Name, 'Draft');
          assert.equal(createdDraftStatus.rows[0]!.IsPublic, false);
          const invalidContract = await api(
            '/tickets',
            'POST',
            {
              subject: 'Договор вне организации',
              description: 'Не должен сохраниться',
              ticketTypeId,
              ticketSectionId,
              contractId: randomUUID(),
              draft: true,
            },
            tenantTicketToken,
          );
          assert.equal(invalidContract.status, 409);
          const foreignOwnerDraftEdit = await api(
            `/tickets/${draftId}/draft`,
            'POST',
            {
              subject: 'Чужой черновик',
              description: 'Нельзя редактировать',
              ticketTypeId,
              ticketSectionId,
              draft: true,
            },
            adminToken,
          );
          assert.equal(foreignOwnerDraftEdit.status, 404);
          const draftFile = await db.query(
            `SELECT f."Id" FROM public."UploadedFiles" f JOIN public."TicketAttachments" a ON a."UploadedFileId"=f."Id" WHERE a."TicketId"=$1`,
            [draftId],
          );
          const countersAfterDraft = await db.query(
            `SELECT (SELECT "Count" FROM public."ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1 AND "TicketTypeId"=$2 AND "Year"=extract(year from now())::int AND "Month"=extract(month from now())::int) AS type_count,
                    (SELECT "Count" FROM public."ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=$1 AND "TicketSectionId"=$3 AND "Year"=extract(year from now())::int AND "Month"=extract(month from now())::int) AS section_count`,
            [contractIds[1], ticketTypeId, ticketSectionId],
          );
          assert.equal(countersAfterDraft.rows[0]!.type_count, 2);
          assert.equal(countersAfterDraft.rows[0]!.section_count, 2);
          await db.query(`UPDATE public."Tickets" SET "ContractId"=NULL WHERE "Id"=$1`, [
            draftId,
          ]);
          const publishedDraft = await apiMultipart(
            `/tickets/${draftId}/draft`,
            {
              subject: 'Опубликованный черновик',
              description: 'Теперь отправлен',
              ticketTypeId,
              ticketSectionId,
              // The legacy edit page posts the Draft status, but the service
              // always publishes an existing draft as New.
              draft: true,
            },
            [{ name: 'draft-new.txt', content: 'Новое вложение' }],
            tenantTicketToken,
          );
          assert.equal(publishedDraft.status, 201, JSON.stringify(publishedDraft.body));
          const publishedDraftRow = await db.query(
            `SELECT t."TicketStatusId",s."Name" AS "StatusName",t."AttachmentsCount",t."ContractId" FROM public."Tickets" t JOIN public."TicketStatuses" s ON s."Id"=t."TicketStatusId" WHERE t."Id"=$1`,
            [draftId],
          );
          assert.equal(publishedDraftRow.rows[0]!.TicketStatusId, newTicketStatusId);
          assert.equal(publishedDraftRow.rows[0]!.StatusName, 'New');
          assert.equal(publishedDraftRow.rows[0]!.AttachmentsCount, 2);
          assert.equal(publishedDraftRow.rows[0]!.ContractId, contractIds[1]);
          const countersAfterPublish = await db.query(
            `SELECT "Count" FROM public."ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1 AND "TicketTypeId"=$2 AND "Year"=extract(year from now())::int AND "Month"=extract(month from now())::int`,
            [contractIds[1], ticketTypeId],
          );
          assert.equal(countersAfterPublish.rows[0]!.Count, 2);
          const sectionCountersAfterPublish = await db.query(
            `SELECT "Count" FROM public."ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=$1 AND "TicketSectionId"=$2 AND "Year"=extract(year from now())::int AND "Month"=extract(month from now())::int`,
            [contractIds[1], ticketSectionId],
          );
          assert.equal(sectionCountersAfterPublish.rows[0]!.Count, 2);
          const publishedDraftFiles = await db.query(
            `SELECT f."Id",f."FileName" FROM public."UploadedFiles" f JOIN public."TicketAttachments" a ON a."UploadedFileId"=f."Id" WHERE a."TicketId"=$1 ORDER BY f."FileName"`,
            [draftId],
          );
          assert.deepEqual(
            publishedDraftFiles.rows.map((row) => row.FileName),
            ['draft-new.txt', 'draft-old.txt'],
          );
          assert.equal(
            storedObjects.has(
              `/ticket-attachments/tenants/${tenantId}/${draftFile.rows[0]!.Id}`,
            ),
            true,
          );
          const publishHistory = await db.query(
            `SELECT "Description" FROM public."TicketHistory" WHERE "TicketId"=$1 AND "Type"=6`,
            [draftId],
          );
          assert.equal(
            publishHistory.rows[0]!.Description,
            'Статус заявки изменён на "Черновик"',
          );
          await db.query(
            `INSERT INTO public."ContractTicketsByTicketSectionByMonths" ("ContractId", "TicketSectionId", "Year", "Month", "Count")
             VALUES ($1, $2, 2023, 1, 3)`,
            [contractIds[0], ticketSectionId],
          );
          await db.query(
            `INSERT INTO public."ContractTicketsByTicketTypeByMonths" ("ContractId", "TicketTypeId", "Year", "Month", "Count")
             VALUES ($1, $2, 2023, 1, 4)`,
            [contractIds[0], ticketTypeId],
          );
          await db.query(
            `INSERT INTO public."ContractConstraintsByMonths" ("ContractId", "ConstraintTypeId", "Year", "Month", "MaxCount", "Sum")
             VALUES ($1, $2, 2023, 1, 10, 4)`,
            [contractIds[0], constraintTypeId],
          );
          const customerStatistics = await api(
            `/customers/${tenantId}/statistics`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(customerStatistics.status, 200);
          const currentLocalMonth = new Date();
          assert.equal(customerStatistics.body[0]?.year, currentLocalMonth.getFullYear());
          assert.equal(
            customerStatistics.body[0]?.month,
            currentLocalMonth.getMonth() + 1,
          );
          assert.equal(
            customerStatistics.body.at(-1)?.year,
            2023,
            'Statistics start at January 2023.',
          );
          assert.equal(customerStatistics.body.at(-1)?.month, 1);
          assert.equal(
            customerStatistics.body.length,
            (currentLocalMonth.getFullYear() - 2023) * 12 +
              currentLocalMonth.getMonth() +
              1,
            'The month range includes January 2023 and the current month exactly once.',
          );
          const january = customerStatistics.body.find(
            (item: any) => item.year === 2023 && item.month === 1,
          );
          assert.deepEqual(january.ticketSectionsByMonths, [
            { count: 3, name: 'Техподдержка' },
          ]);
          assert.deepEqual(january.ticketTypesByMonths, [
            { count: 4, name: 'Тестовый тип' },
          ]);
          assert.deepEqual(
            january.constraintsByMonths.find((item: any) => item.name === 'Часы'),
            { maxCount: 10, sum: 4, name: 'Часы' },
          );
          assert.equal(
            january.constraintsByMonths.filter((item: any) => item.name === 'Часы')
              .length,
            1,
            'Constraints with duplicate names are unioned by display name, preserving the populated row.',
          );
          assert.deepEqual(
            january.constraintsByMonths.find(
              (item: any) => item.name === 'Не использовано',
            ),
            { maxCount: 0, sum: 0, name: 'Не использовано' },
          );
          const statisticsReport = await rawApi(
            `/reports/statistics?TenantId=${tenantId}&StartPeriod=2099-01-01&EndPeriod=2099-02-01`,
            adminToken,
          );
          assert.equal(statisticsReport.status, 200);
          const statisticsWorkbook = new ExcelJS.Workbook();
          const statisticsBytes = Buffer.from(await statisticsReport.arrayBuffer());
          await statisticsWorkbook.xlsx.load(
            statisticsBytes as unknown as Parameters<
              typeof statisticsWorkbook.xlsx.load
            >[0],
          );
          const statisticsSheet = statisticsWorkbook.worksheets[0]!;
          assert.deepEqual(
            Array.from(
              { length: 7 },
              (_, index) => statisticsSheet.getCell(1, index + 1).text,
            ),
            [
              'Раздел Название',
              'Раздел количество',
              'Тип Название',
              'Тип Количество',
              'Ограничение Название',
              'Ограничение Количество',
              'Дата',
            ],
          );
          const januarySectionRow = Array.from(
            { length: statisticsSheet.rowCount - 1 },
            (_, index) => index + 2,
          ).find(
            (row) =>
              statisticsSheet.getCell(row, 1).text === 'Техподдержка' &&
              statisticsSheet.getCell(row, 7).text === 'январь месяц 2023 год',
          );
          assert.ok(januarySectionRow, 'The January 2023 statistics must be exported.');
          assert.equal(
            statisticsSheet.getCell(januarySectionRow, 2).text,
            String(january.ticketSectionsByMonths[0]!.count),
          );
          const januaryTypeRow = Array.from(
            { length: statisticsSheet.rowCount - 1 },
            (_, index) => index + 2,
          ).find(
            (row) =>
              statisticsSheet.getCell(row, 3).text === 'Тестовый тип' &&
              statisticsSheet.getCell(row, 7).text === 'январь месяц 2023 год',
          );
          assert.ok(januaryTypeRow, 'The January ticket type must be exported.');
          assert.equal(
            statisticsSheet.getCell(januaryTypeRow, 4).text,
            String(january.ticketTypesByMonths[0]!.count),
          );
          for (const [name, expectedSum] of [
            ['Часы', 4],
            ['Не использовано', 0],
          ] as const) {
            const row = Array.from(
              { length: statisticsSheet.rowCount - 1 },
              (_, index) => index + 2,
            ).find(
              (index) =>
                statisticsSheet.getCell(index, 5).text === name &&
                statisticsSheet.getCell(index, 7).text === 'январь месяц 2023 год',
            );
            assert.ok(row, `The January constraint ${name} must be exported.`);
            assert.equal(statisticsSheet.getCell(row, 6).text, String(expectedSum));
          }
          const deletedContractSectionId = randomUUID();
          const deletedContractTicketTypeId = randomUUID();
          const deletedContractConstraintTypeId = randomUUID();
          await db.query(
            'INSERT INTO public."TicketSections" ("Id", "Name") VALUES ($1, $2)',
            [deletedContractSectionId, 'Только soft-deleted договор'],
          );
          await db.query(
            'INSERT INTO public."TicketTypes" ("Id", "Name") VALUES ($1, $2)',
            [deletedContractTicketTypeId, 'Только soft-deleted договор'],
          );
          await db.query(
            'INSERT INTO public."ConstraintTypes" ("Id", "Name") VALUES ($1, $2)',
            [deletedContractConstraintTypeId, 'Только soft-deleted договор'],
          );
          await db.query(
            `INSERT INTO public."ContractTicketsByTicketSectionByMonths" ("ContractId", "TicketSectionId", "Year", "Month", "Count")
             VALUES ($1, $2, 2024, 2, 101)`,
            [contractIds[1], deletedContractSectionId],
          );
          await db.query(
            `INSERT INTO public."ContractTicketsByTicketTypeByMonths" ("ContractId", "TicketTypeId", "Year", "Month", "Count")
             VALUES ($1, $2, 2024, 2, 102)`,
            [contractIds[1], deletedContractTicketTypeId],
          );
          await db.query(
            `INSERT INTO public."ContractConstraintsByMonths" ("ContractId", "ConstraintTypeId", "Year", "Month", "MaxCount", "Sum")
             VALUES ($1, $2, 2024, 2, 103, 104)`,
            [contractIds[1], deletedContractConstraintTypeId],
          );
          await db.query('UPDATE public."Contracts" SET "IsDeleted"=true WHERE "Id"=$1', [
            contractIds[1],
          ]);
          const statsWithDeletedContract = await api(
            `/customers/${tenantId}/statistics`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(statsWithDeletedContract.status, 200);
          const february = statsWithDeletedContract.body.find(
            (item: any) => item.year === 2024 && item.month === 2,
          );
          assert.deepEqual(february.ticketSectionsByMonths, []);
          assert.deepEqual(february.ticketTypesByMonths, []);
          assert.deepEqual(
            february.constraintsByMonths.find(
              (item: any) => item.name === 'Только soft-deleted договор',
            ),
            { maxCount: 0, sum: 0, name: 'Только soft-deleted договор' },
          );
          await db.query('DELETE FROM public."ConstraintTypes" WHERE "Id"=$1', [
            duplicateNameConstraintTypeId,
          ]);
          await db.query(
            'UPDATE public."Contracts" SET "IsDeleted"=false WHERE "Id"=$1',
            [contractIds[1]],
          );
          await db.query(
            'DELETE FROM public."ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=$1 AND "TicketSectionId"=$2 AND "Year"=2024 AND "Month"=2',
            [contractIds[1], deletedContractSectionId],
          );
          await db.query(
            'DELETE FROM public."ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1 AND "TicketTypeId"=$2 AND "Year"=2024 AND "Month"=2',
            [contractIds[1], deletedContractTicketTypeId],
          );
          await db.query(
            'DELETE FROM public."ContractConstraintsByMonths" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 AND "Year"=2024 AND "Month"=2',
            [contractIds[1], deletedContractConstraintTypeId],
          );
          await db.query('DELETE FROM public."TicketSections" WHERE "Id"=$1', [
            deletedContractSectionId,
          ]);
          await db.query('DELETE FROM public."TicketTypes" WHERE "Id"=$1', [
            deletedContractTicketTypeId,
          ]);
          await db.query('DELETE FROM public."ConstraintTypes" WHERE "Id"=$1', [
            deletedContractConstraintTypeId,
          ]);
          const contractStatistics = await api(
            `/customers/${tenantId}/contracts/${contractIds[0]}/statistics/constraints`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(contractStatistics.status, 200);
          assert.deepEqual(contractStatistics.body, [
            {
              year: 2023,
              month: 1,
              constraintsByMonths: [{ maxCount: 10, sum: 4, name: 'Часы' }],
            },
          ]);
          const contractPage = await api(
            `/customers/${tenantId}/contracts?maxResultCount=1&sorting=${encodeURIComponent('creationTime desc')}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(contractPage.body.totalCount, 2);
          assert.equal(contractPage.body.items.length, 1);
          const softDeletedContractId = randomUUID();
          await db.query(
            `INSERT INTO public."Contracts" ("Id", "Name", "ContractStartDate", "CreationTime", "StatusId", "TenantId", "ContractFinishDate", "IsDeleted")
             VALUES ($1, 'Архивный договор', now(), now(), $2, $3, now(), true)`,
            [softDeletedContractId, draftStatus, tenantId],
          );
          const archivedContractSearch = await api(
            `/customers/${tenantId}/contracts?searchName=${encodeURIComponent('Архивный')}&maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(archivedContractSearch.status, 200);
          assert.equal(archivedContractSearch.body.totalCount, 0);
          assert.deepEqual(archivedContractSearch.body.items, []);
          await db.query('DELETE FROM public."Contracts" WHERE "Id"=$1', [
            softDeletedContractId,
          ]);

          const contractCollection = await api(
            `/contracts?tenantId=${tenantId}&searchName=${encodeURIComponent('Альфа')}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            contractCollection.status,
            200,
            JSON.stringify(contractCollection.body),
          );
          assert.equal(contractCollection.body.totalCount, 1);
          assert.equal(contractCollection.body.items[0].id, contractIds[0]);
          assert.equal(contractCollection.body.items[0].statusTitle, 'Черновик');
          const contractDetail = await api(
            `/contracts/${contractIds[0]}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(contractDetail.status, 200, JSON.stringify(contractDetail.body));
          assert.deepEqual(contractDetail.body.tags, []);
          assert.deepEqual(contractDetail.body.settings, []);
          const statusCatalog = await api(
            `/catalogs/contract-statuses?tenantId=${tenantId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(statusCatalog.status, 200);
          assert.equal(
            statusCatalog.body.find((item: any) => item.code === 'draft').title,
            'Черновик',
          );
          const packageCatalog = await api(
            '/catalogs/service-packages',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(packageCatalog.status, 200);
          assert.ok(
            packageCatalog.body.some((item: any) => item.id === servicePackageId),
          );

          const savedLimit = await api(
            `/contracts/${contractIds[0]}/limits`,
            'POST',
            { constraintTypeId, max: 12 },
            adminToken,
          );
          assert.equal(savedLimit.status, 201, JSON.stringify(savedLimit.body));
          assert.equal(savedLimit.body.max, 12);
          assert.equal(
            (
              await db.query(
                'SELECT "Max" FROM public."ContractSettings" WHERE "ContractId" = $1 AND "ConstraintTypeId" = $2',
                [contractIds[0], constraintTypeId],
              )
            ).rows[0]!.Max,
            12,
          );

          const newContract = await api(
            '/contracts',
            'POST',
            {
              name: 'Проверочный договор',
              contractPayer: 'Проверочный плательщик',
              creationTime: '2018-05-06T00:00:00.000Z',
              tenantId,
              statusId: draftStatus,
              contractStartDate: new Date(Date.now() - 86400000).toISOString(),
              contractFinishDate: new Date(Date.now() + 86400000).toISOString(),
            },
            adminToken,
          );
          assert.equal(newContract.status, 201, JSON.stringify(newContract.body));
          assert.equal(newContract.body.contractPayer, 'Проверочный плательщик');
          assert.equal(
            new Date(newContract.body.creationTime).toLocaleDateString('ru-RU', {
              timeZone: 'Europe/Moscow',
            }),
            '06.05.2018',
          );
          const createdContractFields = await db.query(
            'SELECT "CreationTime", "ContractPayer" FROM public."Contracts" WHERE "Id"=$1',
            [newContract.body.id],
          );
          assert.equal(
            createdContractFields.rows[0]!.ContractPayer,
            'Проверочный плательщик',
          );
          assert.equal(
            new Date(createdContractFields.rows[0]!.CreationTime).toLocaleDateString(
              'ru-RU',
              {
                timeZone: 'Europe/Moscow',
              },
            ),
            '06.05.2018',
          );
          const deletionStatsTypeId = randomUUID();
          const deletionStatsSectionId = randomUUID();
          const deletionStatsTicketTypeId = randomUUID();
          await db.query(
            'INSERT INTO public."ConstraintTypes" ("Id","Name") VALUES ($1,$2)',
            [deletionStatsTypeId, 'Архивная статистика'],
          );
          await db.query(
            'INSERT INTO public."TicketSections" ("Id","Name") VALUES ($1,$2)',
            [deletionStatsSectionId, 'Архивная статистика'],
          );
          await db.query(
            'INSERT INTO public."TicketTypes" ("Id","Name") VALUES ($1,$2)',
            [deletionStatsTicketTypeId, 'Архивная статистика'],
          );
          await db.query(
            `INSERT INTO public."ContractConstraintsByMonths" ("ContractId","ConstraintTypeId","Year","Month","MaxCount","Sum") VALUES ($1,$2,2023,1,7,3)`,
            [newContract.body.id, deletionStatsTypeId],
          );
          await db.query(
            `INSERT INTO public."ContractTicketsByTicketSectionByMonths" ("ContractId","TicketSectionId","Year","Month","Count") VALUES ($1,$2,2023,1,2)`,
            [newContract.body.id, deletionStatsSectionId],
          );
          await db.query(
            `INSERT INTO public."ContractTicketsByTicketTypeByMonths" ("ContractId","TicketTypeId","Year","Month","Count") VALUES ($1,$2,2023,1,4)`,
            [newContract.body.id, deletionStatsTicketTypeId],
          );
          const changedContract = await api(
            `/contracts/${newContract.body.id}`,
            'PUT',
            {
              name: 'Проверочный договор изменён',
              contractPayer: 'Проверочный плательщик',
              tenantId,
              statusId: draftStatus,
              contractStartDate: new Date(Date.now() - 86400000).toISOString(),
              contractFinishDate: new Date(Date.now() + 86400000).toISOString(),
            },
            adminToken,
          );
          assert.equal(changedContract.status, 200, JSON.stringify(changedContract.body));
          assert.equal(changedContract.body.name, 'Проверочный договор изменён');
          assert.equal(changedContract.body.contractPayer, 'Проверочный плательщик');
          assert.equal(
            new Date(changedContract.body.creationTime).toLocaleDateString('ru-RU', {
              timeZone: 'Europe/Moscow',
            }),
            '06.05.2018',
          );
          const linkedPayer = await api(`/contracts/${newContract.body.id}`, 'PUT', {
            name: changedContract.body.name,
            tenantId,
            statusId: draftStatus,
            contractStartDate: new Date(Date.now() - 86400000).toISOString(),
            contractFinishDate: new Date(Date.now() + 86400000).toISOString(),
            payerOrganizationId: tenantId,
          }, adminToken);
          assert.equal(linkedPayer.status, 200, JSON.stringify(linkedPayer.body));
          assert.equal(linkedPayer.body.payerOrganizationId, tenantId);
          const payerContracts = await api(`/customers/${tenantId}/contracts?maxResultCount=100`, 'GET', undefined, adminToken);
          assert.equal(payerContracts.status, 200, JSON.stringify(payerContracts.body));
          assert.equal(
            payerContracts.body.items.find((contract: any) => contract.id === newContract.body.id)?.payerOrganizationId,
            tenantId,
          );
          const deletedContract = await api(
            `/contracts/${newContract.body.id}`,
            'DELETE',
            undefined,
            adminToken,
          );
          assert.equal(deletedContract.status, 200, JSON.stringify(deletedContract.body));
          assert.equal(
            (
              await db.query(
                'SELECT "IsDeleted" FROM public."Contracts" WHERE "Id" = $1',
                [newContract.body.id],
              )
            ).rows[0]!.IsDeleted,
            true,
          );
          const retainedContractStatistics = await db.query(
            `SELECT
              (SELECT "Sum" FROM public."ContractConstraintsByMonths" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 AND "Year"=2023 AND "Month"=1) AS spent,
              (SELECT "Count" FROM public."ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=$1 AND "TicketSectionId"=$3 AND "Year"=2023 AND "Month"=1) AS sections,
              (SELECT "Count" FROM public."ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1 AND "TicketTypeId"=$4 AND "Year"=2023 AND "Month"=1) AS types`,
            [
              newContract.body.id,
              deletionStatsTypeId,
              deletionStatsSectionId,
              deletionStatsTicketTypeId,
            ],
          );
          assert.deepEqual(retainedContractStatistics.rows[0], {
            spent: 3,
            sections: 2,
            types: 4,
          });
          await db.query(
            'DELETE FROM public."ContractConstraintsByMonths" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2',
            [newContract.body.id, deletionStatsTypeId],
          );
          await db.query(
            'DELETE FROM public."ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=$1 AND "TicketSectionId"=$2',
            [newContract.body.id, deletionStatsSectionId],
          );
          await db.query(
            'DELETE FROM public."ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1 AND "TicketTypeId"=$2',
            [newContract.body.id, deletionStatsTicketTypeId],
          );
          await db.query('DELETE FROM public."ConstraintTypes" WHERE "Id"=$1', [
            deletionStatsTypeId,
          ]);
          await db.query('DELETE FROM public."TicketSections" WHERE "Id"=$1', [
            deletionStatsSectionId,
          ]);
          await db.query('DELETE FROM public."TicketTypes" WHERE "Id"=$1', [
            deletionStatsTicketTypeId,
          ]);

          const createdStatus = await api(
            '/contract-statuses',
            'POST',
            { tenantId, title: 'Проверочный статус', code: 'test-contract-status' },
            adminToken,
          );
          assert.equal(createdStatus.status, 201, JSON.stringify(createdStatus.body));
          const listedStatuses = await api(
            '/contract-statuses?skipCount=0&maxResultCount=1000&sorting=title%20asc',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(listedStatuses.status, 200, JSON.stringify(listedStatuses.body));
          const persistedStatuses = await db.query<{ Title: string }>(
            'SELECT "Title" FROM public."ContractStatuses" ORDER BY "Title" ASC',
          );
          assert.equal(listedStatuses.body.totalCount, persistedStatuses.rowCount);
          assert.deepEqual(
            listedStatuses.body.items.map((status: { title: string }) => status.title),
            persistedStatuses.rows.map((status) => status.Title),
          );
          assert.equal(
            (
              await api(
                `/contract-statuses/by-code/test-contract-status`,
                'GET',
                undefined,
                adminToken,
              )
            ).body.id,
            createdStatus.body.id,
          );
          const changedStatus = await api(
            `/contract-statuses/${createdStatus.body.id}`,
            'PUT',
            {
              tenantId,
              title: 'Проверочный статус изменён',
              code: 'test-contract-status',
            },
            adminToken,
          );
          assert.equal(changedStatus.status, 200);
          assert.equal(changedStatus.body.title, 'Проверочный статус изменён');
          assert.equal(
            (
              await api(
                `/contract-statuses/${createdStatus.body.id}`,
                'DELETE',
                undefined,
                adminToken,
              )
            ).status,
            200,
          );

          const managedPackage = await api(
            '/service-packages',
            'POST',
            { name: 'Проверочный пакет', style: 'teal' },
            adminToken,
          );
          assert.equal(managedPackage.status, 201, JSON.stringify(managedPackage.body));
          const changedPackage = await api(
            `/service-packages/${managedPackage.body.id}`,
            'PUT',
            { name: 'Проверочный пакет изменён', style: 'green' },
            adminToken,
          );
          assert.equal(changedPackage.status, 200);
          assert.equal(changedPackage.body.style, 'green');
          assert.equal(
            (
              await api(
                `/service-packages/${managedPackage.body.id}`,
                'DELETE',
                undefined,
                adminToken,
              )
            ).status,
            200,
          );

          const sectionManagementCatalog = await api(
            '/ticket-sections/management',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(sectionManagementCatalog.status, 200);
          const unauthorizedSectionId = randomUUID();
          const deniedSectionManagementCatalog = await api(
            '/ticket-sections/management',
            'GET',
            undefined,
            tenantTicketToken,
          );
          assert.equal(deniedSectionManagementCatalog.status, 403);
          assert.equal(
            (
              await api(
                `/ticket-sections/${unauthorizedSectionId}`,
                'GET',
                undefined,
                tenantTicketToken,
              )
            ).status,
            403,
          );
          const sectionCountBeforeDeniedCreate = await db.query(
            'SELECT count(*)::integer AS count FROM public."TicketSections"',
          );
          assert.equal(
            (
              await api(
                '/ticket-sections',
                'POST',
                { name: 'Недоступный раздел' },
                tenantTicketToken,
              )
            ).status,
            403,
          );
          assert.equal(
            (
              await api(
                `/ticket-sections/${unauthorizedSectionId}`,
                'PUT',
                { name: 'Недоступный раздел' },
                tenantTicketToken,
              )
            ).status,
            403,
          );
          assert.equal(
            (
              await api(
                `/ticket-sections/${unauthorizedSectionId}`,
                'DELETE',
                undefined,
                tenantTicketToken,
              )
            ).status,
            403,
          );
          const sectionCountAfterDeniedCreate = await db.query(
            'SELECT count(*)::integer AS count FROM public."TicketSections"',
          );
          assert.equal(
            sectionCountAfterDeniedCreate.rows[0]!.count,
            sectionCountBeforeDeniedCreate.rows[0]!.count,
            'Denied CRUD calls must not create ticket sections.',
          );
          const managedSection = await api(
            '/ticket-sections',
            'POST',
            { name: 'Проверочный раздел' },
            adminToken,
          );
          assert.equal(managedSection.status, 201, JSON.stringify(managedSection.body));
          const sectionList = await api('/ticket-sections', 'GET', undefined, adminToken);
          assert.equal(sectionList.status, 200);
          assert.ok(Array.isArray(sectionList.body));
          assert.ok(
            sectionList.body.some(
              (section: { Id: string }) => section.Id === managedSection.body.Id,
            ),
          );
          const spacedSection = await api(
            '/ticket-sections',
            'POST',
            { name: '  Раздел с сохранёнными пробелами  ' },
            adminToken,
          );
          assert.equal(spacedSection.status, 201);
          assert.equal(spacedSection.body.Name, '  Раздел с сохранёнными пробелами  ');
          const nullableSection = await api(
            '/ticket-sections',
            'POST',
            { name: null },
            adminToken,
          );
          assert.equal(nullableSection.status, 201);
          assert.equal(nullableSection.body.Name, null);
          const updatedManagedSection = await api(
            `/ticket-sections/${managedSection.body.Id}`,
            'PUT',
            { name: '  Проверочный раздел изменён  ' },
            adminToken,
          );
          assert.equal(updatedManagedSection.status, 200);
          assert.equal(updatedManagedSection.body.Name, '  Проверочный раздел изменён  ');
          for (const sectionId of [spacedSection.body.Id, nullableSection.body.Id]) {
            assert.equal(
              (
                await api(
                  `/ticket-sections/${sectionId}`,
                  'DELETE',
                  undefined,
                  adminToken,
                )
              ).status,
              200,
            );
          }
          const sectionSort = encodeURIComponent('Name asc,Id asc');
          const sectionPage = await api(
            `/ticket-sections/management?skipCount=0&maxResultCount=1000&sorting=${sectionSort}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(sectionPage.status, 200, JSON.stringify(sectionPage.body));
          const expectedSectionRows = await db.query(
            'SELECT "Id", "Name" FROM public."TicketSections" ORDER BY "Name" ASC, "Id" ASC',
          );
          assert.equal(sectionPage.body.totalCount, expectedSectionRows.rows.length);
          assert.deepEqual(
            sectionPage.body.items,
            expectedSectionRows.rows.map((row) => ({ Id: row.Id, Name: row.Name })),
          );
          const sectionSecondPage = await api(
            `/ticket-sections/management?skipCount=1&maxResultCount=1&sorting=${sectionSort}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            sectionSecondPage.body.totalCount,
            expectedSectionRows.rows.length,
          );
          assert.deepEqual(sectionSecondPage.body.items, [
            {
              Id: expectedSectionRows.rows[1]!.Id,
              Name: expectedSectionRows.rows[1]!.Name,
            },
          ]);
          assert.equal(
            (
              await api(
                `/ticket-sections/${managedSection.body.Id}`,
                'DELETE',
                undefined,
                adminToken,
              )
            ).status,
            200,
          );

          const linkedPackage = await api(
            '/service-packages',
            'POST',
            { name: 'Пакет с датами' },
            adminToken,
          );
          assert.equal(linkedPackage.status, 201);
          const packageStart = new Date(Date.now() - 3 * 86400000).toISOString();
          const packageFinish = new Date(Date.now() + 3 * 86400000).toISOString();
          const firstContractDates = (
            await db.query(
              `SELECT to_char("ContractStartDate", 'YYYY-MM-DD HH24:MI:SS.MS') AS "ContractStartDate",
                    to_char("ContractFinishDate", 'YYYY-MM-DD HH24:MI:SS.MS') AS "ContractFinishDate"
             FROM public."Contracts" WHERE "Id"=$1`,
              [contractIds[0]],
            )
          ).rows[0]!;
          assert.equal(
            (
              await api(
                `/contracts/${contractIds[0]}/service-packages`,
                'POST',
                {
                  servicePackageId: linkedPackage.body.id,
                  contractStartDate: packageStart,
                  contractFinishDate: packageFinish,
                },
                adminToken,
              )
            ).status,
            201,
          );
          const linkedPackageDates = (
            await db.query(
              `SELECT to_char("ContractStartDate", 'YYYY-MM-DD HH24:MI:SS.MS') AS "ContractStartDate",
                    to_char("ContractFinishDate", 'YYYY-MM-DD HH24:MI:SS.MS') AS "ContractFinishDate"
             FROM public."ContractServicePackages" WHERE "ContractId" = $1 AND "ServicePackageId" = $2`,
              [contractIds[0], linkedPackage.body.id],
            )
          ).rows[0]!;
          assert.equal(
            linkedPackageDates.ContractStartDate,
            firstContractDates.ContractStartDate,
          );
          assert.equal(
            linkedPackageDates.ContractFinishDate,
            firstContractDates.ContractFinishDate,
          );
          const linkedContractPackageProjection = await db.query<{
            ServicePackagesData: Array<{
              Name: string;
              ContractStartDate: string;
            }> | null;
          }>(
            'SELECT "ServicePackagesData"::jsonb AS "ServicePackagesData" FROM public."Contracts" WHERE "Id"=$1',
            [contractIds[0]],
          );
          const linkedTenantPackageProjection = await db.query<{
            ServicePackagesData: Array<{ Name: string }> | null;
          }>(
            'SELECT "ServicePackagesData"::jsonb AS "ServicePackagesData" FROM public."TenantProfiles" WHERE "Id"=$1',
            [tenantId],
          );
          assert.ok(
            linkedContractPackageProjection.rows[0]?.ServicePackagesData?.some(
              (item) => item.Name === linkedPackage.body.name,
            ),
            'Package insertion refreshes the contract denormalized projection.',
          );
          assert.ok(
            linkedTenantPackageProjection.rows[0]?.ServicePackagesData?.some(
              (item) => item.Name === linkedPackage.body.name,
            ),
            'Package insertion refreshes the tenant denormalized projection.',
          );
          const packageReplacementContractDates = (
            await db.query(
              `SELECT to_char("ContractStartDate", 'YYYY-MM-DD HH24:MI:SS.MS') AS "ContractStartDate",
                    to_char("ContractFinishDate", 'YYYY-MM-DD HH24:MI:SS.MS') AS "ContractFinishDate"
             FROM public."Contracts" WHERE "Id"=$1`,
              [contractIds[1]],
            )
          ).rows[0]!;
          const legacyReversedPackageDates = await api(
            `/contracts/${contractIds[1]}/service-packages`,
            'POST',
            {
              servicePackageId,
              contractStartDate: packageFinish,
              contractFinishDate: packageStart,
            },
            adminToken,
          );
          assert.equal(
            legacyReversedPackageDates.status,
            201,
            JSON.stringify(legacyReversedPackageDates.body),
          );
          const storedReversedPackageDates = await db.query(
            `SELECT to_char("ContractStartDate", 'YYYY-MM-DD HH24:MI:SS.MS') AS "ContractStartDate",
                    to_char("ContractFinishDate", 'YYYY-MM-DD HH24:MI:SS.MS') AS "ContractFinishDate"
             FROM public."ContractServicePackages" WHERE "ContractId"=$1 AND "ServicePackageId"=$2`,
            [contractIds[1], servicePackageId],
          );
          assert.equal(
            storedReversedPackageDates.rows[0]?.ContractStartDate,
            packageReplacementContractDates.ContractStartDate,
          );
          assert.equal(
            storedReversedPackageDates.rows[0]?.ContractFinishDate,
            packageReplacementContractDates.ContractFinishDate,
          );
          const initialContractPackage = await api(
            `/contracts/${contractIds[1]}/service-package`,
            'PUT',
            { servicePackageId },
            adminToken,
          );
          assert.equal(initialContractPackage.status, 200);
          const nullContractPackage = await api(
            `/contracts/${contractIds[1]}/service-package`,
            'PUT',
            { servicePackageId: null },
            adminToken,
          );
          assert.equal(nullContractPackage.status, 200);
          const missingContractId = randomUUID();
          const missingContractPackage = await api(
            `/contracts/${missingContractId}/service-package`,
            'PUT',
            { servicePackageId },
            adminToken,
          );
          assert.equal(missingContractPackage.status, 200);
          const missingContractPackageLinks = await db.query<{ count: number }>(
            'SELECT count(*)::int AS count FROM public."ContractServicePackages" WHERE "ContractId"=$1',
            [missingContractId],
          );
          assert.equal(missingContractPackageLinks.rows[0]?.count, 0);
          const invalidContractPackage = await api(
            `/contracts/${contractIds[1]}/service-package`,
            'PUT',
            { servicePackageId: randomUUID() },
            adminToken,
          );
          assert.equal(invalidContractPackage.status, 404);
          const preservedContractPackage = await db.query(
            `SELECT "ServicePackageId",to_char("ContractStartDate", 'YYYY-MM-DD HH24:MI:SS.MS') AS "ContractStartDate",
                    to_char("ContractFinishDate", 'YYYY-MM-DD HH24:MI:SS.MS') AS "ContractFinishDate"
             FROM public."ContractServicePackages" WHERE "ContractId"=$1`,
            [contractIds[1]],
          );
          assert.deepEqual(preservedContractPackage.rows, [
            {
              ServicePackageId: servicePackageId,
              ...packageReplacementContractDates,
            },
          ]);
          const replacedContractPackage = await api(
            `/contracts/${contractIds[1]}/service-package`,
            'PUT',
            { servicePackageId: linkedPackage.body.id },
            adminToken,
          );
          assert.equal(replacedContractPackage.status, 200);
          const replacedContractPackageRows = await db.query(
            `SELECT "ServicePackageId",to_char("ContractStartDate", 'YYYY-MM-DD HH24:MI:SS.MS') AS "ContractStartDate",
                    to_char("ContractFinishDate", 'YYYY-MM-DD HH24:MI:SS.MS') AS "ContractFinishDate"
             FROM public."ContractServicePackages" WHERE "ContractId"=$1`,
            [contractIds[1]],
          );
          assert.deepEqual(replacedContractPackageRows.rows, [
            {
              ServicePackageId: linkedPackage.body.id,
              ...packageReplacementContractDates,
            },
          ]);
          const replacedContractPackageProjection = await db.query<{
            ServicePackagesData: Array<{ Name: string }> | null;
          }>(
            'SELECT "ServicePackagesData"::jsonb AS "ServicePackagesData" FROM public."Contracts" WHERE "Id"=$1',
            [contractIds[1]],
          );
          assert.ok(
            replacedContractPackageProjection.rows[0]?.ServicePackagesData?.some(
              (item) => item.Name === linkedPackage.body.name,
            ),
            'Package replacement refreshes the contract denormalized projection.',
          );
          assert.equal(
            (
              await api(
                `/contracts/${contractIds[1]}/service-packages/${linkedPackage.body.id}`,
                'DELETE',
                undefined,
                adminToken,
              )
            ).status,
            200,
          );
          const tenantPackages = await api(
            `/contracts/tenants/${tenantId}/service-packages`,
            'GET',
            undefined,
            adminToken,
          );
          assert.ok(
            tenantPackages.body.some((item: any) => item.id === servicePackageId),
          );
          assert.ok(
            tenantPackages.body.some((item: any) => item.id === linkedPackage.body.id),
          );
          await db.query(`UPDATE public."Contracts" SET "IsDeleted"=true WHERE "Id"=$1`, [
            contractIds[0],
          ]);
          try {
            const softDeletedContractPackages = await api(
              `/contracts/tenants/${tenantId}/service-packages`,
              'GET',
              undefined,
              adminToken,
            );
            assert.ok(
              !softDeletedContractPackages.body.some(
                (item: any) => item.id === linkedPackage.body.id,
              ),
              'ABP soft-delete filtering excludes links on deleted contracts.',
            );
            const softDeletedContractInactivePackages = await api(
              `/contracts/tenants/${tenantId}/inactive-service-packages`,
              'GET',
              undefined,
              adminToken,
            );
            assert.ok(
              softDeletedContractInactivePackages.body.some(
                (item: any) => item.id === linkedPackage.body.id,
              ),
              'A package linked only to a soft-deleted contract is inactive.',
            );
          } finally {
            await db.query(
              `UPDATE public."Contracts" SET "IsDeleted"=false WHERE "Id"=$1`,
              [contractIds[0]],
            );
          }
          const inactivePackages = await api(
            `/contracts/tenants/${tenantId}/inactive-service-packages`,
            'GET',
            undefined,
            adminToken,
          );
          assert.ok(
            !inactivePackages.body.some((item: any) => item.id === linkedPackage.body.id),
          );
          const completeSettings = await api(
            `/contracts/${contractIds[0]}/settings`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            completeSettings.body.find(
              (item: any) => item.constraintTypeId === constraintTypeId,
            ).max,
            12,
          );
          assert.equal(
            completeSettings.body.find(
              (item: any) => item.constraintTypeId === unusedConstraintTypeId,
            ).max,
            0,
          );
          assert.equal(
            (
              await api(
                `/contracts/${contractIds[0]}/service-packages/${linkedPackage.body.id}`,
                'DELETE',
                undefined,
                adminToken,
              )
            ).status,
            200,
          );
          const removedTenantPackageProjection = await db.query<{
            ServicePackagesData: Array<{ Name: string }> | null;
          }>(
            'SELECT "ServicePackagesData"::jsonb AS "ServicePackagesData" FROM public."TenantProfiles" WHERE "Id"=$1',
            [tenantId],
          );
          assert.ok(
            !removedTenantPackageProjection.rows[0]?.ServicePackagesData?.some(
              (item) => item.Name === linkedPackage.body.name,
            ),
            'Removing the final tenant link removes the package from its cached projection.',
          );
          assert.equal(
            (
              await api(
                `/service-packages/${linkedPackage.body.id}`,
                'DELETE',
                undefined,
                adminToken,
              )
            ).status,
            200,
          );

          const addedTag = await api(
            `/contracts/${contractIds[0]}/tags`,
            'POST',
            { name: 'паритетный тег' },
            adminToken,
          );
          assert.equal(addedTag.status, 201, JSON.stringify(addedTag.body));
          const contractTags = await api(
            `/contracts/${contractIds[0]}/tags`,
            'GET',
            undefined,
            adminToken,
          );
          assert.deepEqual(contractTags.body, [
            { id: addedTag.body.id, name: 'паритетный тег' },
          ]);
          const legacySubstringTagId = randomUUID();
          const legacySubstringTagName = `legacy-prefix-${randomUUID()}-suffix`;
          await db.query('INSERT INTO public."Tags" ("Id","Name") VALUES ($1,$2)', [
            legacySubstringTagId,
            legacySubstringTagName,
          ]);
          const matchedLegacyTag = await api(
            `/contracts/${contractIds[0]}/tags`,
            'POST',
            {
              name: legacySubstringTagName.slice(
                'legacy-prefix-'.length,
                -'-suffix'.length,
              ),
            },
            adminToken,
          );
          assert.equal(matchedLegacyTag.status, 201);
          assert.equal(matchedLegacyTag.body.id, legacySubstringTagId);
          const rawTagName = `  raw-${randomUUID()}  `;
          const rawTag = await api(
            `/contracts/${contractIds[1]}/tags`,
            'POST',
            { name: rawTagName },
            adminToken,
          );
          assert.equal(rawTag.status, 201);
          assert.equal(rawTag.body.name, rawTagName);
          assert.equal(
            (
              await api(
                `/contracts/${contractIds[0]}/tags/${addedTag.body.id}`,
                'DELETE',
                undefined,
                adminToken,
              )
            ).status,
            200,
          );

          const inProgressStatus = (
            await db.query(
              'SELECT "Id" FROM public."ContractStatuses" WHERE "TenantId" = $1 AND "Code" = \'in progress\'',
              [tenantId],
            )
          ).rows[0]!.Id as string;
          await db.query(
            'UPDATE public."Contracts" SET "StatusId" = $1 WHERE "Id" = $2',
            [inProgressStatus, contractIds[0]],
          );
          const activeContracts = await api(
            `/contracts/active?tenantId=${tenantId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(activeContracts.status, 200);
          assert.deepEqual(
            activeContracts.body.map((item: any) => item.id),
            [contractIds[0]],
          );
          assert.equal(
            (
              await api(
                `/contracts/active/first?tenantId=${tenantId}`,
                'GET',
                undefined,
                adminToken,
              )
            ).body.id,
            contractIds[0],
          );
          const ticketContract = await api(
            `/contracts/by-ticket/${ticketId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(ticketContract.status, 200);
          assert.equal(ticketContract.body.id, contractIds[1]);

          const client = await login(input.adminLogin, input.adminPassword, tenantId);
          assert.equal(client.status, 200);
          const clientMe = await api('/auth/me', 'GET', undefined, client.body.token);
          assert.equal(clientMe.body.id, adminId);
          assert.equal(clientMe.body.profile.firstName, 'Иван');
          assert.equal(clientMe.body.profile.lastName, 'Иванов');
          assert.equal(clientMe.body.profile.middleName, 'Иванович');
          assert.equal(
            clientMe.body.permissions.includes('CustomerManagement.Get'),
            false,
          );
          const clientStatisticsWithoutGrant = await api(
            `/customers/${tenantId}/statistics`,
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(clientStatisticsWithoutGrant.status, 403);
          const clientContractsWithoutGrant = await api(
            `/customers/${tenantId}/contracts?maxResultCount=10`,
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(clientContractsWithoutGrant.status, 403);
          const clientContractStatistics = await api(
            `/customers/${tenants[0]}/contracts/${contractIds[0]}/statistics/constraints`,
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(
            clientContractStatistics.status,
            200,
            JSON.stringify(clientContractStatistics.body),
          );
          const currentStatisticsMonth = await db.query<{
            year: number;
            month: number;
          }>(
            `SELECT extract(year FROM now())::int AS year,extract(month FROM now())::int AS month`,
          );
          assert.deepEqual(clientContractStatistics.body, [
            {
              year: currentStatisticsMonth.rows[0]!.year,
              month: currentStatisticsMonth.rows[0]!.month,
              constraintsByMonths: [{ maxCount: 12, sum: 0, name: 'Часы' }],
            },
            {
              year: 2023,
              month: 1,
              constraintsByMonths: [{ maxCount: 10, sum: 0, name: 'Часы' }],
            },
          ]);
          const missingContractStatistics = await api(
            `/customers/${tenants[0]}/contracts/${randomUUID()}/statistics/constraints`,
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(missingContractStatistics.status, 200);
          assert.deepEqual(missingContractStatistics.body, []);
          const allTenantContracts = await api(
            `/contracts/tenants/${tenantId}/all`,
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(
            allTenantContracts.status,
            200,
            JSON.stringify(allTenantContracts.body),
          );
          assert.deepEqual(
            allTenantContracts.body.map((contract: any) => contract.id).sort(),
            [...contractIds].sort(),
            'legacy unpaged list includes every non-deleted contract, regardless of active status',
          );
          assert.ok(
            allTenantContracts.body.every((contract: any) =>
              Array.isArray(contract.servicePackages),
            ),
          );
          assert.equal(
            (
              await api(
                `/contracts/tenants/${tenants[0]}/all`,
                'GET',
                undefined,
                client.body.token,
              )
            ).status,
            403,
            'tenant users cannot read another tenant contract list',
          );
          assert.equal((await api(`/contracts/tenants/${tenantId}/all`)).status, 401);
          await db.query(
            'INSERT INTO public."AbpPermissionGrants" ("Id", "TenantId", "Name", "ProviderName", "ProviderKey") VALUES ($1, $2, $3, \'U\', $4)',
            [randomUUID(), tenantId, 'Contract.Get', adminId],
          );
          assert.equal(
            (await api('/contracts', 'GET', undefined, client.body.token)).status,
            403,
            'legacy CrudContractService requires both Contract and Contract.Get',
          );
          assert.equal(
            (
              await api(
                `/contracts/${contractIds[0]}/settings`,
                'GET',
                undefined,
                client.body.token,
              )
            ).status,
            403,
            'legacy ConstraintAppService requires both Contract and Contract.Get for settings',
          );
          await db.query(
            'INSERT INTO public."AbpPermissionGrants" ("Id", "TenantId", "Name", "ProviderName", "ProviderKey") VALUES ($1, $2, $3, \'U\', $4)',
            [randomUUID(), tenantId, 'Contract', adminId],
          );
          assert.equal(
            (await api('/contracts', 'GET', undefined, client.body.token)).status,
            200,
            'the same legacy service is available when both permissions are granted',
          );
          assert.equal(
            (
              await api(
                `/contracts/${contractIds[0]}/settings`,
                'GET',
                undefined,
                client.body.token,
              )
            ).status,
            200,
          );
          assert.equal(
            (await api('/customers', 'POST', input, client.body.token)).status,
            403,
          );
          assert.equal(
            (
              await api(
                '/contracts',
                'POST',
                {
                  name: 'Недостаточно прав',
                  tenantId,
                  statusId: draftStatus,
                  contractStartDate: new Date().toISOString(),
                  contractFinishDate: new Date(Date.now() + 86400000).toISOString(),
                },
                client.body.token,
              )
            ).status,
            403,
          );
          assert.equal(
            (await api(`/customers/${tenants[0]}`, 'GET', undefined, client.body.token))
              .status,
            403,
          );
          assert.equal(
            (
              await api(
                '/customers?maxResultCount=1000',
                'GET',
                undefined,
                client.body.token,
              )
            ).status,
            403,
          );
          assert.equal(
            (
              await api(
                `/customers/${tenants[0]}/responsible-manager`,
                'PUT',
                { responsibleManagerId: null },
                client.body.token,
              )
            ).status,
            403,
            'responsible-manager assignment requires CustomerManagement.Edit',
          );

          const contractStatusesWithoutReadGrant = await api(
            `/customers/${tenantId}/contracts/statuses`,
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(contractStatusesWithoutReadGrant.status, 403);

          for (const name of ['CustomerManagement.Get', 'CustomerManagement.Edit']) {
            await db.query(
              'INSERT INTO public."AbpPermissionGrants" ("Id", "TenantId", "Name", "ProviderName", "ProviderKey") VALUES ($1, $2, $3, \'U\', $4)',
              [randomUUID(), tenantId, name, adminId],
            );
          }
          const tenantGrantedForeignStatistics = await api(
            `/customers/${tenants[0]}/statistics`,
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(
            tenantGrantedForeignStatistics.status,
            200,
            'a tenant with CustomerManagement.Get may query another TenantId after the legacy IMultiTenant filter is disabled',
          );
          const missingTenantStatistics = await api(
            `/customers/${randomUUID()}/statistics`,
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(missingTenantStatistics.status, 200);
          assert.ok(Array.isArray(missingTenantStatistics.body));
          const ownCustomerContracts = await api(
            `/customers/${tenantId}/contracts?maxResultCount=10`,
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(
            ownCustomerContracts.status,
            200,
            JSON.stringify(ownCustomerContracts.body),
          );
          assert.equal(ownCustomerContracts.body.totalCount, 2);
          const ownContractStatuses = await api(
            `/customers/${tenantId}/contracts/statuses`,
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(ownContractStatuses.status, 200);
          assert.ok(Array.isArray(ownContractStatuses.body));
          assert.ok(
            ownContractStatuses.body.every(
              (status: { tenantId: string }) => status.tenantId === tenantId,
            ),
          );
          const foreignCustomerContracts = await api(
            `/customers/${tenants[0]}/contracts?maxResultCount=10`,
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(foreignCustomerContracts.status, 200);
          assert.equal(
            foreignCustomerContracts.body.totalCount,
            0,
            'the legacy Contract tenant filter yields an empty list for another customer ID',
          );
          const missingTenantContracts = await api(
            `/customers/${randomUUID()}/contracts?maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(missingTenantContracts.status, 200);
          assert.equal(missingTenantContracts.body.totalCount, 0);
          const ownList = await api(
            '/customers?searchByActive=active&maxResultCount=1000',
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(ownList.status, 200);
          const activeCustomerCount = await db.query<{ count: number }>(
            'SELECT count(*)::int AS count FROM public."TenantProfiles" WHERE NOT "IsDeleted" AND "IsActive"',
          );
          const foreignActiveCustomer = await db.query<{ Id: string }>(
            'SELECT "Id" FROM public."TenantProfiles" WHERE NOT "IsDeleted" AND "IsActive" AND "Id"<>$1 LIMIT 1',
            [tenantId],
          );
          assert.equal(ownList.body.totalCount, activeCustomerCount.rows[0]!.count);
          assert.ok(foreignActiveCustomer.rowCount);
          assert.ok(
            ownList.body.items.some(
              (item: any) => item.id === foreignActiveCustomer.rows[0]!.Id,
            ),
            'a tenant with CustomerManagement.Get sees other non-deleted customers because TenantProfile is not IMultiTenant',
          );
          assert.ok(ownList.body.items.every((item: any) => item.isActive));
          const ownCustomerItem = ownList.body.items.find(
            (item: any) => item.id === tenantId,
          );
          assert.ok(ownCustomerItem);
          assert.equal(ownCustomerItem.responsibleManager, '  ');
          assert.equal(
            ownCustomerItem.responsibleFullName,
            null,
            'legacy GetListAsync does not map ResponsibleFullName',
          );
          const ownDetail = await api(
            `/customers/${tenantId}`,
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(ownDetail.status, 200);
          assert.equal(ownDetail.body.responsibleManager, '  ');
          assert.equal(ownDetail.body.responsibleFullName, '  ');
          const ownPackages = await api(
            `/customers/${tenantId}/service-packages`,
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(ownPackages.status, 200);
          assert.equal(ownPackages.body.length, 1);
          assert.equal(
            (
              await api(
                `/customers/${tenants[0]}/service-packages`,
                'GET',
                undefined,
                client.body.token,
              )
            ).status,
            200,
            'legacy active package lookup accepts any TenantProfile ID after the Get grant',
          );
          const packageByForeignRouteAndGlobalContractId = await api(
            `/customers/${tenants[0]}/contracts/${contractIds[0]}/service-packages`,
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(packageByForeignRouteAndGlobalContractId.status, 200);
          assert.equal(
            packageByForeignRouteAndGlobalContractId.body[0].id,
            servicePackageId,
          );
          const duplicateNamePackageId = randomUUID();
          await db.query(
            'INSERT INTO public."ServicePackages" ("Id", "Name", "Style") VALUES ($1, $2, $3)',
            [duplicateNamePackageId, 'Поддержка', 'amber'],
          );
          await db.query(
            `INSERT INTO public."ContractServicePackages" ("ContractId", "ServicePackageId", "ContractStartDate", "ContractFinishDate")
             SELECT $1, $2, "ContractStartDate", "ContractFinishDate" FROM public."Contracts" WHERE "Id"=$1`,
            [contractIds[1], duplicateNamePackageId],
          );
          const duplicateNameActivePackages = await api(
            `/contracts/tenants/${tenantId}/service-packages`,
            'GET',
            undefined,
            adminToken,
          );
          const activeSupportPackages = duplicateNameActivePackages.body.filter(
            (item: any) => item.name === 'Поддержка',
          );
          assert.equal(activeSupportPackages.length, 1);
          const duplicateNameInactivePackages = await api(
            `/contracts/tenants/${tenantId}/inactive-service-packages`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            duplicateNameInactivePackages.body.some(
              (item: any) => item.id === duplicateNamePackageId,
            ),
            !activeSupportPackages.some(
              (item: any) => item.id === duplicateNamePackageId,
            ),
            'Inactive catalog subtracts only the name-deduplicated active package IDs.',
          );
          const nullablePackageIds = [randomUUID(), randomUUID()];
          await db.query(
            `INSERT INTO public."ServicePackages" ("Id", "Name", "Style")
             VALUES ($1, NULL, NULL), ($2, '', NULL)`,
            nullablePackageIds,
          );
          await db.query(
            `INSERT INTO public."ContractServicePackages" ("ContractId", "ServicePackageId", "ContractStartDate", "ContractFinishDate")
             VALUES ($1, $2, now(), now() + interval '1 day'),
                    ($3, $4, now(), now() + interval '1 day')`,
            [
              contractIds[0],
              nullablePackageIds[0],
              contractIds[1],
              nullablePackageIds[1],
            ],
          );
          const nullableNamePackages = await api(
            `/contracts/tenants/${tenantId}/service-packages`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            nullableNamePackages.body.filter((item: any) => item.name === null).length,
            1,
          );
          assert.equal(
            nullableNamePackages.body.filter((item: any) => item.name === '').length,
            1,
          );
          const hostOnlyPackageId = randomUUID();
          await db.query(
            'INSERT INTO public."ServicePackages" ("Id", "Name", "Style") VALUES ($1, $2, $3)',
            [hostOnlyPackageId, 'Пакет без договора', 'gray'],
          );
          const legacyHostPackageList = await api(
            `/app/crud-service-package/service-package-by-tenant-id/${tenantId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(legacyHostPackageList.status, 200);
          assert.ok(
            legacyHostPackageList.body.some((item: any) => item.id === hostOnlyPackageId),
            'legacy host call returns the entire package catalog, including unlinked packages',
          );
          for (const legacyCatalogPath of [
            '/app/crud-service-package/to-list',
            '/app/crud-service-package/service-pacakage',
          ]) {
            const legacyCatalog = await api(
              legacyCatalogPath,
              legacyCatalogPath.endsWith('/to-list') ? 'POST' : 'GET',
              undefined,
              adminToken,
            );
            assert.equal(legacyCatalog.status, 200, JSON.stringify(legacyCatalog.body));
            assert.deepEqual(
              legacyCatalog.body.map((item: any) => item.id).sort(),
              legacyHostPackageList.body.map((item: any) => item.id).sort(),
            );
            assert.equal(
              (
                await api(
                  legacyCatalogPath,
                  legacyCatalogPath.endsWith('/to-list') ? 'POST' : 'GET',
                )
              ).status,
              401,
              `${legacyCatalogPath} keeps the legacy authenticated-service boundary`,
            );
          }
          assert.equal(
            (
              await api(
                `/app/crud-service-package/service-package-by-tenant-id/${tenantId}`,
              )
            ).status,
            401,
          );
          const legacyDeletePackageId = randomUUID();
          await db.query(
            'INSERT INTO public."ServicePackages" ("Id", "Name", "Style") VALUES ($1, $2, $3)',
            [legacyDeletePackageId, 'Пакет для generated delete', 'violet'],
          );
          await db.query(
            `INSERT INTO public."ContractServicePackages" ("ContractId", "ServicePackageId", "ContractStartDate", "ContractFinishDate")
             VALUES ($1, $2, now(), now() + interval '1 day')`,
            [contractIds[0], legacyDeletePackageId],
          );
          const legacyDeleteUrl =
            `/app/crud-service-package/service-package-by-id?contractId=${contractIds[0]}` +
            `&packageId=${legacyDeletePackageId}`;
          assert.equal((await api(legacyDeleteUrl, 'DELETE')).status, 401);
          const legacyDeleteResult = await api(
            legacyDeleteUrl,
            'DELETE',
            undefined,
            adminToken,
          );
          assert.equal(legacyDeleteResult.status, 200);
          assert.equal(legacyDeleteResult.body, null);
          const deletedLegacyPackageLink = await db.query(
            'SELECT 1 FROM public."ContractServicePackages" WHERE "ContractId"=$1 AND "ServicePackageId"=$2',
            [contractIds[0], legacyDeletePackageId],
          );
          assert.equal(deletedLegacyPackageLink.rowCount, 0);
          const foreignDetail = await api(
            '/customers/' + tenants[0],
            'GET',
            undefined,
            client.body.token,
          );
          assert.equal(foreignDetail.status, 200, JSON.stringify(foreignDetail.body));
          const tenantCustomerReport = await rawApi(
            `/reports/customers?Search.SearchStr=${encodeURIComponent(foreignDetail.body.shortName)}`,
            client.body.token,
          );
          assert.equal(
            tenantCustomerReport.status,
            200,
            await tenantCustomerReport.clone().text(),
          );
          const tenantCustomerWorkbook = new ExcelJS.Workbook();
          await tenantCustomerWorkbook.xlsx.load(
            Buffer.from(
              await tenantCustomerReport.arrayBuffer(),
            ) as unknown as Parameters<typeof tenantCustomerWorkbook.xlsx.load>[0],
          );
          const tenantCustomerRows =
            tenantCustomerWorkbook.worksheets[0]!.getSheetValues()
              .slice(2)
              .map((row: any) => (Array.isArray(row) ? row.slice(1) : []));
          assert.ok(
            tenantCustomerRows.some(
              (row: any[]) =>
                row[0] === foreignDetail.body.shortName &&
                row[1] === foreignDetail.body.longName &&
                row[2] === (foreignDetail.body.address ?? ''),
            ),
            JSON.stringify(tenantCustomerRows),
          );
          const foreignUpdate = await api(
            '/customers/' + tenants[0],
            'PUT',
            {
              shortName: foreignDetail.body.shortName,
              longName: foreignDetail.body.longName,
              address: foreignDetail.body.address,
              displayName: foreignDetail.body.displayName,
              siteUrl: foreignDetail.body.siteUrl,
              description: foreignDetail.body.description,
              innNumber: foreignDetail.body.innNumber,
              kppNumber: foreignDetail.body.kppNumber,
              commentNotes: foreignDetail.body.commentNotes,
              email: foreignDetail.body.email,
              phoneNumber: foreignDetail.body.phoneNumber,
              regionId: foreignDetail.body.regionId,
              responsibleManagerId: foreignDetail.body.responsibleManagerId,
              isActive: foreignDetail.body.isActive,
            },
            client.body.token,
          );
          assert.equal(foreignUpdate.status, 200, JSON.stringify(foreignUpdate.body));
          assert.equal(foreignUpdate.body.shortName, foreignDetail.body.shortName);
          assert.equal(foreignUpdate.body.longName, foreignDetail.body.longName);

          const managerProfile = await db.query<{ Id: string }>(
            'SELECT "Id" FROM public."EmployeeProfiles" ORDER BY "Id" LIMIT 1',
          );
          assert.ok(managerProfile.rowCount);
          const originalForeignManager = await db.query<{
            ResponsibleManagerId: string | null;
          }>('SELECT "ResponsibleManagerId" FROM public."TenantProfiles" WHERE "Id"=$1', [
            tenants[0],
          ]);
          const crossTenantManager = await api(
            `/customers/${tenants[0]}/responsible-manager`,
            'PUT',
            { responsibleManagerId: managerProfile.rows[0]!.Id },
            client.body.token,
          );
          assert.equal(crossTenantManager.status, 200);
          assert.equal(
            (
              await db.query(
                'SELECT "ResponsibleManagerId" FROM public."TenantProfiles" WHERE "Id"=$1',
                [tenants[0]],
              )
            ).rows[0]!.ResponsibleManagerId,
            managerProfile.rows[0]!.Id,
            'a tenant with CustomerManagement.Edit can globally set the manager by customer ID',
          );
          const missingCustomerManager = await api(
            `/customers/${randomUUID()}/responsible-manager`,
            'PUT',
            { responsibleManagerId: null },
            client.body.token,
          );
          assert.equal(missingCustomerManager.status, 200);
          const clearedForeignManager = await api(
            `/customers/${tenants[0]}/responsible-manager`,
            'PUT',
            { responsibleManagerId: null },
            client.body.token,
          );
          assert.equal(clearedForeignManager.status, 200);
          await db.query(
            'UPDATE public."TenantProfiles" SET "ResponsibleManagerId"=$2 WHERE "Id"=$1',
            [tenants[0], originalForeignManager.rows[0]!.ResponsibleManagerId],
          );

          const update = await api(
            '/customers/' + tenantId,
            'PUT',
            {
              shortName: input.shortName,
              longName: input.longName,
              address: 'Новый адрес',
              displayName: 'Альфа обновлена',
              email: input.email,
              phoneNumber: input.phoneNumber,
            },
            client.body.token,
          );
          assert.equal(update.status, 200, JSON.stringify(update.body));
          assert.equal(update.body.address, 'Новый адрес');
          assert.equal(update.body.displayName, 'Альфа обновлена');

          const originalContactId = (
            await db.query<{ ContactUserProfileId: string | null }>(
              'SELECT "ContactUserProfileId" FROM public."TenantProfiles" WHERE "Id"=$1',
              [tenantId],
            )
          ).rows[0]!.ContactUserProfileId;
          const crossTenantContact = await api(
            '/customers/' + tenantId + '/contact',
            'PUT',
            { customerUserProfileId: clientId },
            adminToken,
          );
          assert.equal(crossTenantContact.status, 200);
          assert.equal(
            (
              await db.query(
                'SELECT "ContactUserProfileId" FROM public."TenantProfiles" WHERE "Id"=$1',
                [tenantId],
              )
            ).rows[0]!.ContactUserProfileId,
            clientId,
          );
          const detached = await api(
            '/customers/' + tenantId + '/contact',
            'PUT',
            { customerUserProfileId: null },
            adminToken,
          );
          assert.equal(detached.status, 200);
          assert.equal(
            (
              await db.query(
                'SELECT "ContactUserProfileId" FROM public."TenantProfiles" WHERE "Id"=$1',
                [tenantId],
              )
            ).rows[0]!.ContactUserProfileId,
            null,
          );
          const attached = await api(
            '/customers/' + tenantId + '/contact',
            'PUT',
            { customerUserProfileId: adminId },
            adminToken,
          );
          assert.equal(attached.status, 200);
          assert.equal(
            (
              await db.query(
                'SELECT "ContactUserProfileId" FROM public."TenantProfiles" WHERE "Id"=$1',
                [tenantId],
              )
            ).rows[0]!.ContactUserProfileId,
            adminId,
          );
          const unknownContact = await api(
            '/customers/' + tenantId + '/contact',
            'PUT',
            { customerUserProfileId: randomUUID() },
            adminToken,
          );
          assert.equal(unknownContact.status, 200);
          assert.equal(
            (
              await db.query(
                'SELECT "ContactUserProfileId" FROM public."TenantProfiles" WHERE "Id"=$1',
                [tenantId],
              )
            ).rows[0]!.ContactUserProfileId,
            null,
          );
          const contactSecurityLogs = await db.query<{ count: number }>(
            `SELECT count(*)::int AS count FROM public."AbpSecurityLogs"
             WHERE "Action"='CustomerContactChanged'
               AND "ExtraProperties"::jsonb ->> 'targetId'=$1`,
            [tenantId],
          );
          assert.equal(contactSecurityLogs.rows[0]!.count, 0);
          await db.query(
            'UPDATE public."TenantProfiles" SET "ContactUserProfileId"=$2 WHERE "Id"=$1',
            [tenantId, originalContactId],
          );

          const beforeFailure = (
            await db.query(`
              SELECT
                (SELECT count(*) FROM public."AbpTenants") AS tenants,
                (SELECT count(*) FROM public."TenantProfiles") AS profiles,
                (SELECT count(*) FROM public."ContractStatuses") AS statuses,
                (SELECT count(*) FROM public."AbpUsers") AS users
            `)
          ).rows[0];
          await db.query(`CREATE FUNCTION backend.test_customer_profile_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."FirstName" = 'FAIL' THEN RAISE EXCEPTION 'forced customer provisioning failure'; END IF; RETURN NEW; END $$;
            CREATE TRIGGER test_customer_profile_failure BEFORE INSERT ON public."CustomerUserProfiles" FOR EACH ROW EXECUTE FUNCTION backend.test_customer_profile_failure()`);
          try {
            const failed = await api(
              '/customers',
              'POST',
              {
                ...input,
                adminLogin: 'rollback-' + suffix,
                adminEmail: 'rollback-' + suffix + '@test.example',
                adminFullName: 'Иванов FAIL',
              },
              adminToken,
            );
            assert.equal(failed.status, 500);
            const afterFailure = (
              await db.query(`
                SELECT
                  (SELECT count(*) FROM public."AbpTenants") AS tenants,
                  (SELECT count(*) FROM public."TenantProfiles") AS profiles,
                  (SELECT count(*) FROM public."ContractStatuses") AS statuses,
                  (SELECT count(*) FROM public."AbpUsers") AS users
              `)
            ).rows[0];
            assert.deepEqual(afterFailure, beforeFailure);
          } finally {
            await db.query(
              'DROP TRIGGER test_customer_profile_failure ON public."CustomerUserProfiles"; DROP FUNCTION backend.test_customer_profile_failure()',
            );
          }
        },
      );
      await t.test(
        'customer editor saves organization metadata and contact account through NestJS',
        async () => {
          const regions = await api('/catalogs/regions', 'GET', undefined, adminToken);
          assert.equal(regions.status, 200, JSON.stringify(regions.body));
          assert.ok(Array.isArray(regions.body.items));
          const specialists = await api('/specialists', 'GET', undefined, adminToken);
          assert.equal(specialists.status, 200, JSON.stringify(specialists.body));
          assert.ok(Array.isArray(specialists.body));
          assert.ok(specialists.body.length > 0);
          const responsibleManagerId = specialists.body[0]!.id as string;
          const subordinateSuffix = randomUUID().slice(0, 8);
          const subordinate = await api(
            '/customers/editor',
            'POST',
            {
              company: {
                LongName: 'Подведомственная организация ' + subordinateSuffix,
                ShortName: 'Подвед ' + subordinateSuffix,
                Address: 'Тестовый адрес',
              },
              meta: {
                organizationType: 'administration',
                networkEdition: '',
                subordinateIds: [],
                bitrixUrl: '',
              },
              contact: {
                fullName: 'Иван Подведомственный',
                jobPost: 'Директор',
                email: 'subordinate-' + subordinateSuffix + '@test.example',
                phone: '',
                userName: 'subordinate-' + subordinateSuffix,
                password: 'Subordinate-Contact-Password!42',
              },
              responsibleManagerId: null,
            },
            adminToken,
          );
          assert.equal(subordinate.status, 201, JSON.stringify(subordinate.body));
          const subordinateId = subordinate.body.id as string;
          const existingManagerRole = await db.query<{ Id: string }>(
            'SELECT "Id" FROM public."AbpRoles" WHERE "TenantId" IS NULL AND "Name"=$1 LIMIT 1',
            ['Ответственный менеджер'],
          );
          const responsibleManagerRoleId =
            existingManagerRole.rows[0]?.Id ?? randomUUID();
          if (!existingManagerRole.rows[0]) {
            await db.query(
              `INSERT INTO public."AbpRoles" ("Id","TenantId","Name","NormalizedName","IsDefault","IsStatic","IsPublic","ExtraProperties","ConcurrencyStamp","EntityVersion")
               VALUES ($1,NULL,'Ответственный менеджер','ОТВЕТСТВЕННЫЙ МЕНЕДЖЕР',false,false,false,'','',0)`,
              [responsibleManagerRoleId],
            );
          }
          const priorManagerAssignments = await db.query<{ Count: number }>(
            'SELECT count(*)::integer AS "Count" FROM public."TenantProfiles" WHERE "ResponsibleManagerId"=$1 AND NOT "IsDeleted"',
            [responsibleManagerId],
          );
          const suffix = randomUUID().slice(0, 8);
          const originalDisplayName = (
            await db.query<{ DisplayName: string | null }>(
              'SELECT "DisplayName" FROM public."TenantProfiles" WHERE "Id"=$1',
              [customerTenantId],
            )
          ).rows[0]!.DisplayName;
          const loaded = await api(
            `/customers/${customerTenantId}/edit-form`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(loaded.status, 200, JSON.stringify(loaded.body));
          assert.equal(loaded.body.company.ShortName.startsWith('Новый клиент'), true);
          assert.equal(loaded.body.company.DisplayName, originalDisplayName);
          assert.equal(loaded.body.contact.userName, customerTenantLogin);

          const saved = await api(
            `/customers/${customerTenantId}/edit-form`,
            'PUT',
            {
              company: {
                ...loaded.body.company,
                DisplayName: 'Клиент для отображения ' + suffix,
                Email: 'контакт организации ' + suffix,
                Address: 'Тверь',
                Description: 'Описание из старого customer DTO',
              },
              responsibleManagerId,
              meta: {
                organizationType: 'education',
                networkEdition: 'Проверенное сетевое издание',
                subordinateIds: [subordinateId],
                bitrixUrl: 'https://example.test/bitrix',
              },
              contact: {
                ...loaded.body.contact,
                userName: 'updated-' + suffix,
                password: 'Updated-Client-Password!',
              },
            },
            adminToken,
          );
          assert.equal(saved.status, 200, JSON.stringify(saved.body));
          const profile = (
            await db.query(
              'SELECT "Address", "Description", "Email", "ExtraProperties" FROM public."TenantProfiles" WHERE "Id"=$1',
              [customerTenantId],
            )
          ).rows[0]!;
          assert.equal(profile.Address, 'Тверь');
          assert.equal(profile.Description, 'Описание из старого customer DTO');
          assert.equal(profile.Email, 'контакт организации ' + suffix);
          assert.equal(
            (
              await db.query(
                'SELECT "DisplayName" FROM public."TenantProfiles" WHERE "Id"=$1',
                [customerTenantId],
              )
            ).rows[0]!.DisplayName,
            'Клиент для отображения ' + suffix,
          );
          const assignedResponsible = await db.query<{
            ResponsibleManagerId: string | null;
          }>('SELECT "ResponsibleManagerId" FROM public."TenantProfiles" WHERE "Id"=$1', [
            customerTenantId,
          ]);
          assert.equal(
            assignedResponsible.rows[0]!.ResponsibleManagerId,
            responsibleManagerId,
          );
          assert.equal(
            (
              await db.query(
                'SELECT 1 FROM public."AbpUserRoles" WHERE "UserId"=(SELECT "IdentityUserId" FROM public."EmployeeProfiles" WHERE "Id"=$1) AND "RoleId"=$2',
                [responsibleManagerId, responsibleManagerRoleId],
              )
            ).rowCount,
            1,
            'assigning a responsible manager grants the legacy manager role',
          );
          assert.deepEqual(JSON.parse(profile.ExtraProperties).NextCustomerUi, {
            organizationType: 'education',
            networkEdition: 'Проверенное сетевое издание',
            subordinateIds: [subordinateId],
            bitrixUrl: 'https://example.test/bitrix',
          });
          const shortName = loaded.body.company.ShortName;
          const activityFixture = await db.query<{ IsActive: boolean }>(
            'SELECT "IsActive" FROM public."TenantProfiles" WHERE "Id"=$1', [customerTenantId],
          );
          const activityContracts = await db.query<{ Id: string }>(
            'SELECT "Id" FROM public."Contracts" WHERE "TenantId"=$1 AND NOT "IsDeleted"', [customerTenantId],
          );
          const activityContractIds = activityContracts.rows.map(({ Id }) => Id);
          assert.ok(activityContractIds.length > 0);
          await db.query('UPDATE public."TenantProfiles" SET "IsActive"=true WHERE "Id"=$1', [customerTenantId]);
          try {
            for (const [type, status, shouldMatch, withoutContracts] of [
              ['education', '', true, false],
              ['commercial', '', false, false],
              ['education', 'active', true, false],
              ['education', 'inactive', true, true],
              ['education', 'active', false, true],
            ] as const) {
              if (withoutContracts) await db.query(
                'UPDATE public."Contracts" SET "IsDeleted"=true WHERE "Id"=ANY($1::uuid[])',
                [activityContractIds],
              );
              const listQuery = new URLSearchParams({ searchShortName: shortName, searchOrganizationType: type });
              if (status) {
                listQuery.set('searchByActive', status);
                listQuery.set('requireContractForActive', 'true');
              }
              const list = await api(`/customers?${listQuery}`, 'GET', undefined, adminToken);
              assert.equal(list.status, 200, JSON.stringify(list.body));
              const listedCustomer = list.body.items.find((item: any) => item.id === customerTenantId);
              assert.equal(Boolean(listedCustomer), shouldMatch);
              if (status === 'inactive') assert.equal(listedCustomer?.isActive, false);
              if (!status && shouldMatch) assert.equal(listedCustomer?.isActive, true);
              if (status === 'active') {
                const detail = await api(`/customers/${customerTenantId}`, 'GET', undefined, adminToken);
                assert.equal(detail.status, 200, JSON.stringify(detail.body));
                assert.equal(detail.body.isActive, true);
                assert.equal(detail.body.hasContracts, !withoutContracts);
              }

              const reportQuery = new URLSearchParams({
                'Search.ShortName': shortName,
                'Search.OrganizationType': type,
              });
              if (status) {
                reportQuery.set('Search.SearchByActive', status);
                reportQuery.set('requireContractForActive', 'true');
              }
              const report = await rawApi(`/reports/customers?${reportQuery}`, adminToken);
              assert.equal(report.status, 200, await report.clone().text());
              const workbook = new ExcelJS.Workbook();
              const bytes = Buffer.from(await report.arrayBuffer());
              await workbook.xlsx.load(bytes as unknown as Parameters<typeof workbook.xlsx.load>[0]);
              const names = workbook.worksheets[0]?.getColumn(1).values ?? [];
              assert.equal(Array.isArray(names) && names.includes(shortName), shouldMatch);
            }
          } finally {
            await db.query(
              'UPDATE public."Contracts" SET "IsDeleted"=false WHERE "Id"=ANY($1::uuid[])',
              [activityContractIds],
            );
            await db.query(
              'UPDATE public."TenantProfiles" SET "IsActive"=$2 WHERE "Id"=$1',
              [customerTenantId, activityFixture.rows[0]!.IsActive],
            );
          }
          customerTenantLogin = 'updated-' + suffix;
          customerTenantPassword = 'Updated-Client-Password!';
          const contactUserId = (
            await db.query(
              'SELECT "ContactUserProfileId" FROM public."TenantProfiles" WHERE "Id"=$1',
              [customerTenantId],
            )
          ).rows[0]!.ContactUserProfileId;
          assert.equal(
            (
              await db.query('SELECT "UserName" FROM public."AbpUsers" WHERE "Id"=$1', [
                contactUserId,
              ])
            ).rows[0]!.UserName,
            'updated-' + suffix,
          );
          assert.equal(
            (
              await login(
                'updated-' + suffix,
                'Updated-Client-Password!',
                customerTenantId,
              )
            ).status,
            200,
          );
          const editorAfterSave = await api(
            `/customers/${customerTenantId}/edit-form`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(editorAfterSave.status, 200);
          assert.equal(
            editorAfterSave.body.company.DisplayName,
            'Клиент для отображения ' + suffix,
          );
          assert.deepEqual(editorAfterSave.body.meta.subordinateIds, [subordinateId]);
          assert.deepEqual(editorAfterSave.body.subordinateOptions, [
            {
              id: subordinateId,
              shortName: 'Подвед ' + subordinateSuffix,
              longName: 'Подведомственная организация ' + subordinateSuffix,
            },
          ]);
          const clearedManager = await api(
            `/customers/${customerTenantId}/edit-form`,
            'PUT',
            {
              company: editorAfterSave.body.company,
              contact: editorAfterSave.body.contact,
              meta: editorAfterSave.body.meta,
              responsibleManagerId: null,
            },
            adminToken,
          );
          assert.equal(clearedManager.status, 200, JSON.stringify(clearedManager.body));
          const clearedResponsible = await db.query<{
            ResponsibleManagerId: string | null;
          }>('SELECT "ResponsibleManagerId" FROM public."TenantProfiles" WHERE "Id"=$1', [
            customerTenantId,
          ]);
          assert.equal(clearedResponsible.rows[0]!.ResponsibleManagerId, null);
          assert.equal(
            (
              await db.query(
                'SELECT 1 FROM public."AbpUserRoles" WHERE "UserId"=(SELECT "IdentityUserId" FROM public."EmployeeProfiles" WHERE "Id"=$1) AND "RoleId"=$2',
                [responsibleManagerId, responsibleManagerRoleId],
              )
            ).rowCount,
            priorManagerAssignments.rows[0]!.Count > 0 ? 1 : 0,
            'the legacy manager role remains only while another customer still uses the manager',
          );
        },
      );
      await t.test(
        'customer editor requires and provisions a first contact user',
        async () => {
          const tenantSession = await login(
            customerTenantLogin,
            customerTenantPassword,
            customerTenantId,
          );
          assert.equal(tenantSession.status, 200);
          const deniedCreate = await api(
            '/customers/editor',
            'POST',
            {
              company: {
                LongName: 'Tenant cannot create customer',
                ShortName: 'Denied customer',
                Address: 'Казань',
              },
              meta: {
                organizationType: 'commercial',
                networkEdition: '',
                subordinateIds: [],
                bitrixUrl: '',
              },
              contact: null,
              responsibleManagerId: null,
            },
            tenantSession.body.token,
          );
          assert.equal(deniedCreate.status, 403);
          const suffix = randomUUID().slice(0, 8);
          const tenantCountBeforeValidation = (
            await db.query<{ count: number }>(
              'SELECT count(*)::integer AS count FROM public."AbpTenants"',
            )
          ).rows[0]!.count;
          const missingContact = await api(
            '/customers/editor',
            'POST',
            {
              company: {
                LongName: 'Организация без контакта ' + suffix,
                ShortName: 'Без контакта ' + suffix,
                Address: 'Казань',
              },
              meta: {
                organizationType: 'commercial',
                networkEdition: '',
                subordinateIds: [],
                bitrixUrl: '',
              },
              contact: null,
              responsibleManagerId: null,
            },
            adminToken,
          );
          assert.equal(missingContact.status, 400);
          const blankJobPost = await api(
            '/customers/editor',
            'POST',
            {
              company: {
                LongName: 'Организация без должности ' + suffix,
                ShortName: 'Без должности ' + suffix,
                Address: 'Казань',
              },
              meta: {
                organizationType: 'commercial',
                networkEdition: '',
                subordinateIds: [],
                bitrixUrl: '',
              },
              contact: {
                fullName: 'Иван Контактов',
                jobPost: '  ',
                email: 'blank-job-' + suffix + '@test.example',
                phone: '',
                userName: 'blank-job-' + suffix,
                password: 'Editor-Client-Password!42',
              },
              responsibleManagerId: null,
            },
            adminToken,
          );
          assert.equal(blankJobPost.status, 400);
          const sameEmailAndPassword = await api(
            '/customers/editor',
            'POST',
            {
              company: {
                LongName: 'Организация с совпадающими данными ' + suffix,
                ShortName: 'Совпадение ' + suffix,
                Address: 'Казань',
              },
              meta: {
                organizationType: 'commercial',
                networkEdition: '',
                subordinateIds: [],
                bitrixUrl: '',
              },
              contact: {
                fullName: 'Иван Контактов',
                jobPost: 'Директор',
                email: 'same@example.test',
                phone: '',
                userName: 'same-' + suffix,
                password: 'same@example.test',
              },
              responsibleManagerId: null,
            },
            adminToken,
          );
          assert.equal(sameEmailAndPassword.status, 400);
          assert.equal(
            (
              await db.query<{ count: number }>(
                'SELECT count(*)::integer AS count FROM public."AbpTenants"',
              )
            ).rows[0]!.count,
            tenantCountBeforeValidation,
          );
          const created = await api(
            '/customers/editor',
            'POST',
            {
              company: {
                LongName: 'Организация редактора ' + suffix,
                ShortName: 'Редактор ' + suffix,
                INNNumber: '',
                KPPNumber: '',
                PhoneNumber: '',
                Email: '',
                SiteUrl: '',
                Description: 'Описание организации с контактом',
                RegionId: null,
                Address: 'Казань',
                CommentNotes: '',
              },
              meta: {
                organizationType: 'commercial',
                networkEdition: '',
                subordinateIds: [],
                bitrixUrl: '',
              },
              contact: {
                fullName: 'Иван Редактор Клиента',
                jobPost: 'Директор',
                email: 'editor-required-' + suffix + '@test.example',
                phone: '+79990000001',
                userName: 'editor-required-' + suffix,
                password: 'Editor-Client-Password!42',
              },
              responsibleManagerId: null,
            },
            adminToken,
          );
          assert.equal(created.status, 201, JSON.stringify(created.body));
          const id = created.body.id as string;
          const organization = (
            await db.query(
              'SELECT "IsActive", "ContactUserProfileId", "Description", "ExtraProperties", "ShortName", "DisplayName" FROM public."TenantProfiles" WHERE "Id"=$1',
              [id],
            )
          ).rows[0]!;
          assert.equal(organization.IsActive, true);
          assert.equal(organization.DisplayName, organization.ShortName);
          assert.ok(organization.ContactUserProfileId);
          assert.equal(organization.Description, 'Описание организации с контактом');
          const initialContact = await db.query<{
            UserName: string;
            Email: string;
            FirstName: string;
            JobPost: string;
          }>(
            `SELECT u."UserName",u."Email",p."FirstName",p."JobPost"
             FROM public."CustomerUserProfiles" p JOIN public."AbpUsers" u ON u."Id"=p."IdentityUserId"
             WHERE p."Id"=$1`,
            [organization.ContactUserProfileId],
          );
          assert.deepEqual(initialContact.rows[0], {
            UserName: 'editor-required-' + suffix,
            Email: 'editor-required-' + suffix + '@test.example',
            FirstName: 'Редактор',
            JobPost: 'Директор',
          });
          const tenant = (
            await db.query<{ Name: string }>(
              'SELECT "Name" FROM public."AbpTenants" WHERE "Id"=$1',
              [id],
            )
          ).rows[0]!;
          assert.match(tenant.Name, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
          const createdEvent = (
            await db.query<{ Payload: { id: string; name: string } }>(
              'SELECT "Payload" FROM public."NextJobs" WHERE "Kind"=\'tenant.created\' AND "Payload"->>\'id\'=$1',
              [id],
            )
          ).rows[0]!;
          assert.deepEqual(createdEvent.Payload, { id, name: tenant.Name });
          assert.equal(
            JSON.parse(organization.ExtraProperties).NextCustomerUi.organizationType,
            'commercial',
          );
          assert.equal(
            (
              await db.query(
                'SELECT count(*)::integer AS count FROM public."ContractStatuses" WHERE "TenantId"=$1',
                [id],
              )
            ).rows[0]!.count,
            4,
          );
          assert.deepEqual(
            (
              await db.query<{ Code: string; Title: string }>(
                'SELECT "Code", "Title" FROM public."ContractStatuses" WHERE "TenantId"=$1 ORDER BY "Code"',
                [id],
              )
            ).rows,
            [
              { Code: 'cancel', Title: 'Отменен' },
              { Code: 'complete', Title: 'Завершен' },
              { Code: 'draft', Title: 'Черновик' },
              { Code: 'in progress', Title: 'В ходе выполнения' },
            ],
          );
          assert.equal(
            (
              await db.query(
                'SELECT count(*)::integer AS count FROM public."AbpRoles" WHERE "TenantId"=$1 AND "Name"=\'Клиент\'',
                [id],
              )
            ).rows[0]!.count,
            1,
          );
          assert.equal(
            (
              await db.query(
                'SELECT count(*)::integer AS count FROM public."AbpPermissionGrants" WHERE "TenantId"=$1 AND "ProviderName"=\'R\' AND "ProviderKey"=\'Клиент\'',
                [id],
              )
            ).rows[0]!.count,
            11,
          );
          const userLogin = 'avatar-permission-' + suffix;
          const createdUser = await api(
            `/customers/${id}/users`,
            'POST',
            {
              login: userLogin,
              password: 'Avatar-Profile-Password!42',
              email: userLogin + '@test.example',
              firstName: 'Фото',
              lastName: 'Пользователь',
            },
            adminToken,
          );
          assert.equal(createdUser.status, 201, JSON.stringify(createdUser.body));
          const profileId = createdUser.body.id as string;
          await db.query(
            `INSERT INTO public."AbpPermissionGrants" ("Id","TenantId","Name","ProviderName","ProviderKey")
             VALUES ($1,$2,'EmployeeManagement.Get','U',$3)`,
            [randomUUID(), id, profileId],
          );
          const tenantUserSession = await login(
            userLogin,
            'Avatar-Profile-Password!42',
            id,
          );
          assert.equal(tenantUserSession.status, 200);
          const tenantUserPermissions = await api(
            '/auth/me',
            'GET',
            undefined,
            tenantUserSession.body.token,
          );
          assert.ok(
            tenantUserPermissions.body.permissions.includes('EmployeeManagement.Get'),
          );
          assert.ok(
            !tenantUserPermissions.body.permissions.includes('EmployeeManagement.Edit'),
          );
          const uploadWithoutEditGrant = await apiImage(
            `/customers/${id}/users/${profileId}/avatar`,
            tenantUserSession.body.token,
            Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 3, 0, 0, 0]),
          );
          assert.equal(
            uploadWithoutEditGrant.status,
            201,
            JSON.stringify(uploadWithoutEditGrant.body),
          );
          await db.query(
            `DELETE FROM public."AbpPermissionGrants" WHERE "TenantId"=$1 AND "Name"='EmployeeManagement.Get' AND "ProviderName"='U' AND "ProviderKey"=$2`,
            [id, profileId],
          );
          const tenantCount = (
            await db.query<{ count: number }>(
              'SELECT count(*)::integer AS count FROM public."AbpTenants"',
            )
          ).rows[0]!.count;
          const invalidAddress = await api(
            '/customers/editor',
            'POST',
            {
              company: { LongName: 'Без адреса', ShortName: 'Без адреса', Address: '' },
              meta: {
                organizationType: 'commercial',
                networkEdition: '',
                subordinateIds: [],
                bitrixUrl: '',
              },
              contact: {
                fullName: 'Иван Неверный Адрес',
                jobPost: 'Директор',
                email: 'invalid-address-' + suffix + '@test.example',
                phone: '',
                userName: 'invalid-address-' + suffix,
                password: 'Editor-Client-Password!42',
              },
              responsibleManagerId: null,
            },
            adminToken,
          );
          assert.equal(invalidAddress.status, 400);
          assert.equal(
            (
              await db.query<{ count: number }>(
                'SELECT count(*)::integer AS count FROM public."AbpTenants"',
              )
            ).rows[0]!.count,
            tenantCount,
          );
        },
      );
      await t.test(
        'customer editor contact unlink preserves its profile and seeds the legacy defaults',
        async () => {
          const suffix = randomUUID().slice(0, 8);
          const loginName = 'editor-contact-' + suffix;
          const created = await api(
            '/customers/editor?culture=ru&ui-culture=en',
            'POST',
            {
              company: {
                LongName: 'Организация с контактом ' + suffix,
                ShortName: 'Контакт ' + suffix,
                INNNumber: '',
                KPPNumber: '',
                PhoneNumber: '',
                Email: '',
                SiteUrl: '',
                RegionId: null,
                Address: 'Казань',
                CommentNotes: '',
              },
              meta: {
                organizationType: 'administration',
                networkEdition: '',
                subordinateIds: [],
                bitrixUrl: '',
              },
              contact: {
                fullName: 'Иван Контактов',
                jobPost: 'Директор',
                email: loginName + '@test.example',
                phone: '',
                userName: loginName,
                password: 'Editor-Contact-Password!',
              },
              responsibleManagerId: null,
            },
            adminToken,
            { 'accept-language': 'ru' },
          );
          assert.equal(created.status, 201, JSON.stringify(created.body));
          const id = created.body.id as string;
          assert.equal(
            (
              await db.query(
                'SELECT "IsActive" FROM public."TenantProfiles" WHERE "Id"=$1',
                [id],
              )
            ).rows[0]!.IsActive,
            true,
          );
          const statuses = await db.query<{ Code: string; Title: string }>(
            'SELECT "Code", "Title" FROM public."ContractStatuses" WHERE "TenantId"=$1 ORDER BY "Code"',
            [id],
          );
          assert.deepEqual(statuses.rows, [
            { Code: 'cancel', Title: 'Cancel' },
            { Code: 'complete', Title: 'Complete' },
            { Code: 'draft', Title: 'Draft' },
            { Code: 'in progress', Title: 'In Progress' },
          ]);
          const grants = await db.query<{ Name: string }>(
            'SELECT "Name" FROM public."AbpPermissionGrants" WHERE "TenantId"=$1 AND "ProviderName"=\'R\' AND "ProviderKey"=\'Клиент\' ORDER BY "Name"',
            [id],
          );
          assert.equal(grants.rows.length, 11);
          const before = await api(
            `/customers/${id}/edit-form`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(before.status, 200, JSON.stringify(before.body));
          const contactProfileId = (
            await db.query<{ ContactUserProfileId: string }>(
              'SELECT "ContactUserProfileId" FROM public."TenantProfiles" WHERE "Id"=$1',
              [id],
            )
          ).rows[0]!.ContactUserProfileId;
          assert.ok(contactProfileId);
          const unlinked = await api(
            `/customers/${id}/edit-form`,
            'PUT',
            {
              company: before.body.company,
              meta: before.body.meta,
              responsibleManagerId: before.body.responsibleManagerId,
              contact: null,
            },
            adminToken,
          );
          assert.equal(unlinked.status, 200, JSON.stringify(unlinked.body));
          assert.equal(
            (
              await db.query(
                'SELECT "ContactUserProfileId" FROM public."TenantProfiles" WHERE "Id"=$1',
                [id],
              )
            ).rows[0]!.ContactUserProfileId,
            null,
          );
          assert.equal(
            (
              await db.query(
                'SELECT "Id" FROM public."CustomerUserProfiles" WHERE "Id"=$1',
                [contactProfileId],
              )
            ).rowCount,
            1,
          );
          assert.equal(
            (
              await db.query(
                'SELECT "IsActive" FROM public."AbpUsers" WHERE "UserName"=$1 AND "TenantId"=$2',
                [loginName, id],
              )
            ).rows[0]!.IsActive,
            true,
          );
        },
      );
      await t.test(
        'compact customer modal provisions an unnamed client account and returns no content',
        async () => {
          const suffix = randomUUID().slice(0, 8);
          const email = `compact-${suffix}@test.example`;
          const tenantLogin = await login('client', clientInput.password, tenants[0]);
          assert.equal(tenantLogin.status, 200, JSON.stringify(tenantLogin.body));
          const denied = await api(
            '/customers/compact-modal',
            'POST',
            {
              shortName: `Denied compact ${suffix}`,
              longName: `Denied compact customer ${suffix}`,
              address: 'Address',
              displayName: `Denied ${suffix}`,
              adminEmailAddress: email,
              adminPassword: 'Compact-Modal-Password!42',
            },
            tenantLogin.body.token,
          );
          assert.equal(denied.status, 403);
          const partialUserName = `partial-compact-${suffix}`;
          const partialPassword = 'Partial-Compact-Password!42';
          const partialUser = await api(
            '/users',
            'POST',
            {
              userName: partialUserName,
              password: partialPassword,
              email: `${partialUserName}@test.example`,
              firstName: 'Partial',
              lastName: 'Permission',
              dateOfBirth: '1990-01-02',
              tenantId: null,
            },
            adminToken,
          );
          assert.equal(partialUser.status, 201, JSON.stringify(partialUser.body));
          const partialGrant = await api(
            `/access/users/${partialUser.body.id}/permissions/replace`,
            'PUT',
            { permissions: ['CustomerManagement.Create'] },
            adminToken,
          );
          assert.equal(partialGrant.status, 200, JSON.stringify(partialGrant.body));
          const partialLogin = await login(partialUserName, partialPassword);
          assert.equal(partialLogin.status, 200, JSON.stringify(partialLogin.body));
          const partialMe = await api(
            '/auth/me',
            'GET',
            undefined,
            partialLogin.body.token,
          );
          assert.equal(partialMe.status, 200, JSON.stringify(partialMe.body));
          assert.ok(partialMe.body.permissions.includes('CustomerManagement.Create'));
          assert.ok(!partialMe.body.permissions.includes('EmployeeManagement.Create'));
          const partialDenied = await api(
            '/customers/compact-modal',
            'POST',
            {
              shortName: `Partial denied ${suffix}`,
              longName: `Partial denied customer ${suffix}`,
              address: 'Address',
              displayName: `Partial denied ${suffix}`,
              adminEmailAddress: email,
              adminPassword: 'Compact-Modal-Password!42',
            },
            partialLogin.body.token,
          );
          assert.equal(partialDenied.status, 403);
          const created = await withLegacyPasswordEncryption(() =>
            api(
              '/customers/compact-modal?culture=en',
              'POST',
              {
                shortName: `Compact ${suffix}`,
                longName: `Compact customer ${suffix}`,
                address: 'London address',
                displayName: `Compact display ${suffix}`,
                siteUrl: 'https://example.test',
                contractEmail: 'contract contact without email syntax',
                contractPhoneNumber: '+70000000000',
                description: 'Compact modal description',
                innNumber: '1234567890',
                kppNumber: '123456789',
                commentNotes: 'Compact notes',
                adminEmailAddress: email,
                adminPassword: 'Compact-Modal-Password!42',
              },
              adminToken,
            ),
          );
          assert.equal(created.status, 204, JSON.stringify(created.body));
          const organization = (
            await db.query<{
              Id: string;
              DisplayName: string;
              Email: string;
              PhoneNumber: string;
              ContactUserProfileId: string | null;
            }>(
              'SELECT "Id", "DisplayName", "Email", "PhoneNumber", "ContactUserProfileId" FROM public."TenantProfiles" WHERE "ShortName"=$1',
              [`Compact ${suffix}`],
            )
          ).rows[0]!;
          assert.equal(organization.DisplayName, `Compact display ${suffix}`);
          assert.equal(organization.Email, 'contract contact without email syntax');
          assert.equal(organization.PhoneNumber, '+70000000000');
          assert.equal(organization.ContactUserProfileId, null);
          const account = (
            await db.query<{
              Id: string;
              Email: string;
              Name: string | null;
              Surname: string | null;
            }>(
              'SELECT "Id", "Email", "Name", "Surname" FROM public."AbpUsers" WHERE "TenantId"=$1 AND "UserName"=$2',
              [organization.Id, email],
            )
          ).rows[0]!;
          assert.equal(account.Email, `${email}@kv.system`);
          assert.equal(account.Name, null);
          assert.equal(account.Surname, null);
          const profile = (
            await db.query<{
              Email: string;
              FirstName: string;
              LastName: string;
              JobPost: string | null;
              ExtraProperties: string;
            }>(
              'SELECT "Email", "FirstName", "LastName", "JobPost", "ExtraProperties" FROM public."CustomerUserProfiles" WHERE "Id"=$1',
              [account.Id],
            )
          ).rows[0]!;
          assert.equal(profile.Email, email);
          assert.equal(profile.FirstName, '');
          assert.equal(profile.LastName, '');
          assert.equal(profile.JobPost, null);
          await withLegacyPasswordEncryption(async () => {
            const encrypted = JSON.parse(profile.ExtraProperties) as {
              EncryptedPassword?: string;
            };
            assert.equal(
              decryptLegacyPassword(encrypted.EncryptedPassword!),
              'Compact-Modal-Password!42',
            );
          });
          assert.deepEqual(
            (
              await db.query<{ Name: string }>(
                'SELECT role."Name" FROM public."AbpUserRoles" user_role JOIN public."AbpRoles" role ON role."Id"=user_role."RoleId" WHERE user_role."UserId"=$1 ORDER BY role."Name"',
                [account.Id],
              )
            ).rows,
            [{ Name: 'Клиент' }],
          );
          assert.equal(
            (
              await db.query(
                'SELECT count(*)::integer AS count FROM public."AbpPermissionGrants" WHERE "TenantId"=$1 AND "ProviderName"=\'R\' AND "ProviderKey"=\'Клиент\'',
                [organization.Id],
              )
            ).rows[0]!.count,
            11,
          );
          assert.deepEqual(
            (
              await db.query<{ Code: string; Title: string }>(
                'SELECT "Code", "Title" FROM public."ContractStatuses" WHERE "TenantId"=$1 ORDER BY "Code"',
                [organization.Id],
              )
            ).rows,
            [
              { Code: 'cancel', Title: 'Cancel' },
              { Code: 'complete', Title: 'Complete' },
              { Code: 'draft', Title: 'Draft' },
              { Code: 'in progress', Title: 'In Progress' },
            ],
          );
          assert.equal(
            (
              await db.query(
                'SELECT 1 FROM public."NextJobs" WHERE "Kind"=$1 AND "Payload"->>\'id\'=$2',
                ['tenant.created', organization.Id],
              )
            ).rowCount,
            1,
          );
          const tenantCountBeforeValidation = (
            await db.query<{ count: number }>(
              'SELECT count(*)::integer AS count FROM public."AbpTenants"',
            )
          ).rows[0]!.count;
          const invalid = await api(
            '/customers/compact-modal',
            'POST',
            {
              shortName: `Rejected compact ${suffix}`,
              longName: `Rejected compact customer ${suffix}`,
              address: 'Address',
              displayName: `Rejected ${suffix}`,
              adminEmailAddress: email,
              adminPassword: email,
            },
            adminToken,
          );
          assert.equal(invalid.status, 400);
          assert.equal(
            (
              await db.query<{ count: number }>(
                'SELECT count(*)::integer AS count FROM public."AbpTenants"',
              )
            ).rows[0]!.count,
            tenantCountBeforeValidation,
          );
        },
      );
      await t.test(
        'standard customer creation localizes default contract statuses from the request culture',
        async () => {
          const suffix = randomUUID().slice(0, 8);
          const loginName = 'localized-' + suffix;
          const created = await api(
            '/customers?culture=en',
            'POST',
            {
              shortName: 'Localized ' + suffix,
              longName: 'Localized customer ' + suffix,
              address: 'London',
              displayName: 'Localized ' + suffix,
              adminEmail: loginName + '@test.example',
              adminLogin: loginName,
              adminPassword: 'Localized-Create-Password!',
              adminFullName: 'English Customer',
              adminJobPost: 'Administrator',
            },
            adminToken,
          );
          assert.equal(created.status, 201, JSON.stringify(created.body));
          const id = created.body.id as string;
          const statuses = await db.query<{ Code: string; Title: string }>(
            'SELECT "Code", "Title" FROM public."ContractStatuses" WHERE "TenantId"=$1 ORDER BY "Code"',
            [id],
          );
          assert.deepEqual(statuses.rows, [
            { Code: 'cancel', Title: 'Cancel' },
            { Code: 'complete', Title: 'Complete' },
            { Code: 'draft', Title: 'Draft' },
            { Code: 'in progress', Title: 'In Progress' },
          ]);
        },
      );
      await t.test(
        'generic customer UpdateAsync matches legacy DTO replacement and validation rules',
        async () => {
          const route = `/customers/${customerTenantId}`;
          const originalProfile = (
            await db.query(
              `SELECT "ShortName","LongName","Address","DisplayName","SiteUrl","Description","INNNumber","KPPNumber","CommentNotes","Email","PhoneNumber","RegionId","ResponsibleManagerId","IsActive"
               FROM public."TenantProfiles" WHERE "Id"=$1`,
              [customerTenantId],
            )
          ).rows[0]!;
          assert.equal(
            (await api(route, 'PUT', { shortName: 'No long name' }, adminToken)).status,
            400,
          );
          const tenantLogin = await login('client', clientInput.password, tenants[0]);
          assert.equal(tenantLogin.status, 200, JSON.stringify(tenantLogin.body));
          const denied = await api(
            route,
            'PUT',
            { shortName: 'Denied', longName: 'Denied' },
            tenantLogin.body.token,
          );
          assert.equal(denied.status, 403);

          const specialists = await api('/specialists', 'GET', undefined, adminToken);
          assert.equal(specialists.status, 200, JSON.stringify(specialists.body));
          assert.ok(specialists.body.length > 0);
          const regions = await api('/catalogs/regions', 'GET', undefined, adminToken);
          assert.equal(regions.status, 200, JSON.stringify(regions.body));
          const regionId = regions.body.items[0]?.id ?? null;
          const assignedRelations = await api(
            route,
            'PUT',
            {
              shortName: 'Relations assigned',
              longName: 'Relations assigned long name',
              address: 'Казань',
              displayName: 'Relations assigned',
              regionId,
              responsibleManagerId: specialists.body[0].id,
              isActive: true,
            },
            adminToken,
          );
          assert.equal(
            assignedRelations.status,
            200,
            JSON.stringify(assignedRelations.body),
          );
          const assignedForeignKeys = (
            await db.query(
              'SELECT "RegionId","ResponsibleManagerId" FROM public."TenantProfiles" WHERE "Id"=$1',
              [customerTenantId],
            )
          ).rows[0]!;
          assert.equal(assignedForeignKeys.ResponsibleManagerId, specialists.body[0].id);
          if (regionId) assert.equal(assignedForeignKeys.RegionId, regionId);

          const minimal = await api(
            route,
            'PUT',
            { shortName: 'Minimal update', longName: 'Minimal update long name' },
            adminToken,
          );
          assert.equal(minimal.status, 200, JSON.stringify(minimal.body));
          const replacedDefaults = (
            await db.query(
              `SELECT "ShortName","LongName","Address","DisplayName","SiteUrl","Description","INNNumber","KPPNumber","CommentNotes","Email","PhoneNumber","RegionId","ResponsibleManagerId","IsActive"
               FROM public."TenantProfiles" WHERE "Id"=$1`,
              [customerTenantId],
            )
          ).rows[0]!;
          assert.deepEqual(replacedDefaults, {
            ShortName: 'Minimal update',
            LongName: 'Minimal update long name',
            Address: null,
            DisplayName: null,
            SiteUrl: null,
            Description: null,
            INNNumber: null,
            KPPNumber: null,
            CommentNotes: null,
            Email: null,
            PhoneNumber: null,
            RegionId: null,
            ResponsibleManagerId: null,
            IsActive: false,
          });

          const permissiveFields = await api(
            route,
            'PUT',
            {
              shortName: 'Loose values',
              longName: 'Loose values long name',
              address: null,
              displayName: null,
              siteUrl: 'legacy plain text site',
              description: 'description',
              innNumber: '12345678901234567890',
              kppNumber: '123456789012345',
              commentNotes: 'note',
              email: 'legacy-email-value',
              phoneNumber: '1'.repeat(160),
              isActive: true,
            },
            adminToken,
          );
          assert.equal(
            permissiveFields.status,
            200,
            JSON.stringify(permissiveFields.body),
          );
          const storedLooseValues = (
            await db.query(
              'SELECT "SiteUrl","INNNumber","KPPNumber","Email","PhoneNumber","IsActive" FROM public."TenantProfiles" WHERE "Id"=$1',
              [customerTenantId],
            )
          ).rows[0]!;
          assert.equal(storedLooseValues.SiteUrl, 'legacy plain text site');
          assert.equal(storedLooseValues.INNNumber, '12345678901234567890');
          assert.equal(storedLooseValues.KPPNumber, '123456789012345');
          assert.equal(storedLooseValues.Email, 'legacy-email-value');
          assert.equal(storedLooseValues.PhoneNumber, '1'.repeat(160));
          assert.equal(storedLooseValues.IsActive, true);
          await db.query(
            `UPDATE public."TenantProfiles"
             SET "ShortName"=$2,"LongName"=$3,"Address"=$4,"DisplayName"=$5,
                 "SiteUrl"=$6,"Description"=$7,"INNNumber"=$8,"KPPNumber"=$9,
                 "CommentNotes"=$10,"Email"=$11,"PhoneNumber"=$12,"RegionId"=$13,
                 "ResponsibleManagerId"=$14,"IsActive"=$15
             WHERE "Id"=$1`,
            [
              customerTenantId,
              originalProfile.ShortName,
              originalProfile.LongName,
              originalProfile.Address,
              originalProfile.DisplayName,
              originalProfile.SiteUrl,
              originalProfile.Description,
              originalProfile.INNNumber,
              originalProfile.KPPNumber,
              originalProfile.CommentNotes,
              originalProfile.Email,
              originalProfile.PhoneNumber,
              originalProfile.RegionId,
              originalProfile.ResponsibleManagerId,
              originalProfile.IsActive,
            ],
          );
        },
      );
      await t.test(
        'customer profile create/read are scoped; update and delete use legacy profile IDs',
        async () => {
          const suffix = randomUUID().slice(0, 8);
          const loginName = 'profile-' + suffix;
          const shortPassword = await api(
            `/customers/${customerTenantId}/users`,
            'POST',
            {
              login: 'profile-short-password-' + suffix,
              password: 'lowercase',
              email: 'profile-short-password-' + suffix + '@test.example',
              firstName: 'Короткий',
              lastName: 'Пароль',
              jobPost: 'Пользователь',
            },
            adminToken,
          );
          assert.equal(shortPassword.status, 400, JSON.stringify(shortPassword.body));
          const created = await withLegacyPasswordEncryption(() =>
            api(
              `/customers/${customerTenantId}/users`,
              'POST',
              {
                login: loginName,
                password: 'Customer-Profile-Password!',
                email: loginName + '@test.example',
                firstName: 'Мария',
                lastName: 'Пользователь',
                middleName: 'Тестовна',
                phoneNumber: '+79991234567',
                phoneNumbers: ['+79991234567', '+78005553535'],
                jobPost: 'Бухгалтер',
                dateOfBirthDay: '1990-04-15',
              },
              adminToken,
            ),
          );
          assert.equal(created.status, 201, JSON.stringify(created.body));
          const userId = created.body.id as string;
          const optionalProfile = await api(
            `/customers/${customerTenantId}/users`,
            'POST',
            {
              login: 'profile-no-birthday-' + suffix,
              password: 'lowercase1',
              email: 'profile-no-birthday-' + suffix + '@test.example',
              firstName: 'Без',
              lastName: 'Даты',
              jobPost: 'Пользователь',
            },
            adminToken,
          );
          assert.equal(optionalProfile.status, 201, JSON.stringify(optionalProfile.body));
          const optionalProfileFields = await db.query(
            `SELECT p."DateOfBirthDay",u."PhoneNumber"
             FROM public."CustomerUserProfiles" p
             JOIN public."AbpUsers" u ON u."Id"=p."IdentityUserId"
             WHERE p."Id"=$1`,
            [optionalProfile.body.id],
          );
          assert.equal(optionalProfileFields.rowCount, 1);
          assert.equal(optionalProfileFields.rows[0]!.DateOfBirthDay, null);
          assert.equal(optionalProfileFields.rows[0]!.PhoneNumber, null);
          const removedOptionalProfile = await api(
            `/users/${optionalProfile.body.id}`,
            'DELETE',
            undefined,
            adminToken,
          );
          assert.equal(removedOptionalProfile.status, 200);
          const storedCustomerPassword = await db.query(
            'SELECT "ExtraProperties" FROM public."CustomerUserProfiles" WHERE "Id"=$1',
            [userId],
          );
          assert.equal(
            JSON.parse(storedCustomerPassword.rows[0]!.ExtraProperties).EncryptedPassword,
            'vDbsYrajsx8sNzDnVq/g9Wu9xM3gonsLTVLF5TTWh7Q=',
            'ABP AES-CBC encrypted password must match the reference vector.',
          );
          const profileDetails = await api(
            `/customers/${customerTenantId}/users/${userId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(profileDetails.status, 200, JSON.stringify(profileDetails.body));
          assert.equal(profileDetails.body.userName, loginName);
          assert.equal(profileDetails.body.jobPost, 'Бухгалтер');
          assert.equal(profileDetails.body.phoneNumber, '+79991234567');
          assert.deepEqual(profileDetails.body.phoneNumbers, [
            '+79991234567',
            '+78005553535',
          ]);
          assert.ok(profileDetails.body.creationTime);
          assert.ok(Object.hasOwn(profileDetails.body, 'tenantProfileDisplayName'));
          const updatedPhones = ['+74951234567', '+79991234567'];
          const phoneUpdate = await api(
            `/customers/${customerTenantId}/users/${userId}`,
            'PUT',
            {
              firstName: 'Мария',
              lastName: 'Пользователь',
              middleName: 'Тестовна',
              email: loginName + '@test.example',
              phoneNumber: updatedPhones[0],
              phoneNumbers: updatedPhones,
              jobPost: 'Бухгалтер',
              dateOfBirthDay: '1990-04-15',
              country: null,
              city: null,
              street: null,
              note: null,
            },
            adminToken,
          );
          assert.equal(phoneUpdate.status, 200, JSON.stringify(phoneUpdate.body));
          const updatedPhoneProfile = await api(
            `/customers/${customerTenantId}/users/${userId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(updatedPhoneProfile.body.phoneNumber, updatedPhones[0]);
          assert.deepEqual(updatedPhoneProfile.body.phoneNumbers, updatedPhones);
          const phoneStorage = await db.query(
            `SELECT u."PhoneNumber",u."PhoneNumberConfirmed",p."ExtraProperties"
             FROM public."CustomerUserProfiles" p
             JOIN public."AbpUsers" u ON u."Id"=p."IdentityUserId"
             WHERE p."Id"=$1`,
            [userId],
          );
          assert.equal(phoneStorage.rows[0]!.PhoneNumber, updatedPhones[0]);
          assert.equal(phoneStorage.rows[0]!.PhoneNumberConfirmed, false);
          assert.deepEqual(
            JSON.parse(phoneStorage.rows[0]!.ExtraProperties).PhoneNumbers,
            updatedPhones,
          );
          assert.equal(
            JSON.parse(phoneStorage.rows[0]!.ExtraProperties).EncryptedPassword,
            'vDbsYrajsx8sNzDnVq/g9Wu9xM3gonsLTVLF5TTWh7Q=',
            'Phone updates preserve the reversible password stored by the legacy service.',
          );
          const legacyPhone = '+74957654321';
          const legacyPhoneUpdate = await api(
            `/customers/${customerTenantId}/users/${userId}`,
            'PUT',
            {
              firstName: 'Мария',
              lastName: 'Пользователь',
              middleName: 'Тестовна',
              email: loginName + '@test.example',
              phoneNumber: legacyPhone,
              jobPost: 'Бухгалтер',
              dateOfBirthDay: '1990-04-15',
            },
            adminToken,
          );
          assert.equal(legacyPhoneUpdate.status, 200);
          const legacyPhoneProfile = await api(
            `/customers/${customerTenantId}/users/${userId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(legacyPhoneProfile.body.phoneNumber, legacyPhone);
          assert.deepEqual(legacyPhoneProfile.body.phoneNumbers, [legacyPhone]);
          const legacyPhoneStorage = await db.query(
            `SELECT u."PhoneNumber",p."ExtraProperties"
             FROM public."CustomerUserProfiles" p
             JOIN public."AbpUsers" u ON u."Id"=p."IdentityUserId"
             WHERE p."Id"=$1`,
            [userId],
          );
          assert.equal(legacyPhoneStorage.rows[0]!.PhoneNumber, legacyPhone);
          assert.equal(
            Object.hasOwn(
              JSON.parse(legacyPhoneStorage.rows[0]!.ExtraProperties),
              'PhoneNumbers',
            ),
            false,
            'A legacy single-phone update clears stale additional phone values.',
          );
          assert.equal(
            JSON.parse(legacyPhoneStorage.rows[0]!.ExtraProperties).EncryptedPassword,
            'vDbsYrajsx8sNzDnVq/g9Wu9xM3gonsLTVLF5TTWh7Q=',
          );
          const adminIdentity = await api('/auth/me', 'GET', undefined, adminToken);
          const userEventDate = '2026-04-15T00:00:00.000Z';
          const eventPath = `/customers/${customerTenantId}/users/${userId}/events`;
          const customerProfileLogin = await login(
            loginName,
            'Customer-Profile-Password!',
            customerTenantId,
          );
          assert.equal(customerProfileLogin.status, 200);
          const customerProfileIdentity = await api(
            '/auth/me',
            'GET',
            undefined,
            customerProfileLogin.body.token,
          );
          assert.equal(customerProfileIdentity.status, 200);
          assert.equal(
            customerProfileIdentity.body.permissions.includes('EmployeeManagement.Get'),
            false,
          );
          const profileDetailsWithoutEmployeeGrant = await api(
            `/customers/${customerTenantId}/users/${userId}`,
            'GET',
            undefined,
            customerProfileLogin.body.token,
          );
          assert.equal(
            profileDetailsWithoutEmployeeGrant.status,
            200,
            JSON.stringify(profileDetailsWithoutEmployeeGrant.body),
          );
          const userRatingsPath = `/customers/${customerTenantId}/users/${userId}/ratings`;
          assert.equal((await api(userRatingsPath, 'GET')).status, 401);
          const ratingsWithoutGrant = await api(
            userRatingsPath,
            'GET',
            undefined,
            customerProfileLogin.body.token,
          );
          assert.equal(ratingsWithoutGrant.status, 403);
          const ratingsEmpty = await api(userRatingsPath, 'GET', undefined, adminToken);
          assert.equal(ratingsEmpty.status, 200, JSON.stringify(ratingsEmpty.body));
          assert.deepEqual(ratingsEmpty.body, {
            average: null,
            count: 0,
            myRating: null,
            items: [],
          });
          assert.equal(
            (
              await api(
                userRatingsPath,
                'POST',
                { rating: 6, comment: 'Вне диапазона' },
                adminToken,
              )
            ).status,
            400,
          );
          const firstUserRating = await api(
            userRatingsPath,
            'POST',
            { rating: 4, comment: 'Быстро отвечает' },
            adminToken,
          );
          assert.equal(firstUserRating.status, 201, JSON.stringify(firstUserRating.body));
          assert.equal(firstUserRating.body.average, 4);
          assert.equal(firstUserRating.body.count, 1);
          assert.deepEqual(firstUserRating.body.myRating, {
            rating: 4,
            comment: 'Быстро отвечает',
          });
          assert.equal(firstUserRating.body.items[0].comment, 'Быстро отвечает');
          const updatedUserRating = await api(
            userRatingsPath,
            'POST',
            { rating: 5, comment: 'Вопрос решён' },
            adminToken,
          );
          assert.equal(updatedUserRating.status, 201);
          assert.equal(updatedUserRating.body.average, 5);
          assert.equal(
            updatedUserRating.body.count,
            1,
            'one reviewer updates their rating',
          );
          assert.deepEqual(updatedUserRating.body.myRating, {
            rating: 5,
            comment: 'Вопрос решён',
          });
          const usersWithRatings = await api(
            `/customers/${customerTenantId}/users?maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(usersWithRatings.status, 200);
          const ratedUser = usersWithRatings.body.items.find(
            (item: any) => item.id === userId,
          );
          assert.equal(ratedUser.averageRating, 5);
          assert.equal(ratedUser.ratingCount, 1);
          const persistedUserRating = await db.query(
            `SELECT "Rating", "Comment" FROM backend."CustomerUserRatings"
             WHERE "CustomerUserProfileId"=$1 AND "RaterUserId"=$2`,
            [userId, adminIdentity?.body?.id],
          );
          assert.equal(persistedUserRating.rowCount, 1);
          assert.equal(persistedUserRating.rows[0]!.Rating, 5);
          assert.equal(persistedUserRating.rows[0]!.Comment, 'Вопрос решён');
          assert.equal(
            (
              await api(
                userRatingsPath,
                'POST',
                { rating: 5, comment: 'Не разрешено' },
                customerProfileLogin.body.token,
              )
            ).status,
            403,
          );
          assert.equal(
            (
              await api(
                `/customers/${customerTenantId}/users/${randomUUID()}/ratings`,
                'GET',
                undefined,
                adminToken,
              )
            ).status,
            404,
          );
          assert.equal(
            (
              await api('/auth/me', 'GET', undefined, customerProfileLogin.body.token)
            ).body.permissions.includes('EmployeeManagement.Get'),
            false,
          );
          assert.equal(
            (
              await api(eventPath, 'POST', {
                title: 'Без сессии',
                eventDate: userEventDate,
              })
            ).status,
            401,
          );
          const eventWithoutEmployeeGrant = await api(
            eventPath,
            'POST',
            { title: 'Без права профиля', eventDate: userEventDate },
            customerProfileLogin.body.token,
          );
          assert.equal(
            eventWithoutEmployeeGrant.status,
            201,
            JSON.stringify(eventWithoutEmployeeGrant.body),
          );
          assert.equal(eventWithoutEmployeeGrant.body.tenantId, customerTenantId);
          const userEvent = await api(
            eventPath,
            'POST',
            {
              title: 'Встреча с пользователем',
              description: 'Сверка сценария из карточки',
              eventDate: userEventDate,
              tenantId: customerTenantId,
            },
            adminToken,
          );
          assert.equal(userEvent.status, 201, JSON.stringify(userEvent.body));
          const savedUserEvent = await db.query(
            `SELECT "Title", "Description", "TenantId"::text AS "TenantId",
                    to_char("EventDate", 'YYYY-MM-DD HH24:MI:SS') AS "EventDate",
                    "CreatorId"::text AS "CreatorId", "EventType", "TicketId"
             FROM public."Events" WHERE "Id"=$1`,
            [userEvent.body.id],
          );
          assert.deepEqual(savedUserEvent.rows[0], {
            Title: 'Встреча с пользователем',
            Description: 'Сверка сценария из карточки',
            TenantId: customerTenantId,
            EventDate: '2026-04-15 00:00:00',
            CreatorId: adminIdentity.body.id,
            EventType: 0,
            TicketId: null,
          });
          const eventForWrongProfile = await api(
            `/customers/${customerTenantId}/users/${randomUUID()}/events`,
            'POST',
            { title: 'Не должно сохраниться', eventDate: userEventDate },
            adminToken,
          );
          assert.equal(eventForWrongProfile.status, 404);
          const identity = await api(
            `/users/customer-profiles/${userId}/identity`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(identity.status, 200, JSON.stringify(identity.body));
          assert.equal(identity.body.id, userId);
          assert.equal(identity.body.userName, loginName);
          assert.equal(identity.body.email, loginName + '@kv.system');
          assert.equal(Object.hasOwn(identity.body, 'passwordHash'), false);
          const createdUserProfileState = await db.query(
            `SELECT p."FirstName", p."LastName", p."MiddleName", p."JobPost",
                    to_char(p."DateOfBirthDay", 'YYYY-MM-DD') AS "DateOfBirthDay",
                    p."Email", p."Country", p."City", p."Street",
                    p."Note", p."UserAvatarFileId", p."TenantId",
                    u."Name", u."Surname", u."Email" AS "IdentityEmail", u."PhoneNumber",
                    u."IsActive", u."TenantId" AS "UserTenantId"
             FROM public."CustomerUserProfiles" p
             JOIN public."AbpUsers" u ON u."Id" = p."IdentityUserId"
             WHERE p."Id" = $1`,
            [userId],
          );
          assert.deepEqual(createdUserProfileState.rows[0], {
            FirstName: 'Мария',
            LastName: 'Пользователь',
            MiddleName: 'Тестовна',
            JobPost: 'Бухгалтер',
            DateOfBirthDay: '1990-04-15',
            Email: loginName + '@test.example',
            Country: null,
            City: null,
            Street: null,
            Note: null,
            UserAvatarFileId: null,
            TenantId: customerTenantId,
            Name: 'Мария',
            Surname: 'Пользователь',
            IdentityEmail: loginName + '@kv.system',
            PhoneNumber: legacyPhone,
            IsActive: true,
            UserTenantId: customerTenantId,
          });
          const legacyClearPhone = await api(
            `/customers/${customerTenantId}/users/${userId}`,
            'PUT',
            {
              firstName: 'Мария',
              lastName: 'Пользователь',
              middleName: 'Тестовна',
              email: loginName + '@test.example',
              jobPost: 'Бухгалтер',
              dateOfBirthDay: '1990-04-15',
            },
            adminToken,
          );
          assert.equal(legacyClearPhone.status, 200);
          const legacyClearedProfile = await api(
            `/customers/${customerTenantId}/users/${userId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(legacyClearedProfile.body.phoneNumber, null);
          assert.deepEqual(legacyClearedProfile.body.phoneNumbers, []);
          const legacyClearedStorage = await db.query(
            `SELECT p."ExtraProperties",u."PhoneNumber"
             FROM public."CustomerUserProfiles" p
             JOIN public."AbpUsers" u ON u."Id"=p."IdentityUserId"
             WHERE p."Id"=$1`,
            [userId],
          );
          assert.equal(legacyClearedStorage.rows[0]!.PhoneNumber, null);
          assert.equal(
            Object.hasOwn(
              JSON.parse(legacyClearedStorage.rows[0]!.ExtraProperties),
              'PhoneNumbers',
            ),
            false,
          );
          assert.equal(
            JSON.parse(legacyClearedStorage.rows[0]!.ExtraProperties).EncryptedPassword,
            'vDbsYrajsx8sNzDnVq/g9Wu9xM3gonsLTVLF5TTWh7Q=',
          );
          const activeSessionHash = randomUUID() + randomUUID();
          await db.query(
            `INSERT INTO backend.auth_sessions ("token_hash","user_id","tenant_id","security_stamp","expires_at")
             SELECT $1,"Id","TenantId","SecurityStamp",now()+interval '1 hour' FROM public."AbpUsers" WHERE "Id"=$2`,
            [activeSessionHash, userId],
          );
          const customerTenantIdentities = await api(
            `/users/identities?tenantId=${customerTenantId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(customerTenantIdentities.status, 200);
          assert.ok(
            customerTenantIdentities.body.some(
              (item: any) => item.id === userId && item.userName === loginName,
            ),
          );
          const identityDirectory = await api(
            `/users/identity-directory?tenantId=${customerTenantId}&skip=0&take=10&search=${encodeURIComponent(loginName)}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(identityDirectory.status, 200);
          assert.equal(identityDirectory.body.totalCount, 1);
          assert.equal(identityDirectory.body.items[0].id, userId);
          assert.equal(identityDirectory.body.items[0].hasCustomerProfile, true);
          assert.equal(identityDirectory.body.items[0].hasEmployeeProfile, false);
          const assignedRoles = await api(
            `/users/customer-profiles/${userId}/roles`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(assignedRoles.status, 200);
          assert.ok(assignedRoles.body.some((role: any) => role.name === 'Клиент'));
          const originalPassword = await withLegacyPasswordEncryption(() =>
            api(
              `/users/customer-profiles/${userId}/password`,
              'GET',
              undefined,
              adminToken,
            ),
          );
          assert.equal(originalPassword.status, 200);
          assert.equal(originalPassword.body, 'Customer-Profile-Password!');
          const alternateProfileId = randomUUID();
          const createdAlternateProfile = await api(
            '/users/customer-profiles',
            'POST',
            {
              id: alternateProfileId,
              identityUserId: userId,
              tenantId: customerTenantId,
              firstName: 'Профиль',
              lastName: 'С отдельным ID',
              middleName: 'Отчество',
              jobPost: 'Аналитик',
              dateOfBirthDay: '1984-02-29',
              country: 'Россия',
              city: 'Казань',
              street: 'Улица тестовая, 1',
              note: 'Профиль создан для существующей Identity записи',
            },
            adminToken,
          );
          assert.equal(createdAlternateProfile.status, 201);
          const tenantActorLogin = await api('/auth/login', 'POST', {
            userName: loginName,
            password: 'Customer-Profile-Password!',
            tenantId: customerTenantId,
          });
          assert.equal(tenantActorLogin.status, 200);
          const tenantProfileCreateDenied = await api(
            '/users/customer-profiles',
            'POST',
            {
              id: randomUUID(),
              identityUserId: userId,
              tenantId: customerTenantId,
              firstName: 'Tenant',
            },
            tenantActorLogin.body.token,
          );
          assert.equal(tenantProfileCreateDenied.status, 403);
          const directProfileState = await db.query(
            `SELECT "IdentityUserId", "FirstName", "LastName", "MiddleName", "JobPost",
                    to_char("DateOfBirthDay", 'YYYY-MM-DD') AS "DateOfBirthDay",
                    "Email", "Country", "City", "Street", "Note", "TenantId"
             FROM public."CustomerUserProfiles" WHERE "Id"=$1`,
            [alternateProfileId],
          );
          assert.equal(directProfileState.rowCount, 1);
          assert.deepEqual(directProfileState.rows[0], {
            IdentityUserId: userId,
            FirstName: 'Профиль',
            LastName: 'С отдельным ID',
            MiddleName: 'Отчество',
            JobPost: 'Аналитик',
            DateOfBirthDay: '1984-02-29',
            Email: null,
            Country: 'Россия',
            City: 'Казань',
            Street: 'Улица тестовая, 1',
            Note: 'Профиль создан для существующей Identity записи',
            TenantId: customerTenantId,
          });
          assert.ok(
            (
              await db.query(
                'SELECT "CreatorId" FROM public."CustomerUserProfiles" WHERE "Id"=$1',
                [alternateProfileId],
              )
            ).rows[0]!.CreatorId,
          );
          const alternateProfileDetails = await api(
            `/customers/${customerTenantId}/users/${alternateProfileId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(alternateProfileDetails.status, 200);
          assert.equal(alternateProfileDetails.body.id, alternateProfileId);
          assert.equal(alternateProfileDetails.body.identityUserId, userId);
          const profileBeforeBlock = await db.query(
            'SELECT "LastModificationTime" FROM public."CustomerUserProfiles" WHERE "Id"=$1',
            [alternateProfileId],
          );
          const blockByProfileId = await api(
            `/users/customer-profiles/${alternateProfileId}/active`,
            'PUT',
            { active: false },
            adminToken,
          );
          assert.equal(blockByProfileId.status, 200);
          const profileAfterBlock = await db.query(
            'SELECT "LastModificationTime" FROM public."CustomerUserProfiles" WHERE "Id"=$1',
            [alternateProfileId],
          );
          assert.ok(profileAfterBlock.rows[0]!.LastModificationTime);
          if (profileBeforeBlock.rows[0]!.LastModificationTime) {
            assert.ok(
              new Date(profileAfterBlock.rows[0]!.LastModificationTime).getTime() >
                new Date(profileBeforeBlock.rows[0]!.LastModificationTime).getTime(),
            );
          }
          const blockActualizationDay = (
            await db.query<{ Day: string }>(
              `SELECT to_char("LastModificationTime", 'YYYY-MM-DD') AS "Day"
               FROM public."CustomerUserProfiles" WHERE "Id"=$1`,
              [alternateProfileId],
            )
          ).rows[0]!.Day;
          const listedAfterBlock = await api(
            `/users?searchActualizationTime=${blockActualizationDay}&searchFullName=${encodeURIComponent('С')}&maxResultCount=50`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            listedAfterBlock.status,
            200,
            JSON.stringify(listedAfterBlock.body),
          );
          assert.ok(
            listedAfterBlock.body.items.some(
              (item: any) => item.id === alternateProfileId,
            ),
            JSON.stringify(listedAfterBlock.body.items),
          );
          assert.equal(
            (
              await db.query('SELECT "IsActive" FROM public."AbpUsers" WHERE "Id"=$1', [
                userId,
              ])
            ).rows[0]!.IsActive,
            false,
          );
          assert.equal(
            (
              await db.query(
                'SELECT "revoked_at" FROM backend.auth_sessions WHERE "token_hash"=$1',
                [activeSessionHash],
              )
            ).rows[0]!.revoked_at,
            null,
            'legacy profile block updates activity without explicitly revoking sessions',
          );
          assert.equal(
            (
              await db.query(
                `SELECT count(*)::int AS count FROM public."AbpSecurityLogs" WHERE "Action" IN ('UserBlocked','UserUnblocked') AND "ExtraProperties"::jsonb ->> 'targetId'=$1`,
                [userId],
              )
            ).rows[0]!.count,
            0,
            'legacy profile block/unblock does not write Identity security logs',
          );
          const unblockByProfileId = await api(
            `/users/customer-profiles/${alternateProfileId}/active`,
            'PUT',
            { active: true },
            adminToken,
          );
          assert.equal(unblockByProfileId.status, 200);
          const profileAfterUnblock = await db.query(
            'SELECT "LastModificationTime" FROM public."CustomerUserProfiles" WHERE "Id"=$1',
            [alternateProfileId],
          );
          assert.ok(profileAfterUnblock.rows[0]!.LastModificationTime);
          assert.ok(
            new Date(profileAfterUnblock.rows[0]!.LastModificationTime).getTime() >
              new Date(profileAfterBlock.rows[0]!.LastModificationTime).getTime(),
          );
          const alternateProfileIdentity = await api(
            `/users/customer-profiles/${alternateProfileId}/identity`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(alternateProfileIdentity.status, 200);
          assert.equal(alternateProfileIdentity.body.id, userId);
          const alternateProfileRoles = await api(
            `/users/customer-profiles/${alternateProfileId}/roles`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(alternateProfileRoles.status, 200);
          assert.ok(
            alternateProfileRoles.body.some((role: any) => role.name === 'Клиент'),
          );
          await db.query('UPDATE public."AbpUsers" SET "IsActive"=false WHERE "Id"=$1', [
            userId,
          ]);
          const colleagues = await api(
            `/users/colleagues/${userId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(colleagues.status, 200, JSON.stringify(colleagues.body));
          assert.ok(colleagues.body.some((item: any) => item.id === alternateProfileId));
          assert.ok(!colleagues.body.some((item: any) => item.id === userId));
          assert.equal(
            colleagues.body.find((item: any) => item.id === alternateProfileId).isActive,
            false,
            'inactive customer users remain in the legacy colleagues result',
          );
          await db.query('UPDATE public."AbpUsers" SET "IsActive"=true WHERE "Id"=$1', [
            userId,
          ]);
          const foreignTenantId = randomUUID();
          const foreignProfileId = randomUUID();
          try {
            await db.query(
              `INSERT INTO public."AbpTenants" ("Id","Name","CreationTime") VALUES ($1,$2,now())`,
              [foreignTenantId, `foreign-${foreignTenantId.slice(0, 8)}`],
            );
            await db.query(
              `INSERT INTO public."TenantProfiles" ("Id","ShortName","LongName","CreationTime") VALUES ($1,$2,$3,now())`,
              [
                foreignTenantId,
                `foreign-${foreignTenantId.slice(0, 8)}`,
                'Foreign fixture',
              ],
            );
            await db.query(
              `INSERT INTO public."CustomerUserProfiles" ("Id","IdentityUserId","TenantId","CreationTime") VALUES ($1,$2,$3,now())`,
              [foreignProfileId, userId, foreignTenantId],
            );
            const sameTenantColleagues = await api(
              `/users/colleagues/${userId}`,
              'GET',
              undefined,
              adminToken,
            );
            assert.equal(sameTenantColleagues.status, 200);
            assert.ok(
              !sameTenantColleagues.body.some(
                (item: any) => item.id === foreignProfileId,
              ),
              'the legacy colleagues query excludes profiles from other tenants',
            );
          } finally {
            await db.query('DELETE FROM public."CustomerUserProfiles" WHERE "Id"=$1', [
              foreignProfileId,
            ]);
            await db.query('DELETE FROM public."TenantProfiles" WHERE "Id"=$1', [
              foreignTenantId,
            ]);
            await db.query('DELETE FROM public."AbpTenants" WHERE "Id"=$1', [
              foreignTenantId,
            ]);
          }
          let deletedColleagueProfileId = '';
          let deletedColleagueIdentityId = '';
          const deletedColleagueAliasId = randomUUID();
          try {
            const suffix = randomUUID().slice(0, 8);
            const deletedColleague = await withLegacyPasswordEncryption(() =>
              api(
                `/customers/${customerTenantId}/users`,
                'POST',
                {
                  login: `deleted-colleague-${suffix}`,
                  password: 'Deleted-Colleague-Password!1',
                  email: `deleted-colleague-${suffix}@test.example`,
                  firstName: 'Удалённый',
                  lastName: 'Коллега',
                },
                adminToken,
              ),
            );
            assert.equal(
              deletedColleague.status,
              201,
              JSON.stringify(deletedColleague.body),
            );
            deletedColleagueProfileId = deletedColleague.body.id as string;
            const deletedColleagueIdentity = await db.query<{
              IdentityUserId: string;
            }>(
              `SELECT "IdentityUserId" FROM public."CustomerUserProfiles" WHERE "Id"=$1`,
              [deletedColleagueProfileId],
            );
            deletedColleagueIdentityId = deletedColleagueIdentity.rows[0]!.IdentityUserId;
            await db.query(
              `INSERT INTO public."CustomerUserProfiles" ("Id","IdentityUserId","TenantId","CreationTime") VALUES ($1,$2,$3,now())`,
              [deletedColleagueAliasId, deletedColleagueIdentityId, customerTenantId],
            );
            await db.query(
              `UPDATE public."AbpUsers" SET "IsDeleted"=true WHERE "Id"=$1`,
              [deletedColleagueIdentityId],
            );
            const colleaguesWithoutDeletedIdentity = await api(
              `/users/colleagues/${userId}`,
              'GET',
              undefined,
              adminToken,
            );
            assert.equal(colleaguesWithoutDeletedIdentity.status, 200);
            assert.ok(
              !colleaguesWithoutDeletedIdentity.body.some(
                (item: any) => item.id === deletedColleagueAliasId,
              ),
              'the colleague result excludes profiles linked to deleted Identity users',
            );
          } finally {
            if (deletedColleagueIdentityId) {
              await db.query(
                `UPDATE public."AbpUsers" SET "IsDeleted"=false WHERE "Id"=$1`,
                [deletedColleagueIdentityId],
              );
            }
            await db.query('DELETE FROM public."CustomerUserProfiles" WHERE "Id"=$1', [
              deletedColleagueAliasId,
            ]);
            if (deletedColleagueProfileId) {
              await api(
                `/customers/${customerTenantId}/users/${deletedColleagueProfileId}`,
                'DELETE',
                undefined,
                adminToken,
              );
            }
          }
          const missingIdentityColleagues = await api(
            `/users/colleagues/${randomUUID()}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(missingIdentityColleagues.status, 200);
          assert.deepEqual(missingIdentityColleagues.body, []);
          const noLegacyPassword = await api(
            `/users/customer-profiles/${alternateProfileId}/password`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(noLegacyPassword.status, 200);
          assert.equal(noLegacyPassword.body, 'Пароль не задан');
          await db.query('DELETE FROM public."CustomerUserProfiles" WHERE "Id"=$1', [
            alternateProfileId,
          ]);
          const legacyFilters: Array<[string, string]> = [
            ['searchFirstName', 'Мария'],
            ['searchMiddleName', 'Тестовна'],
            ['searchDateOfBirthDay', '1990-04-15'],
            ['searchJobPost', 'Бухгалтер'],
          ];
          for (const [field, value] of legacyFilters) {
            const filtered = await api(
              `/customers/${customerTenantId}/users?${field}=${encodeURIComponent(value)}&maxResultCount=10`,
              'GET',
              undefined,
              adminToken,
            );
            assert.equal(filtered.status, 200, JSON.stringify(filtered.body));
            assert.ok(
              filtered.body.items.some((item: any) => item.id === userId),
              `${field}=${value} should include the created profile`,
            );
          }
          const defaultPageSize = await api(
            `/customers/${customerTenantId}/users?skipCount=0&maxResultCount=0&sorting=jobPost%20asc`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(defaultPageSize.status, 200);
          assert.equal(defaultPageSize.body.totalCount, 2);
          assert.equal(defaultPageSize.body.items.length, 2);
          const sortedJobPosts = defaultPageSize.body.items.map(
            (item: any) => item.jobPost ?? '',
          );
          assert.deepEqual(
            sortedJobPosts,
            [...sortedJobPosts].sort((left: string, right: string) =>
              left.localeCompare(right),
            ),
          );
          const multiColumnSort = await api(
            `/customers/${customerTenantId}/users?sorting=jobPost%20desc,firstName%20asc&maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(multiColumnSort.status, 200);
          assert.deepEqual(
            multiColumnSort.body.items.map((item: any) => item.jobPost),
            ['Директор', 'Бухгалтер'],
          );
          const invalidBirthdaySearch = await api(
            `/customers/${customerTenantId}/users?searchDateOfBirthDay=not-a-date&maxResultCount=10`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(invalidBirthdaySearch.status, 200);
          assert.equal(invalidBirthdaySearch.body.totalCount, 2);
          const firstAvatarBytes = Buffer.from([
            137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0,
          ]);
          const missingAvatar = await api(
            `/customers/${customerTenantId}/users/${userId}/avatar`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(missingAvatar.status, 204);
          const firstAvatarUpload = await apiImage(
            `/customers/${customerTenantId}/users/${userId}/avatar`,
            adminToken,
            firstAvatarBytes,
          );
          assert.equal(
            firstAvatarUpload.status,
            201,
            JSON.stringify(firstAvatarUpload.body),
          );
          const objectsBeforeFailedReplacement = [...storedObjects.keys()].sort();
          await db.query(`
            CREATE OR REPLACE FUNCTION backend.test_reject_customer_avatar_metadata()
            RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
              IF NEW."FileName" = 'rollback-avatar.png' THEN
                RAISE EXCEPTION 'injected customer avatar metadata failure';
              END IF;
              RETURN NEW;
            END $$;
            CREATE TRIGGER test_reject_customer_avatar_metadata
            BEFORE INSERT ON public."UploadedFiles"
            FOR EACH ROW EXECUTE FUNCTION backend.test_reject_customer_avatar_metadata();
          `);
          const failedReplacement = await apiImage(
            `/customers/${customerTenantId}/users/${userId}/avatar`,
            adminToken,
            Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 9, 8, 7]),
            'rollback-avatar.png',
          );
          assert.equal(failedReplacement.status, 500);
          await db.query(`
            DROP TRIGGER test_reject_customer_avatar_metadata ON public."UploadedFiles";
            DROP FUNCTION backend.test_reject_customer_avatar_metadata();
          `);
          assert.deepEqual(
            [...storedObjects.keys()].sort(),
            objectsBeforeFailedReplacement,
            'failed metadata transaction compensates the already-written S3 object',
          );
          const avatarAfterFailedReplacement = await db.query(
            `SELECT "UserAvatarFileId" FROM public."CustomerUserProfiles" WHERE "Id"=$1`,
            [userId],
          );
          assert.equal(
            avatarAfterFailedReplacement.rows[0]!.UserAvatarFileId,
            firstAvatarUpload.body.id,
            'failed replacement preserves the previous profile avatar',
          );
          const objectsBeforeS3Failure = new Set(storedObjects.keys());
          failNextS3PutAfterStore = true;
          failNextS3Delete = true;
          const failedS3UploadBytes = Buffer.from([
            137, 80, 78, 71, 13, 10, 26, 10, 6, 5, 4,
          ]);
          const failedS3Upload = await apiImage(
            `/customers/${customerTenantId}/users/${userId}/avatar`,
            adminToken,
            failedS3UploadBytes,
            's3-rollback-avatar.png',
          );
          assert.equal(failedS3Upload.status, 500);
          const orphanedS3Keys = [...storedObjects.keys()].filter(
            (key) => !objectsBeforeS3Failure.has(key),
          );
          assert.equal(
            orphanedS3Keys.length,
            1,
            'failed S3 PUT after persistence leaves only the injected object pending cleanup',
          );
          assert.deepEqual(storedObjects.get(orphanedS3Keys[0]!), failedS3UploadBytes);
          const failedS3FileId = orphanedS3Keys[0]!.split('/').at(-1)!;
          const failedS3Metadata = await db.query(
            `SELECT 1 FROM public."UploadedFiles" WHERE "Id"=$1`,
            [failedS3FileId],
          );
          assert.equal(failedS3Metadata.rowCount, 0);
          const failedS3Job = await db.query<{
            Payload: { id: string; tenantId: string; container: string };
          }>(
            `SELECT "Payload" FROM public."NextJobs"
             WHERE "Kind"='file.delete-if-unreferenced' AND "DedupeKey"=$1`,
            [`customer-user-avatar-upload-rollback:${failedS3FileId}`],
          );
          assert.equal(failedS3Job.rowCount, 1);
          assert.deepEqual(failedS3Job.rows[0]!.Payload, {
            id: failedS3FileId,
            tenantId: customerTenantId,
            container: 'public',
          });
          const avatarAfterS3Failure = await db.query(
            `SELECT "UserAvatarFileId" FROM public."CustomerUserProfiles" WHERE "Id"=$1`,
            [userId],
          );
          assert.equal(
            avatarAfterS3Failure.rows[0]!.UserAvatarFileId,
            firstAvatarUpload.body.id,
            'failed S3 upload and compensation preserve the previous avatar',
          );
          const firstAvatarRead = await fetch(
            `${base}/api/customers/${customerTenantId}/users/${userId}/avatar`,
            { headers: { Authorization: `Bearer ${adminToken}` } },
          );
          assert.equal(firstAvatarRead.status, 200);
          assert.equal(firstAvatarRead.headers.get('content-type'), 'image/png');
          assert.deepEqual(
            Buffer.from(await firstAvatarRead.arrayBuffer()),
            firstAvatarBytes,
          );
          const customerAvatarSession = await login(
            loginName,
            'Customer-Profile-Password!',
            customerTenantId,
          );
          assert.equal(
            customerAvatarSession.status,
            200,
            JSON.stringify(customerAvatarSession.body),
          );
          const legacyAvatarActor = await api(
            '/auth/me',
            'GET',
            undefined,
            customerAvatarSession.body.token,
          );
          assert.ok(!legacyAvatarActor.body.permissions.includes('UserManagement.Edit'));
          assert.ok(
            !legacyAvatarActor.body.permissions.includes('EmployeeManagement.Edit'),
          );
          const legacyAvatarByFileId = await rawApi(
            `/assets/public/${firstAvatarUpload.body.id}`,
            customerAvatarSession.body.token,
          );
          assert.equal(legacyAvatarByFileId.status, 200);
          assert.equal(legacyAvatarByFileId.headers.get('content-type'), 'image/jpeg');
          assert.equal(
            legacyAvatarByFileId.headers.get('cache-control'),
            'private, no-store',
          );
          assert.deepEqual(
            Buffer.from(await legacyAvatarByFileId.arrayBuffer()),
            firstAvatarBytes,
          );
          const compatibilityAvatarRead = await fetch(
            `${base}/api/customers/users/by-identity/${userId}/avatar`,
            { headers: { Authorization: `Bearer ${adminToken}` } },
          );
          assert.equal(compatibilityAvatarRead.status, 200);
          assert.deepEqual(
            Buffer.from(await compatibilityAvatarRead.arrayBuffer()),
            firstAvatarBytes,
          );
          const legacyUploadBytes = Buffer.from('legacy raw avatar payload');
          const legacyUpload = await apiImage(
            `/app/customer-user-profiles/upload-avatar/${userId}`,
            customerAvatarSession.body.token,
            legacyUploadBytes,
            'legacy-avatar.bin',
            'request',
            'application/octet-stream',
          );
          assert.equal(legacyUpload.status, 204);
          const legacyAvatarFile = (
            await db.query<{
              UserAvatarFileId: string;
              FileName: string;
              ContentType: string;
              SizeInBytes: string;
              CreatorId: string;
              StorageProvider: string | null;
              Title: string;
            }>(
              `SELECT p."UserAvatarFileId", f."FileName", f."ContentType",
                      f."SizeInBytes"::text, f."CreatorId", f."StorageProvider", f."Title"
               FROM public."CustomerUserProfiles" p
               JOIN public."UploadedFiles" f ON f."Id"=p."UserAvatarFileId"
               WHERE p."Id"=$1`,
              [userId],
            )
          ).rows[0]!;
          assert.equal(legacyAvatarFile.FileName, 'legacy-avatar.bin');
          assert.equal(legacyAvatarFile.ContentType, 'application/octet-stream');
          assert.equal(legacyAvatarFile.SizeInBytes, String(legacyUploadBytes.length));
          assert.equal(legacyAvatarFile.CreatorId, userId);
          assert.equal(legacyAvatarFile.StorageProvider, null);
          assert.match(legacyAvatarFile.Title, /^legacy-avatar\.bin от /);
          const localStoryBlobId = randomUUID();
          await db.query(
            `INSERT INTO public."Stories"("Id","CoverImageUrl","OrderIndex","Status","CreationTime")
             VALUES($1,$2,1,1,now())`,
            [
              localStoryBlobId,
              `https://legacy.example/api/content/stories/${localStoryBlobId}?v=1`,
            ],
          );
          const localBlobReferences = await collectLocalServerBlobReferences(db);
          assert.ok(
            localBlobReferences.some(
              (reference) =>
                reference.id === legacyAvatarFile.UserAvatarFileId &&
                reference.container === 'public' &&
                reference.tenantId === customerTenantId &&
                !reference.scopeMissing,
            ),
            'Local file migration resolves customer avatar scope from its legacy creator.',
          );
          assert.ok(
            localBlobReferences.some(
              (reference) =>
                reference.id === localStoryBlobId &&
                reference.container === 'stories' &&
                reference.tenantId === null,
            ),
            'Local story assets resolve from the legacy content URL into the host key scope.',
          );
          await db.query('DELETE FROM public."Stories" WHERE "Id"=$1', [
            localStoryBlobId,
          ]);
          assert.ok(
            storedObjects
              .get(
                `/public-files/tenants/${customerTenantId}/${legacyAvatarFile.UserAvatarFileId}`,
              )
              ?.equals(legacyUploadBytes),
            'The compatibility endpoint stores the unvalidated stream under CurrentTenant.',
          );
          assert.ok(
            storedObjects.has(
              `/public-files/tenants/${customerTenantId}/${firstAvatarUpload.body.id}`,
            ),
            'The legacy upload does not delete the previous blob.',
          );
          assert.equal(
            (
              await db.query(
                `SELECT 1 FROM public."NextJobs" WHERE "Kind"='file.delete-if-unreferenced' AND "DedupeKey"=$1`,
                [
                  `customer-user-avatar-replaced:${firstAvatarUpload.body.id}:${legacyAvatarFile.UserAvatarFileId}`,
                ],
              )
            ).rowCount,
            0,
          );
          const legacyHostUploadBytes = Buffer.from('host upload into tenant profile');
          const legacyHostUpload = await apiImage(
            `/app/customer-user-profiles/upload-avatar/${userId}`,
            adminToken,
            legacyHostUploadBytes,
            'host-legacy-avatar.bin',
            'request',
            'application/octet-stream',
          );
          assert.equal(legacyHostUpload.status, 204);
          const legacyHostAvatarFile = (
            await db.query<{ UserAvatarFileId: string; CreatorId: string }>(
              `SELECT p."UserAvatarFileId", f."CreatorId"
               FROM public."CustomerUserProfiles" p
               JOIN public."UploadedFiles" f ON f."Id"=p."UserAvatarFileId"
               WHERE p."Id"=$1`,
              [userId],
            )
          ).rows[0]!;
          assert.equal(legacyHostAvatarFile.CreatorId, hostAdminId);
          assert.ok(
            storedObjects
              .get(`/public-files/host/${legacyHostAvatarFile.UserAvatarFileId}`)
              ?.equals(legacyHostUploadBytes),
            'Disabling IMultiTenant finds the tenant profile while CurrentTenant keeps the host blob key.',
          );
          assert.ok(
            storedObjects.has(
              `/public-files/tenants/${customerTenantId}/${legacyAvatarFile.UserAvatarFileId}`,
            ),
            'A second legacy upload also leaves the previously referenced blob behind.',
          );
          const replacementAvatarBytes = Buffer.from([
            137, 80, 78, 71, 13, 10, 26, 10, 1, 0, 0, 0,
          ]);
          const replacementAvatar = await apiImage(
            `/customers/${customerTenantId}/users/${userId}/avatar`,
            adminToken,
            replacementAvatarBytes,
          );
          assert.equal(replacementAvatar.status, 201);
          assert.notEqual(replacementAvatar.body.id, firstAvatarUpload.body.id);
          assert.ok(
            (
              await db.query(
                `SELECT "Payload" FROM public."NextJobs" WHERE "Kind"='file.delete-if-unreferenced' AND "DedupeKey"=$1`,
                [
                  `customer-user-avatar-replaced:${legacyHostAvatarFile.UserAvatarFileId}:${replacementAvatar.body.id}`,
                ],
              )
            ).rowCount,
          );
          const invalidAvatar = await apiImage(
            `/customers/${customerTenantId}/users/${userId}/avatar`,
            adminToken,
            Buffer.from('not an image'),
          );
          assert.equal(invalidAvatar.status, 400);
          const currentYear = new Date().getUTCFullYear();
          const birthdays = await api(
            `/users/birthdays?start=${currentYear}-04-15&end=${currentYear}-04-15`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(birthdays.status, 200, JSON.stringify(birthdays.body));
          assert.ok(birthdays.body.some((item: any) => item.Id === userId));
          const outsideBirthdayRange = await api(
            `/users/birthdays?start=${currentYear}-04-16&end=${currentYear}-04-16`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(outsideBirthdayRange.status, 200);
          assert.ok(!outsideBirthdayRange.body.some((item: any) => item.Id === userId));
          const tenantBirthdaySession = await login(
            loginName,
            'Customer-Profile-Password!',
            customerTenantId,
          );
          assert.equal(tenantBirthdaySession.status, 200);
          assert.equal(
            (
              await api(
                `/users/birthdays?start=${currentYear}-04-15&end=${currentYear}-04-15`,
                'GET',
                undefined,
                tenantBirthdaySession.body.token,
              )
            ).status,
            403,
          );
          await db.query(
            'UPDATE public."AbpUsers" SET "PhoneNumberConfirmed"=true WHERE "Id"=$1',
            [userId],
          );
          const updated = await api(
            `/customers/${customerTenantId}/users/${userId}`,
            'PUT',
            {
              firstName: 'Мария Александровна',
              lastName: 'Пользователь',
              middleName: 'Тестовна',
              jobPost: 'Главный бухгалтер',
              dateOfBirthDay: '1990-04-15',
              phoneNumber: '+79990001122',
              email: loginName + '@updated.test',
              country: 'Россия',
              city: 'Москва',
              street: 'Тестовая, 1',
              note: 'Проверка обновления профиля',
            },
            adminToken,
          );
          assert.equal(updated.status, 200, JSON.stringify(updated.body));
          const updatedPhoneConfirmation = await db.query(
            'SELECT "PhoneNumberConfirmed" FROM public."AbpUsers" WHERE "Id"=$1',
            [userId],
          );
          assert.equal(
            updatedPhoneConfirmation.rows[0]!.PhoneNumberConfirmed,
            false,
            'Legacy customer user update clears PhoneNumberConfirmed.',
          );
          const onlineProfile = await api(
            `/customers/${customerTenantId}/users/${userId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(onlineProfile.status, 200, JSON.stringify(onlineProfile.body));
          assert.equal(onlineProfile.body.isOnline, true);
          assert.ok(onlineProfile.body.lastSeenAt);
          await db.query(
            `UPDATE backend.user_presence
             SET last_activity_at = now() - interval '6 minutes'
             WHERE user_id = $1`,
            [userId],
          );
          const offlineProfile = await api(
            `/customers/${customerTenantId}/users/${userId}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(offlineProfile.status, 200, JSON.stringify(offlineProfile.body));
          assert.equal(offlineProfile.body.isOnline, false);
          assert.ok(
            Date.now() - new Date(offlineProfile.body.lastSeenAt).getTime() >= 5 * 60_000,
          );
          const profile = (
            await db.query(
              `SELECT "FirstName","LastName","MiddleName","JobPost","Email","Country","City","Street","Note",
                      to_char("DateOfBirthDay",'YYYY-MM-DD') AS "Birthday","UserAvatarFileId"
               FROM public."CustomerUserProfiles" WHERE "Id"=$1`,
              [userId],
            )
          ).rows[0]!;
          assert.equal(profile.FirstName, 'Мария Александровна');
          assert.equal(profile.LastName, 'Пользователь');
          assert.equal(profile.MiddleName, 'Тестовна');
          assert.equal(profile.JobPost, 'Главный бухгалтер');
          assert.equal(profile.Email, loginName + '@updated.test');
          assert.equal(profile.Country, 'Россия');
          assert.equal(profile.City, 'Москва');
          assert.equal(profile.Street, 'Тестовая, 1');
          assert.equal(profile.Note, 'Проверка обновления профиля');
          assert.equal(profile.Birthday, '1990-04-15');
          assert.equal(profile.UserAvatarFileId, replacementAvatar.body.id);
          const selfAvatarBytes = Buffer.from([
            137, 80, 78, 71, 13, 10, 26, 10, 2, 0, 0, 0,
          ]);
          const selfAvatarUpload = await apiImage(
            `/customers/${customerTenantId}/users/${userId}/avatar`,
            tenantBirthdaySession.body.token,
            selfAvatarBytes,
          );
          assert.equal(
            selfAvatarUpload.status,
            201,
            JSON.stringify(selfAvatarUpload.body),
          );
          const crossTenantAvatarUpload = await apiImage(
            `/customers/${randomUUID()}/users/${userId}/avatar`,
            tenantBirthdaySession.body.token,
            selfAvatarBytes,
          );
          assert.equal(crossTenantAvatarUpload.status, 404);
          const identityAfterProfileUpdate = await db.query(
            'SELECT "Name","Surname","PhoneNumber" FROM public."AbpUsers" WHERE "Id"=$1',
            [userId],
          );
          assert.equal(identityAfterProfileUpdate.rows[0]!.Name, 'Мария');
          assert.equal(identityAfterProfileUpdate.rows[0]!.Surname, 'Пользователь');
          assert.equal(identityAfterProfileUpdate.rows[0]!.PhoneNumber, '+79990001122');
          const profileByUserName = await api(
            `/users/customer-profile?userName=${encodeURIComponent(loginName)}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            profileByUserName.status,
            200,
            JSON.stringify(profileByUserName.body),
          );
          assert.equal(profileByUserName.body.IdentityUserId, userId);
          assert.equal(profileByUserName.body.UserName, loginName);
          assert.equal(profileByUserName.body.PhoneNumber, '+79990001122');
          const expectedTenantDisplayName = await db.query<{
            DisplayName: string | null;
          }>('SELECT "DisplayName" FROM public."TenantProfiles" WHERE "Id"=$1', [
            customerTenantId,
          ]);
          assert.equal(
            profileByUserName.body.TenantProfileDisplayName,
            expectedTenantDisplayName.rows[0]!.DisplayName,
          );
          const missingProfileByUserName = await api(
            '/users/customer-profile?userName=missing-' + randomUUID(),
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(missingProfileByUserName.status, 200);
          assert.equal(missingProfileByUserName.body, null);
          const missingUserName = await api(
            '/users/customer-profile',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(missingUserName.status, 400);
          const priorSession = await login(
            loginName,
            'Customer-Profile-Password!',
            customerTenantId,
          );
          assert.equal(priorSession.status, 200);
          const oidcGrantId = randomUUID();
          const oidcAccessTokenId = randomUUID();
          const oidcRefreshTokenId = randomUUID();
          const oidcSessionId = randomUUID();
          const unrelatedGrantId = randomUUID();
          await db.query(
            `INSERT INTO backend.oidc_provider_models (model,id,payload) VALUES
             ('Grant',$1,$2::jsonb),('AccessToken',$3,$4::jsonb),
             ('RefreshToken',$5,$6::jsonb),('Session',$7,$8::jsonb),
             ('Grant',$9,$10::jsonb)`,
            [
              oidcGrantId,
              JSON.stringify({ accountId: userId, clientId: 'Server_PublicWeb' }),
              oidcAccessTokenId,
              JSON.stringify({ grantId: oidcGrantId, accountId: userId }),
              oidcRefreshTokenId,
              JSON.stringify({ grantId: oidcGrantId, accountId: userId }),
              oidcSessionId,
              JSON.stringify({ accountId: userId }),
              unrelatedGrantId,
              JSON.stringify({ accountId: randomUUID(), clientId: 'Server_PublicWeb' }),
            ],
          );
          const replacementPassword = 'Customer-Profile-Reset-Password!2026';
          const resetPassword = await withLegacyPasswordEncryption(() =>
            api(
              `/users/customer-profiles/${userId}/password`,
              'PUT',
              { newPassword: replacementPassword },
              adminToken,
            ),
          );
          assert.equal(resetPassword.status, 200, JSON.stringify(resetPassword.body));
          const remainingOidcState = await db.query(
            `SELECT count(*)::int AS count FROM backend.oidc_provider_models
             WHERE id = ANY($1::text[])`,
            [[oidcGrantId, oidcAccessTokenId, oidcRefreshTokenId, oidcSessionId]],
          );
          assert.equal(
            remainingOidcState.rows[0]!.count,
            0,
            'password reset revokes grants, tokens and SSO session',
          );
          assert.equal(
            (
              await db.query(
                "SELECT 1 FROM backend.oidc_provider_models WHERE model='Grant' AND id=$1",
                [unrelatedGrantId],
              )
            ).rowCount,
            1,
            "password reset preserves another account's grant",
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, priorSession.body.token)).status,
            401,
          );
          const revealedReplacementPassword = await withLegacyPasswordEncryption(() =>
            api(
              `/users/customer-profiles/${userId}/password`,
              'GET',
              undefined,
              adminToken,
            ),
          );
          assert.equal(revealedReplacementPassword.body, replacementPassword);
          assert.equal(
            (await login(loginName, 'Customer-Profile-Password!', customerTenantId))
              .status,
            401,
          );
          const authenticated = await login(
            loginName,
            replacementPassword,
            customerTenantId,
          );
          assert.equal(authenticated.status, 200);
          const tenantProfileByUserName = await api(
            `/users/customer-profile?userName=${encodeURIComponent(loginName)}`,
            'GET',
            undefined,
            authenticated.body.token,
          );
          assert.equal(tenantProfileByUserName.status, 200);
          assert.equal(tenantProfileByUserName.body.IdentityUserId, userId);
          const beforeCustomerDelete = await db.query(
            `SELECT "IsActive", "SecurityStamp",
                    (SELECT count(*)::int FROM backend.auth_sessions s WHERE s."user_id"=u."Id" AND s."revoked_at" IS NULL) AS "ActiveSessionCount"
             FROM public."AbpUsers" u WHERE u."Id"=$1`,
            [userId],
          );
          const removed = await api(
            `/customers/${randomUUID()}/users/${userId}`,
            'DELETE',
            undefined,
            adminToken,
          );
          assert.equal(removed.status, 200, JSON.stringify(removed.body));
          assert.equal(
            (await login(loginName, replacementPassword, customerTenantId)).status,
            401,
          );
          assert.equal(
            (
              await db.query('SELECT "IsDeleted" FROM public."AbpUsers" WHERE "Id"=$1', [
                userId,
              ])
            ).rows[0]!.IsDeleted,
            true,
          );
          const afterCustomerDelete = await db.query(
            `SELECT "IsActive", "SecurityStamp",
                    (SELECT count(*)::int FROM backend.auth_sessions s WHERE s."user_id"=u."Id" AND s."revoked_at" IS NULL) AS "ActiveSessionCount"
             FROM public."AbpUsers" u WHERE u."Id"=$1`,
            [userId],
          );
          assert.equal(
            afterCustomerDelete.rows[0]!.IsActive,
            beforeCustomerDelete.rows[0]!.IsActive,
            'legacy repository soft-delete does not change Identity activity',
          );
          assert.equal(
            afterCustomerDelete.rows[0]!.SecurityStamp,
            beforeCustomerDelete.rows[0]!.SecurityStamp,
            'legacy repository soft-delete does not rotate the Identity security stamp',
          );
          assert.equal(
            afterCustomerDelete.rows[0]!.ActiveSessionCount,
            beforeCustomerDelete.rows[0]!.ActiveSessionCount,
            'legacy application service does not explicitly revoke sessions',
          );
          assert.equal(
            (
              await db.query(
                'SELECT 1 FROM public."CustomerUserProfiles" WHERE "Id"=$1',
                [userId],
              )
            ).rowCount,
            0,
          );
        },
      );
      await t.test(
        'host user directory uses tenant profile search and creates tenant accounts through NestJS',
        async () => {
          const suffix = randomUUID().slice(0, 8);
          const created = await api(
            '/users',
            'POST',
            {
              userName: 'directory-' + suffix,
              password: 'a',
              email: 'directory-' + suffix + '@test.example',
              firstName: 'Ольга',
              lastName: 'Сотрудник',
              middleName: 'Тестовна',
              jobPost: 'Аналитик',
              dateOfBirth: '1991-04-15',
              tenantId: customerTenantId,
            },
            adminToken,
          );
          assert.equal(created.status, 201, JSON.stringify(created.body));
          const createdIdentity = await db.query(
            `SELECT "TenantId","Email","LockoutEnabled" FROM public."AbpUsers" WHERE "Id"=$1`,
            [created.body.id],
          );
          assert.equal(createdIdentity.rowCount, 1);
          assert.equal(createdIdentity.rows[0]!.TenantId, customerTenantId);
          assert.equal(
            createdIdentity.rows[0]!.Email,
            'directory-' + suffix + '@test.example',
          );
          assert.equal(createdIdentity.rows[0]!.LockoutEnabled, false);
          const createdPassword = await db.query(
            `SELECT "PasswordHash" FROM public."AbpUsers" WHERE "Id"=$1`,
            [created.body.id],
          );
          assert.equal(
            (await verifyPassword('a', createdPassword.rows[0]!.PasswordHash)).valid,
            true,
          );
          const list = await api(
            `/users?searchJobPost=${encodeURIComponent('Аналитик')}&maxResultCount=50`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(list.status, 200, JSON.stringify(list.body));
          const listedUser = list.body.items.find(
            (item: any) => item.userName === 'directory-' + suffix,
          );
          assert.ok(listedUser);
          assert.equal(listedUser.fullName, 'Сотрудник Тестовна Ольга');
          const profile = await api(
            `/users/${created.body.id}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(profile.status, 200, JSON.stringify(profile.body));
          assert.equal(profile.body.lastName, 'Сотрудник');
          assert.equal(profile.body.firstName, 'Ольга');
          assert.equal(profile.body.middleName, 'Тестовна');
          assert.equal(profile.body.dateOfBirthDay.slice(0, 10), '1991-04-15');
          assert.equal(profile.body.tenantId, customerTenantId);
          const legacyCustomerDtoFields = await db.query(
            `SELECT "DisplayName" FROM public."TenantProfiles" WHERE "Id"=$1`,
            [customerTenantId],
          );
          assert.equal(
            profile.body.tenantProfileDisplayName,
            legacyCustomerDtoFields.rows[0]!.DisplayName,
          );
          assert.equal(profile.body.userEmail, 'directory-' + suffix + '@test.example');
          assert.equal(profile.body.email, null);
          assert.equal(profile.body.inn, null);
          assert.equal(profile.body.kpp, null);
          assert.equal(profile.body.site, null);
          assert.equal(Object.hasOwn(profile.body, 'creatorId'), true);
          assert.equal(Object.hasOwn(profile.body, 'lastModifierId'), true);
          const createdUserRoles = await db.query(
            `SELECT "RoleId" FROM public."AbpUserRoles" WHERE "UserId"=$1`,
            [created.body.id],
          );
          assert.equal(createdUserRoles.rowCount, 0);
          const createdUserSecurityLog = await db.query(
            `SELECT 1 FROM public."AbpSecurityLogs" WHERE "Action"='UserCreated' AND "ExtraProperties"::jsonb ->> 'targetId'=$1`,
            [created.body.id],
          );
          assert.equal(createdUserSecurityLog.rowCount, 0);
          await db.query(
            'UPDATE public."CustomerUserProfiles" SET "LastModificationTime"=$1 WHERE "Id"=$2',
            ['2026-06-15 12:00:00', created.body.id],
          );
          const byActualizationDay = await api(
            `/users?searchActualizationTime=2026-06-15&searchFullName=${encodeURIComponent('Сотрудник')}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(
            byActualizationDay.status,
            200,
            JSON.stringify(byActualizationDay.body),
          );
          assert.equal(byActualizationDay.body.totalCount, 1);
          const anotherActualizationDay = await api(
            `/users?searchActualizationTime=2026-06-16&searchFullName=${encodeURIComponent('Сотрудник')}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(anotherActualizationDay.status, 200);
          assert.equal(anotherActualizationDay.body.totalCount, 0);
          const invalidActualizationDay = await api(
            `/users?searchActualizationTime=not-a-date`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(invalidActualizationDay.status, 400);
          const byLastName = await api(
            `/users?searchFullName=${encodeURIComponent('Сотрудник')}&maxResultCount=50`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(byLastName.status, 200, JSON.stringify(byLastName.body));
          assert.ok(
            byLastName.body.items.some(
              (item: any) => item.userName === 'directory-' + suffix,
            ),
          );
          const byFullName = await api(
            `/users?searchFullName=${encodeURIComponent('Сотрудник Ольга Тестовна')}&maxResultCount=50`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(byFullName.status, 200, JSON.stringify(byFullName.body));
          assert.ok(
            byFullName.body.items.some(
              (item: any) => item.userName === 'directory-' + suffix,
            ),
            JSON.stringify(byFullName.body.items),
          );
          const managerLogin = 'user-manager-' + suffix;
          const manager = await api(
            '/employees',
            'POST',
            {
              login: managerLogin,
              password: 'User-Manager-Password!',
              email: managerLogin + '@test.example',
              firstName: 'Ирина',
              lastName: 'Менеджер',
              roleNames: [],
            },
            adminToken,
          );
          assert.equal(manager.status, 201, JSON.stringify(manager.body));
          await db.query(
            'UPDATE public."TenantProfiles" SET "ResponsibleManagerId"=$1 WHERE "Id"=$2',
            [manager.body.id, customerTenantId],
          );
          const myUsers = await api(
            `/users?searchResponsibleManagerId=${manager.body.identityUserId}&maxResultCount=50`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(myUsers.status, 200, JSON.stringify(myUsers.body));
          assert.ok(
            myUsers.body.items.some(
              (item: any) => item.userName === 'directory-' + suffix,
            ),
            JSON.stringify(myUsers.body.items),
          );
          assert.equal(
            (
              await db.query(
                'SELECT "Email", "IsActive" FROM public."AbpUsers" WHERE "Id"=$1',
                [created.body.id],
              )
            ).rows[0]!.Email,
            'directory-' + suffix + '@test.example',
          );
          const blocked = await api(
            `/access/users/${created.body.id}/active`,
            'PUT',
            { active: false },
            adminToken,
          );
          assert.equal(blocked.status, 200, JSON.stringify(blocked.body));
          const blockedProfile = await api(
            `/users/${created.body.id}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(blockedProfile.body.isActive, false);
          const unblocked = await api(
            `/access/users/${created.body.id}/active`,
            'PUT',
            { active: true },
            adminToken,
          );
          assert.equal(unblocked.status, 200, JSON.stringify(unblocked.body));

          const deleted = await api(
            `/users/${created.body.id}`,
            'DELETE',
            undefined,
            adminToken,
          );
          assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
          assert.equal(
            (
              await db.query(
                'SELECT 1 FROM public."CustomerUserProfiles" WHERE "Id"=$1',
                [created.body.id],
              )
            ).rowCount,
            0,
          );
          assert.equal(
            (
              await db.query('SELECT "IsDeleted" FROM public."AbpUsers" WHERE "Id"=$1', [
                created.body.id,
              ])
            ).rows[0]!.IsDeleted,
            false,
            'legacy UsersAppService deletes the customer profile without deleting the linked Identity user',
          );
          const deleteMissingProfile = await api(
            `/users/${randomUUID()}`,
            'DELETE',
            undefined,
            adminToken,
          );
          assert.equal(deleteMissingProfile.status, 200);
          assert.deepEqual(deleteMissingProfile.body, { success: true });
        },
      );
      await t.test(
        'host employee directory creates searchable host Identity users and employee profiles through NestJS',
        async () => {
          const suffix = randomUUID().slice(0, 8);
          const loginName = 'employee-' + suffix;
          const password = 'Employee-Directory-Password!';
          const previousEncryption = {
            enabled: process.env.LEGACY_PASSWORD_ENCRYPTION_ENABLED,
            key: process.env.LEGACY_PASSWORD_ENCRYPTION_KEY,
            salt: process.env.LEGACY_ENCRYPTION_SALT_BASE64,
            iv: process.env.LEGACY_ENCRYPTION_IV_BASE64,
          };
          process.env.LEGACY_PASSWORD_ENCRYPTION_ENABLED = 'true';
          process.env.LEGACY_PASSWORD_ENCRYPTION_KEY = 'test-only-encryption-key';
          process.env.LEGACY_ENCRYPTION_SALT_BASE64 =
            Buffer.from('test-only-salt').toString('base64');
          process.env.LEGACY_ENCRYPTION_IV_BASE64 = Buffer.alloc(16, 7).toString(
            'base64',
          );
          const created = await api(
            '/employees',
            'POST',
            {
              login: loginName,
              password,
              email: loginName + '@test.example',
              firstName: 'Анна',
              lastName: 'Петрова',
              middleName: 'Ивановна',
              jobPost: 'Менеджер',
              department: 'Юридический отдел',
              personalPhone: '+79990000002',
              workPhone: '+79990000001',
              birthday: '1990-05-04T00:00:00.000Z',
              employmentStartDate: '2020-03-01T00:00:00.000Z',
              employmentEndDate: '2025-03-01T00:00:00.000Z',
              roleNames: [],
            },
            adminToken,
          );
          assert.equal(created.status, 201, JSON.stringify(created.body));
          employeeAvatarProfileId = created.body.id;
          employeeAvatarIdentityId = created.body.identityUserId;
          const availableRole = await db.query(
            'SELECT "Name" FROM public."AbpRoles" WHERE "TenantId" IS NULL ORDER BY "Name" LIMIT 1',
          );
          if (availableRole.rowCount) {
            const roleName = availableRole.rows[0]!.Name as string;
            const roleAssignedEmployee = await api(
              '/employees',
              'POST',
              {
                login: 'employee-role-' + suffix,
                password,
                roleNames: [roleName.toLowerCase(), roleName, roleName],
              },
              adminToken,
            );
            assert.equal(
              roleAssignedEmployee.status,
              201,
              JSON.stringify(roleAssignedEmployee.body),
            );
            assert.deepEqual(
              (
                await api(
                  `/employees/${roleAssignedEmployee.body.id}/roles`,
                  'GET',
                  undefined,
                  adminToken,
                )
              ).body,
              [roleName],
              'Identity role assignment is case-insensitive and duplicate assignment is idempotent.',
            );
          }
          const missingRoleEmployee = await api(
            '/employees',
            'POST',
            {
              login: 'employee-missing-role-' + suffix,
              password,
              roleNames: ['missing-role-' + suffix],
            },
            adminToken,
          );
          assert.equal(
            missingRoleEmployee.status,
            201,
            'The legacy CreateEmployee page ignores AddToRoleAsync failures and still creates the employee.',
          );
          assert.deepEqual(
            (
              await api(
                `/employees/${missingRoleEmployee.body.id}/roles`,
                'GET',
                undefined,
                adminToken,
              )
            ).body,
            [],
          );
          const list = await api(
            `/employees?searchLastName=${encodeURIComponent('Петрова')}&maxResultCount=50`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(list.status, 200, JSON.stringify(list.body));
          assert.ok(
            list.body.items.some(
              (item: any) =>
                item.id === created.body.id &&
                item.login === loginName &&
                item.department === 'Юридический отдел',
            ),
          );
          const createdEmployeeDetails = await api(
            `/employees/${created.body.id}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(createdEmployeeDetails.body.department, 'Юридический отдел');
          assert.equal(createdEmployeeDetails.body.personalPhone, '+79990000002');
          assert.equal(createdEmployeeDetails.body.workPhone, '+79990000001');
          assert.equal(
            createdEmployeeDetails.body.employmentStartDate,
            '2020-03-01T00:00:00.000Z',
          );
          assert.equal(
            createdEmployeeDetails.body.employmentEndDate,
            '2025-03-01T00:00:00.000Z',
          );
          const activeSearch = await api(
            `/employees?search=${encodeURIComponent('Петрова')}&searchByActive=active`,
            'GET',
            undefined,
            adminToken,
          );
          assert.ok(
            activeSearch.body.items.some((item: any) => item.id === created.body.id),
          );
          await db.query('UPDATE public."AbpUsers" SET "IsActive"=false WHERE "Id"=$1', [
            created.body.identityUserId,
          ]);
          const inactiveSearch = await api(
            `/employees?search=${encodeURIComponent('Петрова')}&searchByActive=inactive`,
            'GET',
            undefined,
            adminToken,
          );
          assert.ok(
            inactiveSearch.body.items.some((item: any) => item.id === created.body.id),
          );
          await db.query('UPDATE public."AbpUsers" SET "IsActive"=true WHERE "Id"=$1', [
            created.body.identityUserId,
          ]);
          const employeeExcel = await rawApi(
            `/reports/employees?search=${encodeURIComponent('Петрова')}&searchByActive=active`,
            adminToken,
          );
          assert.equal(employeeExcel.status, 200);
          assert.match(
            employeeExcel.headers.get('content-type') ?? '',
            /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/,
          );
          const employeeWorkbook = new ExcelJS.Workbook();
          const employeeWorkbookBytes = Buffer.from(await employeeExcel.arrayBuffer());
          await employeeWorkbook.xlsx.load(
            employeeWorkbookBytes as unknown as Parameters<
              typeof employeeWorkbook.xlsx.load
            >[0],
          );
          assert.equal(
            employeeWorkbook.worksheets[0]?.getCell('C2').text,
            'Юридический отдел',
          );
          const updatedEmployee = await api(
            `/employees/${created.body.id}`,
            'PUT',
            {
              firstName: 'Анна',
              lastName: 'Петрова',
              middleName: 'Ивановна',
              jobPost: 'Менеджер',
              birthday: '1990-05-04T00:00:00.000Z',
              email: loginName + '@test.example',
              department: 'Юридический отдел 2',
              personalPhone: '+79990000003',
              workPhone: '+79990000004',
              employmentStartDate: '2021-04-02T00:00:00.000Z',
              employmentEndDate: null,
            },
            adminToken,
          );
          assert.equal(updatedEmployee.status, 200, JSON.stringify(updatedEmployee.body));
          assert.equal(updatedEmployee.body.department, 'Юридический отдел 2');
          assert.equal(updatedEmployee.body.personalPhone, '+79990000003');
          assert.equal(updatedEmployee.body.workPhone, '+79990000004');
          assert.equal(
            updatedEmployee.body.employmentStartDate,
            '2021-04-02T00:00:00.000Z',
          );
          assert.equal(updatedEmployee.body.employmentEndDate, null);
          assert.ok(
            (await api('/employees/all', 'GET', undefined, adminToken)).body.some(
              (item: any) => item.id === created.body.id,
            ),
          );
          assert.ok(
            (await api('/employees/active', 'GET', undefined, adminToken)).body.some(
              (item: any) => item.id === created.body.id,
            ),
          );
          assert.equal(
            (
              await api(
                `/employees/by-username/${loginName}`,
                'GET',
                undefined,
                adminToken,
              )
            ).body.id,
            created.body.id,
          );
          const stored = await db.query(
            'SELECT u."TenantId",u."Email" AS identity_email,e."Email" AS profile_email,e."Birthday" FROM public."AbpUsers" u JOIN public."EmployeeProfiles" e ON e."IdentityUserId"=u."Id" WHERE e."Id"=$1',
            [created.body.id],
          );
          assert.equal(stored.rowCount, 1);
          assert.equal(stored.rows[0]!.TenantId, null);
          assert.equal(stored.rows[0]!.identity_email, loginName + '@kv.system');
          assert.equal(stored.rows[0]!.profile_email, loginName + '@test.example');
          const noOptionalFieldsLogin = 'employee-minimal-' + suffix;
          const noOptionalFields = await api(
            '/employees',
            'POST',
            {
              login: noOptionalFieldsLogin,
              password,
              phone: '+79990000002',
              roleNames: [],
            },
            adminToken,
          );
          assert.equal(
            noOptionalFields.status,
            201,
            JSON.stringify(noOptionalFields.body),
          );
          const noOptionalFieldsStored = await db.query(
            'SELECT e."Email",e."JobPost",e."Birthday"::text AS "BirthdayText" FROM public."EmployeeProfiles" e WHERE e."Id"=$1',
            [noOptionalFields.body.id],
          );
          assert.equal(noOptionalFieldsStored.rows[0]!.Email, null);
          assert.equal(noOptionalFieldsStored.rows[0]!.JobPost, null);
          assert.equal(
            noOptionalFieldsStored.rows[0]!.BirthdayText.slice(0, 10),
            '0001-01-01',
            'Null Razor DateTime? converts to the legacy DateTime.MinValue DTO default.',
          );
          assert.equal(
            (
              await api(
                `/employees/by-identity/${created.body.identityUserId}`,
                'GET',
                undefined,
                adminToken,
              )
            ).body.id,
            created.body.id,
          );
          const identityProfile = await api(
            `/users/by-identity/${created.body.identityUserId}/profile`,
            'POST',
            undefined,
            adminToken,
          );
          assert.equal(identityProfile.status, 201, JSON.stringify(identityProfile.body));
          assert.equal(identityProfile.body.Id, created.body.identityUserId);
          assert.equal(identityProfile.body.FirstName, 'Анна');
          const identityProfileRead = await api(
            `/users/by-identity/${created.body.identityUserId}/profile`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(identityProfileRead.status, 200);
          assert.equal(
            identityProfileRead.body.IdentityUserId,
            created.body.identityUserId,
          );
          await db.query(
            'UPDATE public."AbpUsers" SET "PhoneNumberConfirmed"=true WHERE "Id"=$1',
            [created.body.identityUserId],
          );
          const identityProfileUpdate = await api(
            `/users/by-identity/${created.body.identityUserId}/profile`,
            'PATCH',
            {
              email: loginName + '@profile.test',
              firstName: 'Анна Мария',
              lastName: 'Петрова',
              phone: '+79990000002',
              middleName: 'Ивановна',
              jobPost: 'Старший менеджер',
              birthday: '1990-05-04T00:00:00.000Z',
              country: 'Россия',
              city: 'Москва',
              street: 'Профильная, 2',
              note: 'Обновление по Identity ID',
            },
            adminToken,
          );
          assert.equal(identityProfileUpdate.status, 200);
          assert.equal(identityProfileUpdate.body.JobPost, 'Старший менеджер');
          const identityPhoneConfirmation = await db.query(
            'SELECT "PhoneNumberConfirmed" FROM public."AbpUsers" WHERE "Id"=$1',
            [created.body.identityUserId],
          );
          assert.equal(
            identityPhoneConfirmation.rows[0]!.PhoneNumberConfirmed,
            false,
            'Legacy customer profile update resets phone confirmation even when the phone is unchanged.',
          );
          const identitySpecialists = await api(
            '/users/specialists',
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(identitySpecialists.status, 200);
          assert.ok(
            identitySpecialists.body.some(
              (profile: any) => profile.Id === created.body.identityUserId,
            ),
          );
          await db.query('UPDATE public."AbpUsers" SET "IsActive"=false WHERE "Id"=$1', [
            created.body.identityUserId,
          ]);
          const inactiveIdentitySpecialists = await api(
            '/users/specialists',
            'GET',
            undefined,
            adminToken,
          );
          assert.ok(
            inactiveIdentitySpecialists.body.some(
              (profile: any) => profile.Id === created.body.identityUserId,
            ),
            'legacy customer-user specialist list includes inactive, non-deleted accounts',
          );
          const activeEmployeeSpecialists = await api(
            '/specialists',
            'GET',
            undefined,
            adminToken,
          );
          assert.ok(
            !activeEmployeeSpecialists.body.some(
              (profile: any) => profile.id === created.body.id,
            ),
            'employee specialist directory excludes inactive accounts',
          );
          await db.query('UPDATE public."AbpUsers" SET "IsActive"=true WHERE "Id"=$1', [
            created.body.identityUserId,
          ]);
          const defaultAvatarBytes = await readFile(resolve('assets/default-avatar.png'));
          const avatar = await fetch(`${base}/api/employees/${created.body.id}/avatar`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          });
          assert.equal(avatar.status, 200);
          assert.equal(avatar.headers.get('content-type'), 'application/octet-stream');
          assert.equal(avatar.headers.get('cache-control'), 'public, max-age=180');
          assert.deepEqual(Buffer.from(await avatar.arrayBuffer()), defaultAvatarBytes);
          const missingAvatar = await fetch(
            `${base}/api/employees/${randomUUID()}/avatar`,
            { headers: { Authorization: `Bearer ${adminToken}` } },
          );
          assert.equal(missingAvatar.status, 200);
          assert.equal(missingAvatar.headers.get('cache-control'), 'public, max-age=180');
          assert.deepEqual(
            Buffer.from(await missingAvatar.arrayBuffer()),
            defaultAvatarBytes,
          );
          const firstAvatarBytes = Buffer.from([
            137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0,
          ]);
          const firstAvatarUpload = await apiImage(
            `/employees/${created.body.id}/avatar`,
            adminToken,
            firstAvatarBytes,
          );
          assert.equal(
            firstAvatarUpload.status,
            201,
            JSON.stringify(firstAvatarUpload.body),
          );
          assert.ok(
            storedObjects.has(`/employee-avatars/${firstAvatarUpload.body.id}`),
            'Employee avatar bytes must use the dedicated legacy bucket and root object key.',
          );
          assert.equal(
            storedObjects.has(`/public-files/host/${firstAvatarUpload.body.id}`),
            false,
          );
          const firstAvatarRead = await fetch(
            `${base}/api/employees/${created.body.id}/avatar`,
            { headers: { Authorization: `Bearer ${adminToken}` } },
          );
          assert.equal(firstAvatarRead.status, 200);
          assert.equal(
            firstAvatarRead.headers.get('content-type'),
            'application/octet-stream',
          );
          assert.equal(
            firstAvatarRead.headers.get('cache-control'),
            'public, max-age=180',
          );
          assert.deepEqual(
            Buffer.from(await firstAvatarRead.arrayBuffer()),
            firstAvatarBytes,
          );
          const tenantEmployeeProfileId = randomUUID();
          const tenantEmployeeGrantId = randomUUID();
          await db.query(
            `INSERT INTO public."EmployeeProfiles" ("Id","IdentityUserId","ExtraProperties","ConcurrencyStamp","CreationTime")
             VALUES ($1,$2,'{}',$3,now())`,
            [tenantEmployeeProfileId, clientId, randomUUID()],
          );
          await db.query(
            `INSERT INTO public."AbpPermissionGrants" ("Id","TenantId","Name","ProviderName","ProviderKey")
             VALUES ($1,$2,'EmployeeProfileManagement.Get','U',$3)`,
            [tenantEmployeeGrantId, tenants[0], clientId],
          );
          const tenantAvatarSession = await login(
            'client',
            clientInput.password,
            tenants[0],
          );
          assert.equal(tenantAvatarSession.status, 200);
          for (const avatarPath of [
            `/employees/${created.body.id}/avatar`,
            `/employees/by-identity/${created.body.identityUserId}/avatar`,
          ]) {
            const tenantScopedAvatar = await fetch(`${base}/api${avatarPath}`, {
              headers: { Authorization: `Bearer ${tenantAvatarSession.body.token}` },
            });
            assert.equal(tenantScopedAvatar.status, 200);
            assert.deepEqual(
              Buffer.from(await tenantScopedAvatar.arrayBuffer()),
              defaultAvatarBytes,
              'ordinary employee avatar routes retain the current tenant filter',
            );
          }
          const tenantEmployeeWithoutAvatar = await fetch(
            `${base}/api/assets/public-avatar/${tenantEmployeeProfileId}`,
            { headers: { Authorization: `Bearer ${tenantAvatarSession.body.token}` } },
          );
          assert.equal(
            tenantEmployeeWithoutAvatar.status,
            500,
            'Legacy File(null, image/jpeg) fails while executing the file result.',
          );
          const missingEmployeeAvatar = await fetch(
            `${base}/api/assets/public-avatar/${randomUUID()}`,
            { headers: { Authorization: `Bearer ${tenantAvatarSession.body.token}` } },
          );
          assert.equal(
            missingEmployeeAvatar.status,
            500,
            'Legacy GetEmployeeByIdAsync returns null and the controller dereferences it.',
          );
          const missingPublicAvatar = await fetch(
            `${base}/api/assets/public/${randomUUID()}`,
            { headers: { Authorization: `Bearer ${tenantAvatarSession.body.token}` } },
          );
          assert.equal(
            missingPublicAvatar.status,
            500,
            'Legacy File(null, image/jpeg) fails for an absent public blob.',
          );
          storedObjects.set(
            `/public-files/host/${firstAvatarUpload.body.id}`,
            firstAvatarBytes,
          );
          await db.query(
            'UPDATE public."EmployeeProfiles" SET "UserAvatarFileId"=$1 WHERE "Id"=$2',
            [firstAvatarUpload.body.id, tenantEmployeeProfileId],
          );
          const tenantAvatarBytes = Buffer.from('tenant scoped avatar object');
          storedObjects.set(
            `/public-files/tenants/${tenants[0]}/${firstAvatarUpload.body.id}`,
            tenantAvatarBytes,
          );
          const tenantPublicAvatar = await fetch(
            `${base}/api/assets/public-avatar/${tenantEmployeeProfileId}`,
            { headers: { Authorization: `Bearer ${tenantAvatarSession.body.token}` } },
          );
          const crossTenantPublicAvatar = await fetch(
            `${base}/api/assets/public-avatar/${created.body.id}`,
            { headers: { Authorization: `Bearer ${tenantAvatarSession.body.token}` } },
          );
          await db.query('DELETE FROM public."AbpPermissionGrants" WHERE "Id"=$1', [
            tenantEmployeeGrantId,
          ]);
          await db.query('DELETE FROM public."EmployeeProfiles" WHERE "Id"=$1', [
            tenantEmployeeProfileId,
          ]);
          storedObjects.delete(
            `/public-files/tenants/${tenants[0]}/${firstAvatarUpload.body.id}`,
          );
          assert.equal(tenantPublicAvatar.status, 200);
          assert.deepEqual(
            Buffer.from(await tenantPublicAvatar.arrayBuffer()),
            tenantAvatarBytes,
          );
          assert.equal(crossTenantPublicAvatar.status, 200);
          assert.deepEqual(
            Buffer.from(await crossTenantPublicAvatar.arrayBuffer()),
            tenantAvatarBytes,
            'Legacy EmployeeProfile lookup is global, while the blob key stays in the caller current tenant.',
          );
          const legacyPublicAvatarRead = await fetch(
            `${base}/api/assets/public-avatar/${created.body.id}`,
            { headers: { Authorization: `Bearer ${adminToken}` } },
          );
          assert.equal(legacyPublicAvatarRead.status, 200);
          assert.equal(legacyPublicAvatarRead.headers.get('content-type'), 'image/jpeg');
          assert.equal(
            legacyPublicAvatarRead.headers.get('cache-control'),
            'private, no-store',
          );
          assert.deepEqual(
            Buffer.from(await legacyPublicAvatarRead.arrayBuffer()),
            firstAvatarBytes,
          );
          const employeeSession = await login(loginName, password);
          assert.equal(employeeSession.status, 200);
          const deniedLegacyPublicAvatar = await fetch(
            `${base}/api/assets/public-avatar/${created.body.id}`,
            {
              headers: {
                Authorization: `Bearer ${employeeSession.body.token}`,
              },
            },
          );
          assert.equal(deniedLegacyPublicAvatar.status, 403);
          const legacyAvatarRead = await fetch(
            `${base}/api/employees/by-identity/${created.body.identityUserId}/avatar`,
            { headers: { Authorization: `Bearer ${adminToken}` } },
          );
          assert.equal(legacyAvatarRead.status, 200);
          assert.equal(
            legacyAvatarRead.headers.get('content-type'),
            'application/octet-stream',
          );
          assert.equal(
            legacyAvatarRead.headers.get('cache-control'),
            'public, max-age=180',
          );
          assert.deepEqual(
            Buffer.from(await legacyAvatarRead.arrayBuffer()),
            firstAvatarBytes,
          );
          const legacyControllerAvatarRead = await fetch(
            `${base}/api/employee-avatar/avatar?employeeId=${created.body.id}&indentityUserId=${created.body.identityUserId}`,
            { headers: { Authorization: `Bearer ${adminToken}` } },
          );
          assert.equal(legacyControllerAvatarRead.status, 200);
          assert.equal(
            legacyControllerAvatarRead.headers.get('content-type'),
            'application/octet-stream',
          );
          assert.equal(
            legacyControllerAvatarRead.headers.get('cache-control'),
            'public, max-age=180',
          );
          assert.deepEqual(
            Buffer.from(await legacyControllerAvatarRead.arrayBuffer()),
            firstAvatarBytes,
            'legacy controller resolves IdentityUserId before employeeId',
          );
          const legacyAvatarForTenant = await fetch(
            `${base}/api/employee-avatar/avatar?employeeId=${created.body.id}`,
            { headers: { Authorization: `Bearer ${tenantAvatarSession.body.token}` } },
          );
          assert.equal(legacyAvatarForTenant.status, 200);
          assert.deepEqual(
            Buffer.from(await legacyAvatarForTenant.arrayBuffer()),
            firstAvatarBytes,
            'legacy avatar controller deliberately reads in the host tenant context',
          );
          const legacyControllerFallback = await fetch(
            `${base}/api/employee-avatar/avatar?employeeId=${created.body.id}&indentityUserId=${randomUUID()}`,
            { headers: { Authorization: `Bearer ${adminToken}` } },
          );
          assert.equal(legacyControllerFallback.status, 200);
          assert.deepEqual(
            Buffer.from(await legacyControllerFallback.arrayBuffer()),
            firstAvatarBytes,
            'legacy controller falls back to employeeId when identity is missing',
          );
          const legacyControllerDefaultAvatar = await fetch(
            `${base}/api/employee-avatar/avatar?employeeId=${randomUUID()}`,
            { headers: { Authorization: `Bearer ${adminToken}` } },
          );
          assert.equal(legacyControllerDefaultAvatar.status, 200);
          assert.deepEqual(
            Buffer.from(await legacyControllerDefaultAvatar.arrayBuffer()),
            defaultAvatarBytes,
          );
          const unauthenticatedLegacyControllerAvatar = await fetch(
            `${base}/api/employee-avatar/avatar?employeeId=${created.body.id}`,
          );
          assert.equal(unauthenticatedLegacyControllerAvatar.status, 401);
          const replacementAvatarBytes = Buffer.from([
            137, 80, 78, 71, 13, 10, 26, 10, 1, 0, 0, 0,
          ]);
          const replacementAvatar = await apiImage(
            `/employees/${created.body.id}/avatar`,
            adminToken,
            replacementAvatarBytes,
          );
          assert.equal(replacementAvatar.status, 201);
          assert.notEqual(replacementAvatar.body.id, firstAvatarUpload.body.id);
          assert.ok(
            (
              await db.query(
                `SELECT "Payload" FROM public."NextJobs" WHERE "Kind"='file.delete-if-unreferenced' AND "DedupeKey"=$1`,
                [
                  `employee-avatar-replaced:${firstAvatarUpload.body.id}:${replacementAvatar.body.id}`,
                ],
              )
            ).rowCount,
          );
          const replacedAvatarJob = await db.query(
            `SELECT "Payload" FROM public."NextJobs" WHERE "Kind"='file.delete-if-unreferenced' AND "DedupeKey"=$1`,
            [
              `employee-avatar-replaced:${firstAvatarUpload.body.id}:${replacementAvatar.body.id}`,
            ],
          );
          assert.equal(replacedAvatarJob.rows[0]!.Payload.container, 'employee-avatar');
          storedObjects.delete(`/employee-avatars/${replacementAvatar.body.id}`);
          const missingBlobAvatar = await fetch(
            `${base}/api/employees/${created.body.id}/avatar`,
            { headers: { Authorization: `Bearer ${adminToken}` } },
          );
          assert.equal(missingBlobAvatar.status, 200);
          assert.equal(
            missingBlobAvatar.headers.get('content-type'),
            'application/octet-stream',
          );
          assert.equal(
            missingBlobAvatar.headers.get('cache-control'),
            'public, max-age=180',
          );
          assert.deepEqual(
            Buffer.from(await missingBlobAvatar.arrayBuffer()),
            defaultAvatarBytes,
          );
          const invalidAvatarForm = new FormData();
          invalidAvatarForm.append(
            'file',
            new Blob(['not an image'], { type: 'text/plain' }),
            'avatar.txt',
          );
          const invalidAvatarResponse = await fetch(
            `${base}/api/employees/${created.body.id}/avatar`,
            {
              method: 'POST',
              headers: { Authorization: `Bearer ${adminToken}` },
              body: invalidAvatarForm,
            },
          );
          assert.equal(invalidAvatarResponse.status, 400);
          assert.equal(
            (
              await api(
                `/employees/${created.body.id}/password`,
                'GET',
                undefined,
                adminToken,
              )
            ).body,
            password,
          );
          const detail = await api(
            `/employees/${created.body.id}`,
            'GET',
            undefined,
            adminToken,
          );
          assert.equal(detail.status, 200, JSON.stringify(detail.body));
          assert.equal(detail.body.firstName, 'Анна');
          assert.deepEqual(
            await api(
              `/employees/${created.body.id}/roles`,
              'GET',
              undefined,
              adminToken,
            ).then((response) => response.body),
            [],
          );
          const updated = await api(
            `/employees/${created.body.id}`,
            'PUT',
            {
              firstName: 'Анна-Мария',
              lastName: 'Сидорова',
              password: 'Employee-Updated-Password!',
            },
            adminToken,
          );
          assert.equal(updated.status, 200, JSON.stringify(updated.body));
          assert.equal(updated.body.firstName, 'Анна-Мария');
          assert.equal(updated.body.lastName, 'Сидорова');
          const emptyPhoneReplacement = await api(
            `/employees/${created.body.id}`,
            'PUT',
            {
              firstName: 'Анна-Мария',
              lastName: 'Сидорова',
              email: loginName + '@test.example',
              workPhone: '',
            },
            adminToken,
          );
          assert.equal(
            emptyPhoneReplacement.status,
            200,
            JSON.stringify(emptyPhoneReplacement.body),
          );
          const identityNames = await db.query(
            `SELECT u."Name",u."Surname",e."MiddleName",e."JobPost",to_char(e."Birthday",'YYYY-MM-DD HH24:MI:SS') AS "Birthday",e."Phone",e."Email",e."UserAvatarFileId"
             FROM public."AbpUsers" u JOIN public."EmployeeProfiles" e ON e."IdentityUserId"=u."Id"
             WHERE u."Id"=$1`,
            [created.body.identityUserId],
          );
          assert.equal(identityNames.rows[0]!.Name, 'Анна-Мария');
          assert.equal(identityNames.rows[0]!.Surname, 'Сидорова');
          assert.equal(identityNames.rows[0]!.MiddleName, null);
          assert.equal(identityNames.rows[0]!.JobPost, null);
          assert.equal(identityNames.rows[0]!.Birthday, '0001-01-01 00:00:00');
          assert.equal(identityNames.rows[0]!.Phone, '+79990000004');
          assert.equal(identityNames.rows[0]!.Email, loginName + '@test.example');
          assert.ok(identityNames.rows[0]!.UserAvatarFileId);
          const emptyReplacement = await api(
            `/employees/${created.body.id}`,
            'PUT',
            {},
            adminToken,
          );
          assert.equal(emptyReplacement.status, 200);
          const clearedIdentityNames = await db.query(
            `SELECT u."Name",u."Surname",e."FirstName",e."LastName",e."MiddleName"
             FROM public."AbpUsers" u JOIN public."EmployeeProfiles" e ON e."IdentityUserId"=u."Id"
             WHERE u."Id"=$1`,
            [created.body.identityUserId],
          );
          assert.equal(clearedIdentityNames.rows[0]!.Name, null);
          assert.equal(clearedIdentityNames.rows[0]!.Surname, null);
          assert.equal(clearedIdentityNames.rows[0]!.FirstName, null);
          assert.equal(clearedIdentityNames.rows[0]!.LastName, null);
          assert.equal(clearedIdentityNames.rows[0]!.MiddleName, null);
          assert.equal(
            (
              await api(
                `/employees/${created.body.id}/password`,
                'GET',
                undefined,
                adminToken,
              )
            ).body,
            'Employee-Updated-Password!',
          );
          assert.equal((await login(loginName, password)).status, 401);
          assert.equal(
            (await login(loginName, 'Employee-Updated-Password!')).status,
            200,
          );
          if (previousEncryption.enabled === undefined)
            delete process.env.LEGACY_PASSWORD_ENCRYPTION_ENABLED;
          else
            process.env.LEGACY_PASSWORD_ENCRYPTION_ENABLED = previousEncryption.enabled;
          if (previousEncryption.key === undefined)
            delete process.env.LEGACY_PASSWORD_ENCRYPTION_KEY;
          else process.env.LEGACY_PASSWORD_ENCRYPTION_KEY = previousEncryption.key;
          if (previousEncryption.salt === undefined)
            delete process.env.LEGACY_ENCRYPTION_SALT_BASE64;
          else process.env.LEGACY_ENCRYPTION_SALT_BASE64 = previousEncryption.salt;
          if (previousEncryption.iv === undefined)
            delete process.env.LEGACY_ENCRYPTION_IV_BASE64;
          else process.env.LEGACY_ENCRYPTION_IV_BASE64 = previousEncryption.iv;
        },
      );
      await t.test(
        'tenant-specific login, profile and administrative access boundaries',
        async () => {
          assert.equal((await login('client', clientInput.password)).status, 401);
          assert.equal(
            (await login('client', clientInput.password, tenants[1])).status,
            401,
          );
          const result = await login('client', clientInput.password, tenants[0]);
          assert.equal(result.status, 200);
          clientToken = result.body.token;
          assert.equal(
            result.body.user.permissions.includes('EmployeeProfileManagement.Get'),
            false,
          );
          const employeeByIdentity = await api(
            `/employees/by-identity/${employeeAvatarIdentityId}`,
            'GET',
            undefined,
            clientToken,
          );
          assert.equal(employeeByIdentity.status, 200);
          assert.equal(employeeByIdentity.body.id, employeeAvatarProfileId);
          for (const avatarPath of [
            `/employees/${employeeAvatarProfileId}/avatar`,
            `/employees/by-identity/${employeeAvatarIdentityId}/avatar`,
          ]) {
            const avatarResponse = await fetch(`${base}/api${avatarPath}`, {
              headers: { Authorization: `Bearer ${clientToken}` },
            });
            assert.equal(avatarResponse.status, 200);
            assert.equal(
              avatarResponse.headers.get('content-type'),
              'application/octet-stream',
            );
            assert.equal(
              avatarResponse.headers.get('cache-control'),
              'public, max-age=180',
            );
            assert.ok((await avatarResponse.arrayBuffer()).byteLength > 0);
          }
          assert.equal(
            (
              await api(
                `/customers/${tenants[0]}/managers?skipCount=0&maxResultCount=10`,
                'GET',
                undefined,
                clientToken,
              )
            ).status,
            403,
            'manager list requires ManagerManagement.Get',
          );
          const me = await api('/auth/me', 'GET', undefined, clientToken);
          assert.equal(me.body.organization.id, tenants[0]);
          assert.equal(me.body.profile.email, clientInput.email);
          assert.equal(me.body.permissions.includes('EmployeeManagement.Create'), false);
          assert.equal(
            (
              await api(
                '/auth/register',
                'POST',
                { ...clientInput, login: 'intruder' },
                clientToken,
              )
            ).status,
            403,
          );
          assert.equal(
            (await api('/access/roles', 'GET', undefined, clientToken)).status,
            403,
          );
          const second = await api(
            '/auth/register',
            'POST',
            { ...clientInput, tenantId: tenants[1] },
            adminToken,
          );
          assert.equal(second.status, 201);
          assert.notEqual(second.body.id, clientId);

          const suffix = randomUUID().slice(0, 8);
          await db.query(
            'INSERT INTO public."AbpPermissionGrants" ("Id", "TenantId", "Name", "ProviderName", "ProviderKey") VALUES ($1, $2, $3, \'U\', $4), ($5, $2, $6, \'U\', $4)',
            [
              randomUUID(),
              tenants[0],
              'UserManagement.Get',
              clientId,
              randomUUID(),
              'AbpIdentity.Users.Create',
            ],
          );
          const tenantCreated = await api(
            '/users',
            'POST',
            {
              userName: 'tenant-created-' + suffix,
              password: 'Tenant-Created-Password!9',
              email: 'tenant-created-' + suffix + '@test.example',
              firstName: 'Тест',
              dateOfBirth: '1990-01-02',
              tenantId: tenants[1],
            },
            clientToken,
          );
          assert.equal(tenantCreated.status, 201, JSON.stringify(tenantCreated.body));
          assert.equal(tenantCreated.body.tenantId, tenants[1]);
          const initialAndFinalTenant = await db.query(
            'SELECT "TenantId", "CreatorId" FROM public."AbpUsers" WHERE "Id"=$1',
            [tenantCreated.body.id],
          );
          assert.equal(initialAndFinalTenant.rows[0]!.TenantId, tenants[1]);
          assert.equal(initialAndFinalTenant.rows[0]!.CreatorId, clientId);
          const createdProfileAudit = await db.query(
            'SELECT "TenantId", "CreatorId", "LastModificationTime" FROM public."CustomerUserProfiles" WHERE "Id"=$1',
            [tenantCreated.body.id],
          );
          assert.equal(createdProfileAudit.rows[0]!.TenantId, tenants[1]);
          assert.equal(createdProfileAudit.rows[0]!.CreatorId, clientId);
          assert.equal(createdProfileAudit.rows[0]!.LastModificationTime, null);

          const crossTenantProfileUpdate = await api(
            `/customers/${tenants[1]}/users/${tenantCreated.body.id}`,
            'PUT',
            {
              firstName: 'Изменено',
              lastName: 'Другим tenant',
              middleName: 'Тестович',
              jobPost: 'Сверка',
              dateOfBirthDay: '1992-03-04',
              phoneNumber: '+79991234567',
              email: '',
              country: 'Россия',
              city: 'Москва',
              street: 'Улица тестов, 1',
              note: 'Проверка старого UpdateAsync',
            },
            clientToken,
          );
          assert.equal(
            crossTenantProfileUpdate.status,
            200,
            JSON.stringify(crossTenantProfileUpdate.body),
          );
          const updatedProfileAndIdentity = await db.query(
            `SELECT p."FirstName", p."LastName", p."MiddleName", p."JobPost", p."Email",
                    p."DateOfBirthDay"::date::text AS "BirthDate", p."Country", p."City", p."Street", p."Note",
                    p."LastModifierId", u."PhoneNumber", u."LastModifierId" AS "UserLastModifierId"
             FROM public."CustomerUserProfiles" p JOIN public."AbpUsers" u ON u."Id"=p."IdentityUserId"
             WHERE p."Id"=$1`,
            [tenantCreated.body.id],
          );
          assert.equal(updatedProfileAndIdentity.rows[0]!.FirstName, 'Изменено');
          assert.equal(updatedProfileAndIdentity.rows[0]!.LastName, 'Другим tenant');
          assert.equal(updatedProfileAndIdentity.rows[0]!.MiddleName, 'Тестович');
          assert.equal(updatedProfileAndIdentity.rows[0]!.JobPost, 'Сверка');
          assert.equal(updatedProfileAndIdentity.rows[0]!.Email, null);
          assert.equal(updatedProfileAndIdentity.rows[0]!.BirthDate, '1992-03-04');
          assert.equal(updatedProfileAndIdentity.rows[0]!.Country, 'Россия');
          assert.equal(updatedProfileAndIdentity.rows[0]!.City, 'Москва');
          assert.equal(updatedProfileAndIdentity.rows[0]!.Street, 'Улица тестов, 1');
          assert.equal(
            updatedProfileAndIdentity.rows[0]!.Note,
            'Проверка старого UpdateAsync',
          );
          assert.equal(updatedProfileAndIdentity.rows[0]!.PhoneNumber, '+79991234567');
          assert.equal(updatedProfileAndIdentity.rows[0]!.LastModifierId, clientId);
          assert.equal(updatedProfileAndIdentity.rows[0]!.UserLastModifierId, clientId);

          const crossTenantList = await api(
            '/users?search=' + encodeURIComponent('tenant-created-' + suffix),
            'GET',
            undefined,
            clientToken,
          );
          assert.equal(crossTenantList.status, 200, JSON.stringify(crossTenantList.body));
          assert.equal(crossTenantList.body.totalCount, 1);
          assert.equal(crossTenantList.body.items[0].tenantId, tenants[1]);

          const crossTenantDetail = await api(
            `/users/${tenantCreated.body.id}`,
            'GET',
            undefined,
            clientToken,
          );
          assert.equal(crossTenantDetail.status, 200);
          assert.equal(crossTenantDetail.body.tenantId, tenants[1]);
          const crossTenantDelete = await api(
            `/users/${tenantCreated.body.id}`,
            'DELETE',
            undefined,
            clientToken,
          );
          assert.equal(crossTenantDelete.status, 200);
          assert.equal(
            (
              await db.query(
                'SELECT 1 FROM public."CustomerUserProfiles" WHERE "Id"=$1',
                [tenantCreated.body.id],
              )
            ).rowCount,
            0,
            'an authenticated tenant actor can delete a cross-tenant profile without a method permission',
          );
          const missingDetail = await api(
            `/users/${tenantCreated.body.id}`,
            'GET',
            undefined,
            clientToken,
          );
          assert.equal(missingDetail.status, 200);
          assert.equal(missingDetail.body, null);

          const tenantCreatedHost = await api(
            '/users',
            'POST',
            {
              userName: 'tenant-created-host-' + suffix,
              password: 'Tenant-Created-Password!9',
              email: 'tenant-created-host-' + suffix + '@test.example',
              firstName: 'Host',
              dateOfBirth: '1990-01-02',
              tenantId: null,
            },
            clientToken,
          );
          assert.equal(
            tenantCreatedHost.status,
            201,
            JSON.stringify(tenantCreatedHost.body),
          );
          assert.equal(tenantCreatedHost.body.tenantId, null);
          assert.equal(
            (
              await db.query('SELECT "TenantId" FROM public."AbpUsers" WHERE "Id"=$1', [
                tenantCreatedHost.body.id,
              ])
            ).rows[0]!.TenantId,
            null,
          );
          assert.equal(
            (
              await db.query(
                'SELECT "TenantId" FROM public."CustomerUserProfiles" WHERE "Id"=$1',
                [tenantCreatedHost.body.id],
              )
            ).rows[0]!.TenantId,
            null,
          );
          const deleteHostProfile = await api(
            `/users/${tenantCreatedHost.body.id}`,
            'DELETE',
            undefined,
            clientToken,
          );
          assert.equal(deleteHostProfile.status, 200);
          await db.query(
            'DELETE FROM public."AbpPermissionGrants" WHERE "TenantId"=$1 AND "ProviderName"=\'U\' AND "ProviderKey"=$2 AND "Name" IN (\'UserManagement.Get\', \'AbpIdentity.Users.Create\')',
            [tenants[0], clientId],
          );
        },
      );
      await t.test(
        'concurrent registration creates one user; late failure rolls back the identity',
        async () => {
          const results = await Promise.all(
            [1, 2].map(() =>
              api(
                '/auth/register',
                'POST',
                { ...clientInput, login: 'concurrent' },
                adminToken,
              ),
            ),
          );
          assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
          assert.equal(
            (
              await db.query(
                'SELECT count(*)::int AS count FROM public."AbpUsers" WHERE "UserName" = \'concurrent\'',
              )
            ).rows[0]!.count,
            1,
          );
          await db.query(`CREATE FUNCTION backend.test_profile_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."FirstName" = 'ROLLBACK_TEST' THEN RAISE EXCEPTION 'forced test failure'; END IF; RETURN NEW; END $$;
        CREATE TRIGGER test_profile_failure BEFORE INSERT ON public."CustomerUserProfiles" FOR EACH ROW EXECUTE FUNCTION backend.test_profile_failure()`);
          try {
            const response = await api(
              '/auth/register',
              'POST',
              { ...clientInput, login: 'mustrollback', firstName: 'ROLLBACK_TEST' },
              adminToken,
            );
            assert.equal(response.status, 500);
            assert.equal(
              JSON.stringify(response.body).includes('forced test failure'),
              false,
            );
            assert.equal(
              (
                await db.query(
                  'SELECT 1 FROM public."AbpUsers" WHERE "UserName" = \'mustrollback\'',
                )
              ).rowCount,
              0,
            );
          } finally {
            await db.query(
              'DROP TRIGGER test_profile_failure ON public."CustomerUserProfiles"; DROP FUNCTION backend.test_profile_failure()',
            );
          }
        },
      );
      await t.test(
        'permission changes are immediate; tenant-side restrictions and U/R union',
        async () => {
          assert.equal(
            (
              await api(
                '/access/roles/' + clientRoleId + '/permissions',
                'PUT',
                { name: 'Ticket.Create', granted: false },
                adminToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (
              await api('/auth/permissions', 'GET', undefined, clientToken)
            ).body.permissions.includes('Ticket.Create'),
            false,
          );
          assert.equal(
            (
              await api(
                '/access/users/' + clientId + '/permissions',
                'PUT',
                { name: 'Ticket.Create', granted: true },
                adminToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (
              await api('/auth/permissions', 'GET', undefined, clientToken)
            ).body.permissions.includes('Ticket.Create'),
            true,
          );
          const replacedUserPermissions = await api(
            `/access/users/${clientId}/permissions/replace`,
            'PUT',
            { permissions: ['Ticket.Get'] },
            adminToken,
          );
          assert.equal(replacedUserPermissions.status, 200);
          const directUserPermissions = await api(
            `/access/users/${clientId}/permissions`,
            'GET',
            undefined,
            adminToken,
          );
          assert.deepEqual(directUserPermissions.body, ['Ticket.Get']);
          const effectiveAfterReplacement = await api(
            '/auth/permissions',
            'GET',
            undefined,
            clientToken,
          );
          assert.equal(
            effectiveAfterReplacement.body.permissions.includes('Ticket.Create'),
            false,
          );
          assert.equal(
            effectiveAfterReplacement.body.permissions.includes('Ticket.Get'),
            true,
          );
          const tenantHostGrant = await api(
            `/access/users/${clientId}/permissions/replace`,
            'PUT',
            { permissions: ['EmployeeManagement.Create'] },
            adminToken,
          );
          assert.equal(tenantHostGrant.status, 400);
          await api(
            `/access/users/${clientId}/permissions`,
            'PUT',
            { name: 'Ticket.Create', granted: true },
            adminToken,
          );
          assert.equal(
            (
              await api(
                '/access/users/' + clientId + '/permissions',
                'PUT',
                { name: 'EmployeeManagement.Create', granted: true },
                adminToken,
              )
            ).status,
            400,
          );
          assert.equal(
            (
              await api(
                '/access/users/' + clientId + '/permissions',
                'PUT',
                { name: 'Bogus', granted: true },
                adminToken,
              )
            ).status,
            400,
          );
          // Even a corrupted host-only grant cannot authorize a tenant user.
          await db.query(
            `INSERT INTO public."AbpPermissionGrants" ("Id", "TenantId", "Name", "ProviderName", "ProviderKey") VALUES ($1, $2, 'EmployeeManagement.Create', 'U', $3)`,
            [randomUUID(), tenants[0], clientId],
          );
          assert.equal(
            (await api('/auth/register', 'POST', clientInput, clientToken)).status,
            403,
          );
          // Give access to role listing, then test that its query cannot cross tenants.
          await api(
            '/access/users/' + clientId + '/permissions',
            'PUT',
            { name: 'AbpIdentity.Roles', granted: true },
            adminToken,
          );
          assert.equal(
            (
              await api(
                '/access/roles?tenantId=' + tenants[1],
                'GET',
                undefined,
                clientToken,
              )
            ).status,
            403,
          );
          assert.equal(
            (await api('/access/roles', 'GET', undefined, clientToken)).status,
            200,
          );
        },
      );
      await t.test(
        'role permission replacement is atomic, tenant-aware and rejects static roles',
        async () => {
          const role = await api(
            '/access/roles',
            'POST',
            { name: 'permission-editor-' + randomUUID().slice(0, 8) },
            adminToken,
          );
          assert.equal(role.status, 201, JSON.stringify(role.body));
          const initial = await api(
            `/access/roles/${role.body.id}/permissions/replace`,
            'PUT',
            { permissions: ['Ticket.Get', 'Ticket.Create'] },
            adminToken,
          );
          assert.equal(initial.status, 200, JSON.stringify(initial.body));
          const initialGrants = await api(
            `/access/roles/${role.body.id}/permissions`,
            'GET',
            undefined,
            adminToken,
          );
          assert.deepEqual(initialGrants.body, ['Ticket.Create', 'Ticket.Get']);

          const replaced = await api(
            `/access/roles/${role.body.id}/permissions/replace`,
            'PUT',
            { permissions: ['Ticket.Get'] },
            adminToken,
          );
          assert.equal(replaced.status, 200);
          const finalGrants = await api(
            `/access/roles/${role.body.id}/permissions`,
            'GET',
            undefined,
            adminToken,
          );
          assert.deepEqual(finalGrants.body, ['Ticket.Get']);

          const invalidGrant = await api(
            `/access/roles/${role.body.id}/permissions/replace`,
            'PUT',
            { permissions: ['Ticket.Get', 'Unknown.Permission'] },
            adminToken,
          );
          assert.equal(invalidGrant.status, 400);
          const unchangedGrants = await api(
            `/access/roles/${role.body.id}/permissions`,
            'GET',
            undefined,
            adminToken,
          );
          assert.deepEqual(unchangedGrants.body, ['Ticket.Get']);

          const tenantOnly = await api(
            `/access/roles/${clientRoleId}/permissions/replace`,
            'PUT',
            { permissions: ['EmployeeManagement.Create'] },
            adminToken,
          );
          assert.equal(tenantOnly.status, 400);

          const staticAdminRole = await db.query(
            'SELECT "Id" FROM public."AbpRoles" WHERE "TenantId" IS NULL AND "Name"=$1',
            ['admin'],
          );
          assert.equal(staticAdminRole.rowCount, 1);
          const staticGrant = await api(
            `/access/roles/${staticAdminRole.rows[0]!.Id}/permissions/replace`,
            'PUT',
            { permissions: ['Ticket.Get'] },
            adminToken,
          );
          assert.equal(staticGrant.status, 409);
        },
      );
      await t.test(
        'role assignments reject cross-tenant roles and support revocation',
        async () => {
          const hostRole = await api(
            '/access/roles',
            'POST',
            { name: 'reviewer' },
            adminToken,
          );
          assert.equal(hostRole.status, 201);
          assert.equal(
            (
              await api(
                '/access/users/' + clientId + '/roles',
                'PUT',
                { roleIds: [hostRole.body.id] },
                adminToken,
              )
            ).status,
            400,
          );
          assert.equal(
            (
              await api(
                '/access/users/' + clientId + '/roles',
                'PUT',
                { roleIds: [] },
                adminToken,
              )
            ).status,
            200,
          );
          assert.deepEqual(
            (await api('/auth/me', 'GET', undefined, clientToken)).body.roles,
            [],
          );
          assert.equal(
            (
              await api(
                '/access/users/' + clientId + '/roles',
                'PUT',
                { roleIds: [clientRoleId] },
                adminToken,
              )
            ).status,
            200,
          );
        },
      );
      await t.test(
        'inactive and deleted sessions fail closed; MFA challenges new logins without revoking existing sessions',
        async () => {
          await db.query('DELETE FROM backend.login_limits');
          for (const column of ['IsActive', 'IsDeleted']) {
            const value = column !== 'IsActive';
            await db.query(
              `UPDATE public."AbpUsers" SET "${column}" = $2 WHERE "Id" = $1`,
              [clientId, value],
            );
            assert.equal(
              (await api('/auth/me', 'GET', undefined, clientToken)).status,
              401,
            );
            assert.ok(
              [401, 403].includes(
                (await login('client', clientInput.password, tenants[0])).status,
              ),
            );
            await db.query(
              `UPDATE public."AbpUsers" SET "${column}" = $2 WHERE "Id" = $1`,
              [clientId, !value],
            );
          }

          const secret = 'JBSWY3DPEHPK3PXP';
          await db.query(
            'UPDATE public."AbpUsers" SET "TwoFactorEnabled" = true WHERE "Id" = $1',
            [clientId],
          );
          await db.query(
            `INSERT INTO public."AbpUserTokens" ("UserId", "LoginProvider", "Name", "TenantId", "Value")
             VALUES ($1, '[AspNetUserStore]', 'AuthenticatorKey', $2, $3)
             ON CONFLICT ("UserId", "LoginProvider", "Name")
             DO UPDATE SET "TenantId" = EXCLUDED."TenantId", "Value" = EXCLUDED."Value"`,
            [clientId, tenants[0], secret],
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, clientToken)).status,
            200,
          );
          assert.equal(
            (await login('client', clientInput.password, tenants[0])).status,
            401,
          );
          const mfaLogin = await api('/auth/login', 'POST', {
            userName: 'client',
            password: clientInput.password,
            tenantId: tenants[0],
            authenticatorCode: currentAuthenticatorCode(secret),
          });
          assert.equal(mfaLogin.status, 200);
          await db.query(
            'UPDATE public."AbpUsers" SET "TwoFactorEnabled" = false WHERE "Id" = $1',
            [clientId],
          );

          await db.query('DELETE FROM backend.login_limits');
          const extra = await login('client', clientInput.password, tenants[0]);
          assert.equal(extra.status, 200);
          await db.query(
            "UPDATE backend.auth_sessions SET expires_at = now() - interval '1 second' WHERE token_hash = $1",
            [tokenHash(extra.body.token)],
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, extra.body.token)).status,
            401,
          );
        },
      );
      await t.test(
        'lockout increments persist and successful login resets failures',
        async () => {
          await db.query('DELETE FROM backend.login_limits');
          for (let i = 0; i < 5; i++)
            assert.equal((await login('client', 'wrong', tenants[0])).status, 401);
          const user = (
            await db.query(
              'SELECT "LockoutEnd", "AccessFailedCount" FROM public."AbpUsers" WHERE "Id" = $1',
              [clientId],
            )
          ).rows[0]!;
          assert.ok(user.LockoutEnd > new Date());
          assert.equal(user.AccessFailedCount, 0);
          assert.equal(
            (await login('client', clientInput.password, tenants[0])).status,
            401,
          );
          await db.query(
            'UPDATE public."AbpUsers" SET "LockoutEnd" = now() - interval \'1 second\', "AccessFailedCount" = 2 WHERE "Id" = $1',
            [clientId],
          );
          const result = await login('client', clientInput.password, tenants[0]);
          assert.equal(result.status, 200);
          clientToken = result.body.token;
          assert.equal(
            (
              await db.query(
                'SELECT "AccessFailedCount" FROM public."AbpUsers" WHERE "Id" = $1',
                [clientId],
              )
            ).rows[0]!.AccessFailedCount,
            0,
          );
        },
      );
      await t.test(
        'concurrent failed logins preserve all five failures and lock the user',
        async () => {
          await db.query('DELETE FROM backend.login_limits');
          await db.query(
            'UPDATE public."AbpUsers" SET "LockoutEnd" = NULL, "AccessFailedCount" = 0 WHERE "Id" = $1',
            [clientId],
          );
          const failures = await Promise.all(
            Array.from({ length: 5 }, () =>
              login('client', 'parallel-wrong-password', tenants[0], '198.18.255.253'),
            ),
          );
          assert.deepEqual(
            failures.map((failure) => failure.status),
            [401, 401, 401, 401, 401],
          );
          const user = (
            await db.query(
              'SELECT "LockoutEnd", "AccessFailedCount" FROM public."AbpUsers" WHERE "Id" = $1',
              [clientId],
            )
          ).rows[0]!;
          assert.ok(user.LockoutEnd > new Date());
          assert.equal(user.AccessFailedCount, 0);
          const limit = (await db.query('SELECT attempts FROM backend.login_limits'))
            .rows[0]!;
          assert.equal(limit.attempts, 5);
          await db.query(
            'UPDATE public."AbpUsers" SET "LockoutEnd" = NULL WHERE "Id" = $1',
            [clientId],
          );
          await db.query('DELETE FROM backend.login_limits');
        },
      );
      await t.test(
        'legacy Identity V2 login upgrades hash without changing credentials',
        async () => {
          const salt = Buffer.alloc(16, 0x34);
          const hash = Buffer.concat([
            Buffer.from([0]),
            salt,
            pbkdf2Sync(clientInput.password, salt, 1000, 32, 'sha1'),
          ]).toString('base64');
          await db.query(
            'UPDATE public."AbpUsers" SET "PasswordHash" = $2 WHERE "Id" = $1',
            [clientId, hash],
          );
          assert.equal(
            (await login('client', clientInput.password, tenants[0])).status,
            200,
          );
          const updated = (
            await db.query(
              'SELECT "PasswordHash" FROM public."AbpUsers" WHERE "Id" = $1',
              [clientId],
            )
          ).rows[0]!.PasswordHash;
          assert.equal(Buffer.from(updated, 'base64')[0], 1);
        },
      );
      await t.test(
        'password policy inheritance, change-password revokes all sessions and forced change',
        async () => {
          await db.query(
            `INSERT INTO public."AbpSettings" ("Id", "Name", "Value", "ProviderName", "ProviderKey") VALUES ($1, 'Abp.Identity.Password.RequiredLength', '20', 'T', $2)`,
            [randomUUID(), tenants[0]],
          );
          assert.equal(
            (
              await api(
                '/auth/change-password',
                'POST',
                { currentPassword: clientInput.password, newPassword: 'short' },
                clientToken,
              )
            ).status,
            400,
          );
          await db.query(
            'UPDATE public."AbpUsers" SET "ShouldChangePasswordOnNextLogin" = true WHERE "Id" = $1',
            [clientId],
          );
          assert.equal(
            (await api('/auth/permissions', 'GET', undefined, clientToken)).status,
            403,
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, clientToken)).body
              .mustChangePassword,
            true,
          );
          const next = 'changed-password-long-enough';
          assert.equal(
            (
              await api(
                '/auth/change-password',
                'POST',
                { currentPassword: clientInput.password, newPassword: next },
                clientToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, clientToken)).status,
            401,
          );
          assert.equal(
            (await login('client', clientInput.password, tenants[0])).status,
            401,
          );
          const result = await login('client', next, tenants[0]);
          assert.equal(result.status, 200);
          clientToken = result.body.token;
          assert.equal(result.body.user.mustChangePassword, false);
        },
      );
      await t.test(
        'periodic password expiration uses original ABP rules and UTC creation fallback',
        async () => {
          await db.query(
            `INSERT INTO public."AbpSettings" ("Id", "Name", "Value", "ProviderName", "ProviderKey") VALUES
        ($1, 'Abp.Identity.Password.ForceUsersToPeriodicallyChangePassword', 'True', 'T', $3),
        ($2, 'Abp.Identity.Password.PasswordChangePeriodDays', '1', 'T', $3)`,
            [randomUUID(), randomUUID(), tenants[0]],
          );
          await db.query(
            'UPDATE public."AbpUsers" SET "LastPasswordChangeTime" = NULL, "CreationTime" = (now() AT TIME ZONE \'UTC\') - interval \'2 days\' WHERE "Id" = $1',
            [clientId],
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, clientToken)).body
              .mustChangePassword,
            true,
          );
          assert.equal(
            (await api('/auth/permissions', 'GET', undefined, clientToken)).status,
            403,
          );
          await db.query(
            'UPDATE public."AbpUsers" SET "LastPasswordChangeTime" = now() WHERE "Id" = $1',
            [clientId],
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, clientToken)).body
              .mustChangePassword,
            false,
          );
        },
      );
      await t.test(
        'administrative block and reset require rights and invalidate previous sessions',
        async () => {
          const blockedGrantId = randomUUID();
          const blockedAccessTokenId = randomUUID();
          const blockedRefreshTokenId = randomUUID();
          const blockedOidcSessionId = randomUUID();
          const unrelatedGrantId = randomUUID();
          await db.query(
            `INSERT INTO backend.oidc_provider_models (model,id,payload) VALUES
             ('Grant',$1,$2::jsonb),('AccessToken',$3,$4::jsonb),
             ('RefreshToken',$5,$6::jsonb),('Session',$7,$8::jsonb),
             ('Grant',$9,$10::jsonb)`,
            [
              blockedGrantId,
              JSON.stringify({ accountId: clientId, clientId: 'Server_PublicWeb' }),
              blockedAccessTokenId,
              JSON.stringify({ grantId: blockedGrantId, accountId: clientId }),
              blockedRefreshTokenId,
              JSON.stringify({ grantId: blockedGrantId, accountId: clientId }),
              blockedOidcSessionId,
              JSON.stringify({ accountId: clientId }),
              unrelatedGrantId,
              JSON.stringify({ accountId: randomUUID(), clientId: 'Server_PublicWeb' }),
            ],
          );
          assert.equal(
            (
              await api(
                '/access/users/' + hostAdminId + '/active',
                'PUT',
                { active: false },
                clientToken,
              )
            ).status,
            403,
          );
          assert.equal(
            (
              await api(
                '/access/users/' + clientId + '/active',
                'PUT',
                { active: false },
                adminToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (
              await db.query(
                `SELECT count(*)::int AS count FROM backend.oidc_provider_models
                 WHERE id = ANY($1::text[])`,
                [
                  [
                    blockedGrantId,
                    blockedAccessTokenId,
                    blockedRefreshTokenId,
                    blockedOidcSessionId,
                  ],
                ],
              )
            ).rows[0]!.count,
            0,
            'administrative block revokes grants, tokens and provider session',
          );
          assert.equal(
            (
              await db.query(
                "SELECT 1 FROM backend.oidc_provider_models WHERE model='Grant' AND id=$1",
                [unrelatedGrantId],
              )
            ).rowCount,
            1,
            "administrative block preserves another account's grant",
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, clientToken)).status,
            401,
          );
          assert.equal(
            (
              await api(
                '/access/users/' + clientId + '/active',
                'PUT',
                { active: true },
                adminToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, clientToken)).status,
            401,
          );
          const beforeReset = await login(
            'client',
            'changed-password-long-enough',
            tenants[0],
          );
          assert.equal(beforeReset.status, 200);
          assert.equal(
            (
              await api(
                '/access/users/' + clientId + '/password',
                'PUT',
                { newPassword: 'reset-password-long-enough' },
                adminToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, beforeReset.body.token)).status,
            401,
          );
          const afterReset = await login(
            'client',
            'reset-password-long-enough',
            tenants[0],
          );
          assert.equal(afterReset.status, 200);
          clientToken = afterReset.body.token;
        },
      );
      await t.test(
        'logout, logout-all and invalid security stamp revoke access',
        async () => {
          const extra = await login('admin', 'admin-test-pass');
          assert.equal(
            (await api('/auth/logout', 'POST', undefined, extra.body.token)).status,
            200,
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, extra.body.token)).status,
            401,
          );
          assert.equal((await api('/auth/me', 'GET', undefined, adminToken)).status, 200);

          const legacyToken =
            randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', '');
          const legacySecurityStamp = (
            await db.query(
              'SELECT "SecurityStamp" FROM public."AbpUsers" WHERE "Id"=$1',
              [hostAdminId],
            )
          ).rows[0]!.SecurityStamp;
          await db.query(
            `INSERT INTO public."NextSessions" ("TokenHash", "UserId", "TenantId", "SecurityStamp", "ExpiresAt")
             VALUES ($1, $2, NULL, $3, now() + interval '1 hour')`,
            [tokenHash(legacyToken), hostAdminId, legacySecurityStamp],
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, legacyToken)).status,
            200,
          );
          assert.equal(
            (await api('/auth/logout', 'POST', undefined, legacyToken)).status,
            200,
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, legacyToken)).status,
            401,
          );

          const legacyClientToken =
            randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', '');
          const clientSecurityStamp = (
            await db.query(
              'SELECT "SecurityStamp" FROM public."AbpUsers" WHERE "Id"=$1',
              [clientId],
            )
          ).rows[0]!.SecurityStamp;
          await db.query(
            `INSERT INTO public."NextSessions" ("TokenHash", "UserId", "TenantId", "SecurityStamp", "ExpiresAt")
             VALUES ($1, $2, $3, $4, now() + interval '1 hour')`,
            [tokenHash(legacyClientToken), clientId, tenants[0], clientSecurityStamp],
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, legacyClientToken)).status,
            200,
          );

          assert.equal(
            (await api('/auth/logout-all', 'POST', undefined, clientToken)).status,
            200,
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, clientToken)).status,
            401,
          );
          assert.equal(
            (await api('/auth/me', 'GET', undefined, legacyClientToken)).status,
            401,
          );
          await db.query(
            'UPDATE public."AbpUsers" SET "SecurityStamp" = $2 WHERE "Id" = $1',
            [hostAdminId, randomUUID()],
          );
          assert.equal((await api('/auth/me', 'GET', undefined, adminToken)).status, 401);
        },
      );
      await t.test(
        'customer deletion clears restrictive references, revokes sessions and queues tenant event',
        async () => {
          const beforeLogin = await login(
            customerTenantLogin,
            customerTenantPassword,
            customerTenantId,
          );
          assert.equal(beforeLogin.status, 200);
          const tenantDeleteAttempt = await api(
            `/customers/${customerTenantId}`,
            'DELETE',
            undefined,
            beforeLogin.body.token,
          );
          assert.equal(tenantDeleteAttempt.status, 403);
          const deletionContractStatus = await db.query<{ Id: string }>(
            'SELECT "Id" FROM public."ContractStatuses" WHERE "TenantId"=$1 ORDER BY "Code" LIMIT 1',
            [customerTenantId],
          );
          assert.ok(deletionContractStatus.rowCount);
          await db.query(
            `INSERT INTO public."Contracts" ("Id","Name","ContractStartDate","CreationTime","CreatorId","StatusId","TenantId","ContractFinishDate")
             VALUES ($1,'Deletion fixture',now(),now(),$2,$3,$4,now()+interval '1 year')`,
            [
              randomUUID(),
              hostAdminId,
              deletionContractStatus.rows[0]!.Id,
              customerTenantId,
            ],
          );
          const before = (
            await db.query(
              `SELECT
                (SELECT count(*) FROM public."Tickets" WHERE "TenantId" = $1 AND NOT "IsDeleted") AS tickets,
                (SELECT count(*) FROM public."Tickets" WHERE "TenantId" = $1 AND "IsDeleted" AND "DeleterId" = $2) AS deleted_tickets,
                (SELECT count(*) FROM public."Contracts" WHERE "TenantId" = $1 AND NOT "IsDeleted") AS contracts,
                (SELECT count(*) FROM public."Contracts" WHERE "TenantId" = $1 AND "IsDeleted" AND "DeleterId" = $2) AS deleted_contracts,
                (SELECT count(*) FROM public."CustomerUserProfiles" WHERE "TenantId" = $1) AS profiles`,
              [customerTenantId, hostAdminId],
            )
          ).rows[0]!;
          assert.ok(Number(before.tickets) > 0);
          assert.ok(Number(before.contracts) > 0);
          assert.ok(Number(before.profiles) > 0);

          const freshAdmin = await login('admin', 'admin-test-pass');
          assert.equal(freshAdmin.status, 200);
          const removed = await api(
            `/customers/${customerTenantId}`,
            'DELETE',
            undefined,
            freshAdmin.body.token,
          );
          assert.equal(removed.status, 200, JSON.stringify(removed.body));
          assert.equal(removed.body.success, true);

          const after = (
            await db.query(
              `SELECT
                (SELECT count(*) FROM public."Tickets" WHERE "TenantId" = $1 AND NOT "IsDeleted") AS live_tickets,
                (SELECT count(*) FROM public."Tickets" WHERE "TenantId" = $1 AND "IsDeleted" AND "DeleterId" = $2) AS deleted_tickets,
                (SELECT count(*) FROM public."Contracts" WHERE "TenantId" = $1 AND NOT "IsDeleted") AS live_contracts,
                (SELECT count(*) FROM public."Contracts" WHERE "TenantId" = $1 AND "IsDeleted" AND "DeleterId" = $2) AS deleted_contracts,
                (SELECT count(*) FROM public."CustomerUserProfiles" WHERE "TenantId" = $1) AS profiles,
                (SELECT count(*) FROM public."NextSessions" WHERE "TenantId" = $1) AS sessions,
                (SELECT "ContactUserProfileId" FROM public."TenantProfiles" WHERE "Id" = $1) AS contact_id,
                (SELECT "IsDeleted" FROM public."TenantProfiles" WHERE "Id" = $1) AS customer_deleted,
                (SELECT "IsDeleted" FROM public."AbpTenants" WHERE "Id" = $1) AS tenant_deleted,
                (SELECT bool_and(NOT "IsActive") FROM public."AbpUsers" WHERE "TenantId" = $1 AND NOT "IsDeleted") AS users_disabled`,
              [customerTenantId, freshAdmin.body.user.id],
            )
          ).rows[0]!;
          assert.equal(Number(after.live_tickets), 0);
          assert.equal(
            Number(after.deleted_tickets),
            Number(before.deleted_tickets) + Number(before.tickets),
          );
          assert.equal(Number(after.live_contracts), 0);
          assert.equal(
            Number(after.deleted_contracts),
            Number(before.deleted_contracts) + Number(before.contracts),
          );
          assert.equal(Number(after.profiles), 0);
          assert.equal(Number(after.sessions), 0);
          assert.equal(after.contact_id, null);
          assert.equal(after.customer_deleted, true);
          assert.equal(after.tenant_deleted, true);
          assert.equal(after.users_disabled, true);
          assert.equal(
            (await api('/auth/me', 'GET', undefined, beforeLogin.body.token)).status,
            401,
          );
          assert.equal(
            (await login(customerTenantLogin, customerTenantPassword, customerTenantId))
              .status,
            401,
          );
          assert.equal(
            (
              await db.query(
                `SELECT count(*) FROM public."NextJobs" WHERE "Kind" = 'tenant.deleted' AND "Payload" ->> 'id' = $1`,
                [customerTenantId],
              )
            ).rows[0]!.count,
            '1',
          );
          assert.equal(
            (
              await db.query(
                `SELECT count(*) FROM public."AbpSecurityLogs" WHERE "Action" = 'CustomerDeleted' AND "ExtraProperties"::jsonb ->> 'targetId' = $1`,
                [customerTenantId],
              )
            ).rows[0]!.count,
            '1',
          );
        },
      );
      await t.test(
        'database-backed login rate limit and password-free audit records',
        async () => {
          const rateLimitIp = '198.18.255.254';
          await db.query('DELETE FROM backend.login_limits');
          await db.query(
            'INSERT INTO backend.login_limits (key_hash, window_start, attempts) VALUES ($1, now(), 30)',
            [tokenHash(`login-ip:${rateLimitIp}`)],
          );
          assert.equal(
            (
              await api(
                '/auth/login',
                'POST',
                { userName: 'admin', password: 'admin-test-pass' },
                undefined,
                { 'X-Forwarded-For': rateLimitIp },
              )
            ).status,
            429,
          );
          const logs = (await db.query('SELECT * FROM public."AbpSecurityLogs"')).rows;
          assert.ok(logs.some((r) => r.Action === 'LoginSucceeded'));
          assert.ok(logs.some((r) => r.Action === 'LoginFailed'));
          assert.ok(logs.some((r) => r.Action === 'ChangePassword'));
          assert.equal(JSON.stringify(logs).includes('admin-test-pass'), false);
          assert.equal(JSON.stringify(logs).includes(adminToken), false);
        },
      );
      await t.test(
        'TenantProfile CRUD preserves legacy permissions, projection and soft-delete over HTTP',
        async () => {
          const profileAdmin = await login('admin', 'admin-test-pass');
          assert.equal(profileAdmin.status, 200);
          const tenantUserName = 'tenant-profile-' + randomUUID().slice(0, 8);
          const tenantPassword = 'Tenant-Profile-Test!2026';
          const registeredTenantUser = await api(
            '/auth/register',
            'POST',
            {
              ...clientInput,
              login: tenantUserName,
              password: tenantPassword,
              email: `${tenantUserName}@test.example`,
            },
            profileAdmin.body.token,
          );
          assert.equal(
            registeredTenantUser.status,
            201,
            JSON.stringify(registeredTenantUser.body),
          );
          const tenantLogin = await login(tenantUserName, tenantPassword, tenants[0]);
          assert.equal(tenantLogin.status, 200);
          const noAccess = await api(
            '/tenant-profiles',
            'GET',
            undefined,
            tenantLogin.body.token,
          );
          assert.equal(noAccess.status, 403);
          assert.equal((await api('/tenant-profiles')).status, 401);

          const grantTenantPermission = async (name: string) => {
            await db.query(
              `INSERT INTO public."AbpPermissionGrants" ("Id", "TenantId", "Name", "ProviderName", "ProviderKey")
               VALUES ($1, $2, $3, 'U', $4)`,
              [randomUUID(), tenants[0], name, registeredTenantUser.body.id],
            );
          };
          await grantTenantPermission('TenantProfileManagement');
          await grantTenantPermission('TenantProfileManagement.Get');
          const reader = await login(tenantUserName, tenantPassword, tenants[0]);
          assert.equal(reader.status, 200);
          const list = await api(
            '/tenant-profiles?skipCount=0&maxResultCount=10&sorting=ShortName%20asc',
            'GET',
            undefined,
            reader.body.token,
          );
          assert.equal(list.status, 200, JSON.stringify(list.body));
          assert.ok(Array.isArray(list.body.items));
          assert.ok(list.body.totalCount >= list.body.items.length);
          const unpaged = await api(
            '/tenant-profiles/tenant-profile-list',
            'GET',
            undefined,
            reader.body.token,
          );
          assert.equal(unpaged.status, 200);
          assert.ok(Array.isArray(unpaged.body));
          assert.equal(
            (
              await api(
                '/tenant-profiles?sorting=Unknown%20asc',
                'GET',
                undefined,
                reader.body.token,
              )
            ).status,
            400,
          );

          const profileTenantId = randomUUID();
          await db.query(
            `INSERT INTO public."AbpTenants" ("Id", "Name", "CreationTime", "ExtraProperties", "ConcurrencyStamp")
             VALUES ($1, 'TenantProfile CRUD integration', now(), '{}', $2)`,
            [profileTenantId, randomUUID()],
          );
          const input = {
            id: profileTenantId,
            shortName: 'Profile CRUD',
            longName: 'Profile CRUD Company',
            address: 'Moscow',
          };
          assert.equal(
            (await api('/tenant-profiles', 'POST', input, reader.body.token)).status,
            403,
          );
          assert.equal(
            (
              await api(
                '/tenant-profiles',
                'POST',
                { ...input, isActive: true },
                reader.body.token,
              )
            ).status,
            403,
          );

          await grantTenantPermission('TenantProfileManagement.Create');
          assert.equal(
            (await api('/tenant-profiles', 'POST', input, reader.body.token)).status,
            403,
          );
          const invalidHostCreate = await api(
            '/tenant-profiles',
            'POST',
            { ...input, isActive: true },
            profileAdmin.body.token,
          );
          assert.equal(invalidHostCreate.status, 400);
          const created = await api(
            '/tenant-profiles',
            'POST',
            input,
            profileAdmin.body.token,
          );
          assert.equal(created.status, 201, JSON.stringify(created.body));
          assert.deepEqual(Object.keys(created.body).sort(), [
            'address',
            'id',
            'longName',
            'shortName',
          ]);
          assert.equal(created.body.id, profileTenantId);
          const tenantReadAcrossScope = await api(
            `/tenant-profiles/${profileTenantId}`,
            'GET',
            undefined,
            reader.body.token,
          );
          assert.equal(tenantReadAcrossScope.status, 200);
          assert.equal(tenantReadAcrossScope.body.id, profileTenantId);
          const createdAudit = (
            await db.query(
              `SELECT "IsActive", "CreatorId", "CreationTime" FROM public."TenantProfiles" WHERE "Id"=$1`,
              [profileTenantId],
            )
          ).rows[0]!;
          assert.equal(createdAudit.IsActive, false);
          assert.equal(createdAudit.CreatorId, hostAdminId);
          assert.ok(createdAudit.CreationTime instanceof Date);

          assert.equal(
            (
              await api(
                `/tenant-profiles/${profileTenantId}`,
                'PUT',
                { ...input, shortName: 'Updated profile' },
                reader.body.token,
              )
            ).status,
            403,
          );
          const editor = await login('admin', 'admin-test-pass');
          const updated = await api(
            `/tenant-profiles/${profileTenantId}`,
            'PUT',
            { ...input, shortName: 'Updated profile' },
            editor.body.token,
          );
          assert.equal(updated.status, 200, JSON.stringify(updated.body));
          assert.equal(updated.body.shortName, 'Updated profile');
          const updateAudit = (
            await db.query(
              `SELECT "IsActive", "LastModifierId" FROM public."TenantProfiles" WHERE "Id"=$1`,
              [profileTenantId],
            )
          ).rows[0]!;
          assert.equal(updateAudit.IsActive, false);
          assert.equal(updateAudit.LastModifierId, hostAdminId);

          assert.equal(
            (
              await api(
                `/tenant-profiles/${profileTenantId}`,
                'DELETE',
                undefined,
                reader.body.token,
              )
            ).status,
            403,
          );
          const deleter = await login('admin', 'admin-test-pass');
          const deleted = await api(
            `/tenant-profiles/${profileTenantId}`,
            'DELETE',
            undefined,
            deleter.body.token,
          );
          assert.equal(deleted.status, 204);
          assert.equal(deleted.body, null);
          assert.equal(
            (
              await api(
                `/tenant-profiles/${profileTenantId}`,
                'GET',
                undefined,
                deleter.body.token,
              )
            ).status,
            404,
          );
          const deleteAudit = (
            await db.query(
              `SELECT profile."IsDeleted", profile."DeleterId", tenant."IsDeleted" AS "TenantDeleted"
               FROM public."TenantProfiles" profile JOIN public."AbpTenants" tenant ON tenant."Id"=profile."Id"
               WHERE profile."Id"=$1`,
              [profileTenantId],
            )
          ).rows[0]!;
          assert.equal(deleteAudit.IsDeleted, true);
          assert.equal(deleteAudit.DeleterId, hostAdminId);
          assert.equal(deleteAudit.TenantDeleted, false);

          const provisionInput = {
            shortName: `Provision ${randomUUID().slice(0, 8)}`,
            longName: 'Provisioned tenant integration company',
            address: 'Moscow',
            adminEmailAddress: `tenant-admin-${randomUUID().slice(0, 8)}@test.example`,
            adminPassword: 'Tn1!'.repeat(32),
          };
          assert.equal(
            (
              await api(
                '/tenant-profiles/provision',
                'POST',
                provisionInput,
                reader.body.token,
              )
            ).status,
            400,
          );
          const overlongTenantName = `${provisionInput.shortName} too long password`;
          const overlongTenantAdminEmail = `long-password-${randomUUID().slice(0, 8)}@test.example`;
          const overlongTenantAdminPassword = await api(
            '/tenant-profiles/provision',
            'POST',
            {
              ...provisionInput,
              shortName: overlongTenantName,
              adminEmailAddress: overlongTenantAdminEmail,
              adminPassword: 'x'.repeat(129),
            },
            profileAdmin.body.token,
          );
          assert.equal(overlongTenantAdminPassword.status, 400);
          const rejectedTenantArtifacts = (
            await db.query(
              `SELECT (SELECT count(*)::int FROM public."AbpTenants" WHERE "Name"=$1) AS tenants,
                      (SELECT count(*)::int FROM public."TenantProfiles" WHERE "ShortName"=$1) AS profiles,
                      (SELECT count(*)::int FROM public."AbpUsers" WHERE "UserName"=$2 OR "Email"=$2) AS admins`,
              [overlongTenantName, overlongTenantAdminEmail],
            )
          ).rows[0]!;
          assert.deepEqual(rejectedTenantArtifacts, {
            tenants: 0,
            profiles: 0,
            admins: 0,
          });
          const rollbackTenantName = `Provision rollback ${randomUUID().slice(0, 8)}`;
          const rollbackTenantEmail = `tenant-provision-failure-${randomUUID().slice(0, 8)}@test.example`;
          await db.query(`
            CREATE FUNCTION backend.test_reject_tenant_admin() RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN
              IF NEW."Email" LIKE 'tenant-provision-failure-%@test.example' THEN
                RAISE EXCEPTION 'injected tenant administrator insert failure';
              END IF;
              RETURN NEW;
            END $$;
            CREATE TRIGGER test_reject_tenant_admin
            BEFORE INSERT ON public."AbpUsers"
            FOR EACH ROW EXECUTE FUNCTION backend.test_reject_tenant_admin();
          `);
          try {
            const failedProvision = await api(
              '/tenant-profiles/provision',
              'POST',
              {
                ...provisionInput,
                shortName: rollbackTenantName,
                adminEmailAddress: rollbackTenantEmail,
              },
              profileAdmin.body.token,
            );
            assert.equal(failedProvision.status, 400);
            const rollbackArtifacts = (
              await db.query(
                `SELECT (SELECT count(*)::int FROM public."AbpTenants" WHERE "Name"=$1) AS tenants,
                        (SELECT count(*)::int FROM public."TenantProfiles" WHERE "ShortName"=$1) AS profiles,
                        (SELECT count(*)::int FROM public."AbpUsers" WHERE "UserName"=$2 OR "Email"=$2) AS admins,
                        (SELECT count(*)::int FROM public."NextJobs" WHERE "Kind"='tenant.created' AND "Payload"->>'name'=$1) AS jobs`,
                [rollbackTenantName, rollbackTenantEmail],
              )
            ).rows[0]!;
            assert.deepEqual(rollbackArtifacts, {
              tenants: 0,
              profiles: 0,
              admins: 0,
              jobs: 0,
            });
          } finally {
            await db.query('DROP TRIGGER test_reject_tenant_admin ON public."AbpUsers"');
            await db.query('DROP FUNCTION backend.test_reject_tenant_admin()');
          }
          const provisioned = await api(
            '/tenant-profiles/provision',
            'POST',
            provisionInput,
            profileAdmin.body.token,
          );
          assert.equal(provisioned.status, 201, JSON.stringify(provisioned.body));
          const provisionedTenantId = provisioned.body.id as string;
          const provisionAudit = (
            await db.query(
              `SELECT tenant."Name", profile."ShortName", profile."LongName", profile."Address",
                      admin."Email", role."Name" AS "RoleName",
                      (SELECT count(*)::int FROM public."NextJobs" WHERE "DedupeKey"=$1) AS "JobCount",
                      (SELECT count(*)::int FROM public."AbpPermissionGrants" WHERE "TenantId"=tenant."Id" AND "Name"='AbpTenantManagement.Tenants.Create') AS "HostGrantCount"
               FROM public."AbpTenants" tenant
               JOIN public."TenantProfiles" profile ON profile."Id"=tenant."Id"
               JOIN public."CustomerUserProfiles" contact ON contact."Id"=profile."ContactUserProfileId"
               JOIN public."AbpUsers" admin ON admin."Id"=contact."IdentityUserId"
               JOIN public."AbpUserRoles" userRole ON userRole."UserId"=admin."Id"
               JOIN public."AbpRoles" role ON role."Id"=userRole."RoleId"
               WHERE tenant."Id"=$2`,
              [`tenant.created:${provisionedTenantId}`, provisionedTenantId],
            )
          ).rows[0]!;
          assert.equal(provisionAudit.Name, provisionInput.shortName);
          assert.equal(provisionAudit.ShortName, provisionInput.shortName);
          assert.equal(provisionAudit.LongName, provisionInput.longName);
          assert.equal(provisionAudit.Address, provisionInput.address);
          assert.equal(provisionAudit.Email, provisionInput.adminEmailAddress);
          assert.equal(provisionAudit.RoleName, 'admin');
          assert.equal(provisionAudit.JobCount, 1);
          assert.equal(provisionAudit.HostGrantCount, 0);
          const provisionedLogin = await login(
            provisionInput.adminEmailAddress,
            provisionInput.adminPassword,
            provisionedTenantId,
          );
          assert.equal(
            provisionedLogin.status,
            200,
            JSON.stringify(provisionedLogin.body),
          );
          const provisionedIdentity = await api(
            '/auth/me',
            'GET',
            undefined,
            provisionedLogin.body.token,
          );
          assert.ok(provisionedIdentity.body.roles.includes('admin'));
          assert.ok(
            provisionedIdentity.body.permissions.includes('TenantProfileManagement.Get'),
          );
        },
      );
      await t.test(
        'Prisma deploy creates a fresh database with the complete original schema and triggers',
        async () => {
          await db.query(
            'CREATE DATABASE backend_test_prisma_baseline TEMPLATE template0',
          );
          const previousUrl = process.env.DATABASE_URL;
          const freshUrl = new URL(url);
          freshUrl.pathname = '/backend_test_prisma_baseline';
          process.env.DATABASE_URL = freshUrl.toString();
          const fresh = new DatabaseService();
          try {
            assert.deepEqual(await migrateAndSeedTicketStatuses(fresh), {
              inserted: 7,
              total: 7,
            });
            await fresh.assertReady();
            const catalogSql = await readFile('../database/tests/catalog.sql', 'utf8');
            const actual = await fresh.transaction(async (client) => {
              await client.query("SET LOCAL TIME ZONE 'Europe/Moscow'");
              return client.query(catalogSql);
            });
            const reference = JSON.parse(
              await readFile('../database/tests/expected-catalog.json', 'utf8'),
            );
            const deployedCatalog = Object.values(actual.rows[0]!)[0] as {
              columns: Array<{ table: string; name: string }>;
              constraints: Array<{ table: string; name: string; definition: string }>;
              indexes: Array<{ table: string; name: string }>;
              [key: string]: unknown;
            };
            const ratingColumns = deployedCatalog.columns.filter(
              (column) =>
                (column.table === 'Tickets' && column.name === 'RatingComment') ||
                (column.table === 'UserNotifications' &&
                  ['Rating', 'RatingComment'].includes(column.name)),
            );
            const legacyCatalog = {
              ...deployedCatalog,
              columns: deployedCatalog.columns.filter(
                (column) => !ratingColumns.includes(column)
                  && !(column.table === 'Contracts' && column.name === 'PayerOrganizationId'),
              ),
              constraints: deployedCatalog.constraints.filter(
                (constraint) => constraint.name !== 'FK_Contracts_TenantProfiles_PayerOrganizationId',
              ),
              indexes: deployedCatalog.indexes.filter(
                (index) => index.name !== 'IX_Contracts_PayerOrganizationId',
              ),
            };
            assert.deepEqual(legacyCatalog, reference);
            assert.ok(deployedCatalog.columns.some(
              ({ table, name }) => table === 'Contracts' && name === 'PayerOrganizationId',
            ));
            assert.match(
              deployedCatalog.constraints.find(({ name }) => name === 'FK_Contracts_TenantProfiles_PayerOrganizationId')?.definition ?? '',
              /ON DELETE SET NULL/,
            );
            assert.ok(deployedCatalog.indexes.some(
              ({ table, name }) => table === 'Contracts' && name === 'IX_Contracts_PayerOrganizationId',
            ));
            assert.deepEqual(
              ratingColumns.map(({ table, name }) => ({ table, name })),
              [
                { table: 'Tickets', name: 'RatingComment' },
                { table: 'UserNotifications', name: 'Rating' },
                { table: 'UserNotifications', name: 'RatingComment' },
              ],
            );
            await fresh.query('DELETE FROM public."TicketStatuses"');
            const preservedStatusId = randomUUID();
            await fresh.query(
              `INSERT INTO public."TicketStatuses"
                 ("Id","Name","DisplayName","DisplayNameMany","IsPublic","Icon","Style")
               VALUES ($1,'New','Imported label','Imported plural',false,'custom-icon','custom-style')`,
              [preservedStatusId],
            );
            assert.deepEqual(await seedTicketStatuses(fresh), {
              inserted: 6,
              total: 7,
            });
            assert.deepEqual(await seedTicketStatuses(fresh), {
              inserted: 0,
              total: 7,
            });
            const defaultStatuses = await fresh.query<{
              Name: string;
              DisplayName: string | null;
              DisplayNameMany: string | null;
              IsPublic: boolean;
              Icon: string | null;
              Style: string | null;
            }>(
              `SELECT "Name","DisplayName","DisplayNameMany","IsPublic","Icon","Style"
               FROM public."TicketStatuses" ORDER BY "Name"`,
            );
            assert.equal(defaultStatuses.rowCount, 7);
            assert.deepEqual(
              defaultStatuses.rows.find((row) => row.Name === 'New'),
              {
                Name: 'New',
                DisplayName: 'Imported label',
                DisplayNameMany: 'Imported plural',
                IsPublic: false,
                Icon: 'custom-icon',
                Style: 'custom-style',
              },
            );
            assert.deepEqual(
              defaultStatuses.rows.find((row) => row.Name === 'Draft'),
              {
                Name: 'Draft',
                DisplayName: 'Черновик',
                DisplayNameMany: 'Черновики',
                IsPublic: true,
                Icon: 'fa-pen',
                Style: 'label-secondary',
              },
            );
            const migration = await fresh.query(
              `SELECT migration_name FROM backend._prisma_migrations
               WHERE finished_at IS NOT NULL ORDER BY migration_name`,
            );
            assert.deepEqual(migration.rows, [
              { migration_name: '0_legacy' },
              { migration_name: '20261202010000_oidc_provider_models' },
              { migration_name: '20261204010000_answer_template_management_fields' },
              { migration_name: '20261204020000_customer_user_ratings' },
              { migration_name: '20261204030000_user_presence' },
              { migration_name: '20261205010000_oidc_account_lookup_index' },
              { migration_name: '20261205020000_ticket_rating_notifications' },
              { migration_name: '20261217010000_contract_payer_organization' },
            ]);
            assert.equal(
              (
                await fresh.query(
                  "SELECT to_regclass('backend.oidc_provider_models') IS NOT NULL AS ready",
                )
              ).rows[0]!.ready,
              true,
            );
            await migrate(fresh);
            assert.deepEqual(await migrateAndSeedTicketStatuses(fresh), {
              inserted: 0,
              total: 7,
            });
          } finally {
            await fresh.onApplicationShutdown();
            process.env.DATABASE_URL = previousUrl;
          }
        },
      );
    } finally {
      await app?.close();
      await db.onApplicationShutdown();
      await new Promise<void>((resolve) => s3Server.close(() => resolve()));
      if (previousS3Environment.endpoint === undefined) delete process.env.S3_ENDPOINT;
      else process.env.S3_ENDPOINT = previousS3Environment.endpoint;
      if (previousS3Environment.accessKeyId === undefined)
        delete process.env.S3_ACCESS_KEY_ID;
      else process.env.S3_ACCESS_KEY_ID = previousS3Environment.accessKeyId;
      if (previousS3Environment.secretAccessKey === undefined)
        delete process.env.S3_SECRET_ACCESS_KEY;
      else process.env.S3_SECRET_ACCESS_KEY = previousS3Environment.secretAccessKey;
      if (previousS3Environment.bucket === undefined)
        delete process.env.S3_ATTACHMENTS_BUCKET;
      else process.env.S3_ATTACHMENTS_BUCKET = previousS3Environment.bucket;
      if (previousS3Environment.publicBucket === undefined)
        delete process.env.S3_PUBLIC_BUCKET;
      else process.env.S3_PUBLIC_BUCKET = previousS3Environment.publicBucket;
      if (previousS3Environment.employeeAvatarBucket === undefined)
        delete process.env.S3_EMPLOYEE_AVATAR_BUCKET;
      else
        process.env.S3_EMPLOYEE_AVATAR_BUCKET =
          previousS3Environment.employeeAvatarBucket;
      if (previousTrustedProxies === undefined) delete process.env.TRUSTED_PROXIES;
      else process.env.TRUSTED_PROXIES = previousTrustedProxies;
      if (previousS3Environment.storiesBucket === undefined)
        delete process.env.S3_STORIES_BUCKET;
      else process.env.S3_STORIES_BUCKET = previousS3Environment.storiesBucket;
      if (previousS3Environment.forcePathStyle === undefined)
        delete process.env.S3_FORCE_PATH_STYLE;
      else process.env.S3_FORCE_PATH_STYLE = previousS3Environment.forcePathStyle;
      for (const name of oidcEnvironment) {
        const value = previousOidcEnvironment[name];
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  },
);

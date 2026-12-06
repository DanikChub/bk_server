import 'reflect-metadata';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DatabaseService } from './database/database.service';
import { migrate } from './database/prisma-migrations';
import { migrateAndSeedTicketStatuses } from './database/deployment';
import { seedTicketStatuses } from './tickets/ticket-status-seeder';
import { bootstrap } from './auth/bootstrap';
import { randomUUID } from 'node:crypto';
import {
  createLegacyRegionSource,
  createLegacyServicePackageSource,
  createLegacyTicketStatusSource,
  createLegacySqlServerPool,
  createPostgresRegionStore,
  createPostgresServicePackageStore,
  createPostgresTicketStatusStore,
  createPostgresTicketTypeStore,
  createPostgresContractStatusStore,
  createLegacyTenantSource,
  createPostgresTenantStore,
  createLegacyCustomerProfileSource,
  createPostgresCustomerProfileStore,
  createLegacyTicketSource,
  createPostgresTicketStore,
  createLegacyContractSource,
  createPostgresContractStore,
  createLegacyMediaFileSource,
  createPostgresUploadedFileStore,
  createLegacyTicketAttachmentSource,
  createPostgresTicketAttachmentStore,
  createLegacyTicketHistorySource,
  createPostgresTicketHistoryStore,
  createLegacyTicketHistoryAttachmentSource,
  createPostgresTicketHistoryAttachmentStore,
} from './migration/legacy-sqlserver';
import { migrateLegacyRegions } from './migration/regions';
import {
  migrateLegacyServicePackages,
  migrateLegacyTicketStatuses,
} from './migration/reference-data';
import { ensureLegacyNewTicketType } from './migration/ticket-type';
import { migrateLegacyContractStatuses } from './migration/contract-status';
import { migrateLegacyTenants } from './migration/tenants';
import { migrateLegacyCustomerProfiles } from './migration/customer-profiles';
import { migrateLegacyTickets } from './migration/tickets';
import { migrateLegacyContracts } from './migration/contracts';
import { migrateLegacyMediaFiles } from './migration/files';
import { migrateLegacyTicketAttachments } from './migration/ticket-attachments';
import { migrateLegacyTicketHistory } from './migration/ticket-history';
import { migrateLegacyTicketHistoryAttachments } from './migration/ticket-history-attachments';
import { resolveLegacyImportPhases } from './migration/phase-order';
import { migrateLocalEmployeeAvatars } from './migration/local-employee-avatars';
import {
  applyLocalBlobScopeOverrides,
  collectLocalServerBlobReferences,
  migrateLocalServerBlobs,
  LocalBlobScopeOverride,
} from './migration/local-server-blobs';
import { getObject, headObject, putObject } from './storage/s3';
export { migrate } from './database/prisma-migrations';
export { bootstrap } from './auth/bootstrap';

async function main() {
  const db = new DatabaseService();
  try {
    if (process.argv[2] === 'migrate') await migrate(db);
    else if (process.argv[2] === 'migrate-and-seed-ticket-statuses') {
      const result = await migrateAndSeedTicketStatuses(db);
      console.log(
        `Ticket status defaults: inserted=${result.inserted} total=${result.total}`,
      );
    } else if (process.argv[2] === 'seed-ticket-statuses') {
      const result = await seedTicketStatuses(db);
      console.log(
        `Ticket status defaults: inserted=${result.inserted} total=${result.total}`,
      );
    } else if (process.argv[2] === 'bootstrap') await bootstrap(db);
    else if (process.argv[2] === 'migrate-local-employee-avatars') {
      const sourceArgument = process.argv.find((argument) =>
        argument.startsWith('--source-dir='),
      );
      if (!sourceArgument)
        throw new Error(
          'Usage: cli.ts migrate-local-employee-avatars --source-dir=<LocalAvatarUploads path> [--execute]',
        );
      const sourceDirectory = resolve(sourceArgument.slice('--source-dir='.length));
      const sourceInfo = await stat(sourceDirectory);
      if (!sourceInfo.isDirectory())
        throw new Error('--source-dir must point to a directory.');
      const { rows } = await db.query<{
        id: string;
        contentType: string | null;
        metadataMissing: boolean;
      }>(`SELECT DISTINCT p."UserAvatarFileId" AS id,
                 f."ContentType" AS "contentType",
                 f."Id" IS NULL AS "metadataMissing"
          FROM "EmployeeProfiles" p
          LEFT JOIN "UploadedFiles" f ON f."Id"=p."UserAvatarFileId"
          WHERE p."UserAvatarFileId" IS NOT NULL`);
      const dryRun = !process.argv.includes('--execute');
      const result = await migrateLocalEmployeeAvatars(
        rows,
        sourceDirectory,
        {
          head: async (id) => headObject('employee-avatar', null, id),
          put: async (id, body, contentType) =>
            putObject('employee-avatar', null, id, body, contentType),
        },
        {
          dryRun,
          onError: (id, error) => {
            const code =
              typeof error === 'object' && error && 'code' in error
                ? String(error.code)
                : error instanceof Error
                  ? error.message
                  : 'unknown';
            console.error(`Employee avatar ${id} migration issue (${code}).`);
          },
        },
      );
      console.log(
        `Local employee avatars: source=${result.sourceCount} planned=${result.planned} inserted=${result.inserted} skipped=${result.skipped} missingLocal=${result.missingLocal} missingMetadata=${result.missingMetadata} conflicts=${result.conflicts} failed=${result.failed} dryRun=${result.dryRun}`,
      );
      if (
        result.missingLocal ||
        result.missingMetadata ||
        result.conflicts ||
        result.failed
      )
        process.exitCode = 1;
    } else if (process.argv[2] === 'migrate-local-server-blobs') {
      const sourceArgument = process.argv.find((argument) =>
        argument.startsWith('--source-root='),
      );
      if (!sourceArgument)
        throw new Error(
          'Usage: cli.ts migrate-local-server-blobs --source-root=<UploadedFilePath or application directory> [--execute]',
        );
      const sourceRoot = resolve(sourceArgument.slice('--source-root='.length));
      const sourceInfo = await stat(sourceRoot);
      if (!sourceInfo.isDirectory())
        throw new Error('--source-root must point to a directory.');

      const overridesArgument = process.argv.find((argument) =>
        argument.startsWith('--scope-overrides='),
      );
      let references = await collectLocalServerBlobReferences(db);
      if (overridesArgument) {
        const overridePath = resolve(
          overridesArgument.slice('--scope-overrides='.length),
        );
        const parsed = JSON.parse(await readFile(overridePath, 'utf8')) as {
          overrides?: LocalBlobScopeOverride[];
        };
        if (!Array.isArray(parsed.overrides))
          throw new Error('Scope override file must contain an overrides array.');
        references = applyLocalBlobScopeOverrides(references, parsed.overrides);
        const scopeCounts = new Map<string, number>();
        for (const override of parsed.overrides) {
          const scope = `${override.container}/${override.tenantId ?? 'host'}`;
          scopeCounts.set(scope, (scopeCounts.get(scope) ?? 0) + 1);
        }
        console.log(
          `Scope overrides applied: ${
            [...scopeCounts].map(([scope, count]) => `${scope}=${count}`).join(', ') ||
            'none'
          }`,
        );
      }
      const dryRun = !process.argv.includes('--execute');
      const result = await migrateLocalServerBlobs(
        references,
        {
          'employee-avatar': resolve(sourceRoot, 'LocalAvatarUploads'),
          public: resolve(sourceRoot, 'LocalUploads'),
          attachments: resolve(sourceRoot, 'LocalTicketsUploads'),
          stories: resolve(sourceRoot, 'LocalStoriesUploads'),
        },
        {
          head: async (reference) =>
            headObject(reference.container, reference.tenantId, reference.id),
          get: async (reference) => {
            const stream = await getObject(
              reference.container,
              reference.tenantId,
              reference.id,
            );
            const chunks: Buffer[] = [];
            for await (const chunk of stream) chunks.push(Buffer.from(chunk));
            return Buffer.concat(chunks);
          },
          put: async (reference, body, contentType) =>
            putObject(
              reference.container,
              reference.tenantId,
              reference.id,
              body,
              contentType,
            ),
        },
        {
          dryRun,
          onError: (reference, error) => {
            const code =
              typeof error === 'object' && error && 'code' in error
                ? String(error.code)
                : error instanceof Error
                  ? error.message
                  : 'unknown';
            console.error(
              `Local ${reference.container} blob ${reference.id} migration issue (${code}).`,
            );
          },
        },
      );
      console.log(
        `Local server blobs: source=${result.sourceCount} planned=${result.planned} inserted=${result.inserted} skipped=${result.skipped} missingLocal=${result.missingLocal} missingMetadata=${result.missingMetadata} missingScope=${result.missingScope} conflicts=${result.conflicts} failed=${result.failed} dryRun=${result.dryRun}`,
      );
      if (
        result.missingLocal ||
        result.missingMetadata ||
        result.missingScope ||
        result.conflicts ||
        result.failed
      )
        process.exitCode = 1;
    } else if (process.argv[2] === 'import-legacy') {
      const phaseArgument = process.argv.find((argument) =>
        argument.startsWith('--phase='),
      );
      const phase = phaseArgument?.slice('--phase='.length);
      const dryRun = !process.argv.includes('--execute');
      const phases = resolveLegacyImportPhases(phase, !dryRun);
      const connectionString = process.env.LEGACY_SQLSERVER_CONNECTION_STRING;
      const requiresLegacySource = phases.some(
        (currentPhase) =>
          currentPhase !== 'ticket-type' && currentPhase !== 'contract-statuses',
      );
      if (!connectionString && requiresLegacySource)
        throw new Error('LEGACY_SQLSERVER_CONNECTION_STRING is required.');
      const sourcePool = connectionString
        ? createLegacySqlServerPool(connectionString)
        : undefined;
      try {
        await sourcePool?.connect();
        const options = {
          dryRun,
          createId: randomUUID,
          logger: {
            rowFailure: (legacyId: number, error: unknown) => {
              const code =
                typeof error === 'object' && error && 'code' in error
                  ? String(error.code)
                  : 'unknown';
              console.error(`Legacy row ${legacyId} failed (${code}).`);
            },
          },
        };
        const batchSizeArgument = process.argv.find((argument) =>
          argument.startsWith('--batch-size='),
        );
        const batchSize = batchSizeArgument
          ? Number(batchSizeArgument.slice('--batch-size='.length))
          : 10_000;
        for (const currentPhase of phases) {
          const result =
            currentPhase === 'regions'
              ? await migrateLegacyRegions(
                  createLegacyRegionSource(sourcePool!),
                  createPostgresRegionStore(db),
                  options,
                )
              : currentPhase === 'tenants'
                ? await migrateLegacyTenants(
                    createLegacyTenantSource(sourcePool!),
                    createPostgresTenantStore(db),
                    options,
                  )
                : currentPhase === 'customer-profiles'
                  ? await migrateLegacyCustomerProfiles(
                      createLegacyCustomerProfileSource(sourcePool!),
                      createPostgresCustomerProfileStore(db),
                      options,
                    )
                  : currentPhase === 'ticket-statuses'
                    ? await migrateLegacyTicketStatuses(
                        await createLegacyTicketStatusSource(
                          sourcePool!,
                        ).listTicketStatuses(),
                        createPostgresTicketStatusStore(db),
                        options,
                      )
                    : currentPhase === 'service-packages'
                      ? await migrateLegacyServicePackages(
                          await createLegacyServicePackageSource(
                            sourcePool!,
                          ).listServicePackages(),
                          createPostgresServicePackageStore(db),
                          options,
                        )
                      : currentPhase === 'tickets'
                        ? await migrateLegacyTickets(
                            createLegacyTicketSource(sourcePool!),
                            createPostgresTicketStore(db),
                            { dryRun, batchSize },
                          )
                        : currentPhase === 'contracts'
                          ? await migrateLegacyContracts(
                              createLegacyContractSource(sourcePool!),
                              createPostgresContractStore(db),
                              { dryRun, createId: randomUUID },
                            )
                          : currentPhase === 'files'
                            ? await migrateLegacyMediaFiles(
                                createLegacyMediaFileSource(sourcePool!),
                                createPostgresUploadedFileStore(db),
                                { dryRun, createId: randomUUID },
                              )
                            : currentPhase === 'ticket-attachments'
                              ? await migrateLegacyTicketAttachments(
                                  createLegacyTicketAttachmentSource(sourcePool!),
                                  createPostgresTicketAttachmentStore(db),
                                  { dryRun, batchSize },
                                )
                              : currentPhase === 'ticket-history'
                                ? await migrateLegacyTicketHistory(
                                    createLegacyTicketHistorySource(sourcePool!),
                                    createPostgresTicketHistoryStore(db),
                                    {
                                      dryRun,
                                      createId: randomUUID,
                                      batchSize: batchSizeArgument ? batchSize : 8_000,
                                    },
                                  )
                                : currentPhase === 'ticket-history-attachments'
                                  ? await migrateLegacyTicketHistoryAttachments(
                                      createLegacyTicketHistoryAttachmentSource(
                                        sourcePool!,
                                      ),
                                      createPostgresTicketHistoryAttachmentStore(db),
                                      {
                                        dryRun,
                                        batchSize: batchSizeArgument ? batchSize : 8_000,
                                      },
                                    )
                                  : currentPhase === 'contract-statuses'
                                    ? await migrateLegacyContractStatuses(
                                        createPostgresContractStatusStore(db),
                                        { dryRun, createId: randomUUID },
                                      )
                                    : await ensureLegacyNewTicketType(
                                        createPostgresTicketTypeStore(db),
                                        dryRun,
                                      );
          console.log(
            `Legacy ${currentPhase}: source=${result.sourceCount} planned=${result.planned} inserted=${result.inserted} skipped=${result.skipped} failed=${result.failed} dryRun=${result.dryRun}${'nextSequenceId' in result ? ` nextSequenceId=${result.nextSequenceId ?? 'unchanged'}` : ''}${'missingFiles' in result ? ` missingFiles=${result.missingFiles}` : ''}${'missingHistories' in result ? ` missingHistories=${result.missingHistories}` : ''}`,
          );
          if (result.failed) process.exitCode = 1;
        }
      } finally {
        await sourcePool?.close();
      }
    } else
      throw new Error(
        'Usage: cli.ts migrate|migrate-and-seed-ticket-statuses|seed-ticket-statuses|bootstrap|import-legacy|migrate-local-employee-avatars|migrate-local-server-blobs',
      );
  } finally {
    await db.onApplicationShutdown();
  }
}
if (require.main === module)
  main().catch((error) => {
    console.error(
      'CLI failed:',
      error instanceof Error && !('code' in error)
        ? error.message
        : ((error as { code?: string }).code ?? 'database error'),
    );
    process.exitCode = 1;
  });

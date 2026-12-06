import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isDeepStrictEqual, promisify } from 'node:util';
import { DatabaseService } from './database.service';
import { applyLegacyInfrastructure } from './legacy-infrastructure';

const run = promisify(execFile);

// Catalog from the legacy baseline followed by database migrations 004–006,
// as installed by the showcase Compose configuration. Excludes model seed data.
const nextRuntimeCatalogDigest =
  '4d5c3df7d96b38708490ac25f8842cc8660c6941684c589af5c8e1137e35d13f';

function catalogDigest(catalog: Record<string, (string | Record<string, unknown>)[]>) {
  const sections = Object.keys(catalog)
    .sort()
    .map((key) => [
      key,
      catalog[key]!.map((entry) =>
        typeof entry === 'string'
          ? JSON.stringify(entry)
          : JSON.stringify(entry, Object.keys(entry).sort()),
      ).sort(),
    ]);
  return createHash('sha256').update(JSON.stringify(sections)).digest('hex');
}

async function runPrisma(database: DatabaseService, ...arguments_: string[]) {
  const cli = resolve('node_modules/prisma/build/index.js');
  const { stdout } = await run(process.execPath, [cli, ...arguments_], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: database.pool.options.connectionString },
    maxBuffer: 1024 * 1024,
  });
  console.log(stdout.trim());
}

async function verifyLegacySchema(database: DatabaseService) {
  const catalogSql = await readFile('../database/tests/catalog.sql', 'utf8');
  const reference = JSON.parse(
    await readFile('../database/tests/expected-catalog.json', 'utf8'),
  );
  const result = await database.transaction(async (client) => {
    // The legacy reference was captured in Europe/Moscow. pg_get_expr renders
    // timestamptz default literals in the session timezone, even for identical DDL.
    await client.query("SET LOCAL TIME ZONE 'Europe/Moscow'");
    return client.query(catalogSql);
  });
  const actual = Object.values(result.rows[0]!)[0] as Parameters<typeof catalogDigest>[0];

  // Compare structure, not reference data which may legitimately change.
  delete actual.modelSeeds;
  delete reference.modelSeeds;

  if (
    !isDeepStrictEqual(actual, reference) &&
    catalogDigest(actual) !== nextRuntimeCatalogDigest
  ) {
    throw new Error(
      'Existing public schema differs from the verified legacy baseline. Baseline was not marked as applied.',
    );
  }
}

export async function migrate(database: DatabaseService, _legacyDirectory?: string) {
  const result = await database.query<{ legacy: string | null; ledger: string | null }>(`
    SELECT to_regclass('public."AbpUsers"')::text AS legacy,
           to_regclass('backend._prisma_migrations')::text AS ledger
  `);
  const state = result.rows[0]!;
  let baselineApplied = false;

  if (state.ledger) {
    const record = await database.query(`
      SELECT 1 FROM backend._prisma_migrations
      WHERE migration_name = '0_legacy' AND finished_at IS NOT NULL
        AND rolled_back_at IS NULL
    `);
    baselineApplied = record.rowCount !== 0;
  }

  if (state.legacy && !baselineApplied) {
    await verifyLegacySchema(database);
    await applyLegacyInfrastructure(database);
    await runPrisma(database, 'migrate', 'resolve', '--applied', '0_legacy');
  }

  await runPrisma(database, 'migrate', 'deploy');
}

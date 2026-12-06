import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const legacySchema = await readFile(
  '../database/migrations/001_legacy_schema.sql',
  'utf8',
);
const triggers = await readFile(
  '../database/migrations/002_legacy_sql_objects.sql',
  'utf8',
);
const seeds = await readFile(
  '../database/migrations/003_model_reference_data.sql',
  'utf8',
);
const infrastructure = await readFile('migrations/001_auth.sql', 'utf8');
const checksum = createHash('sha256')
  .update(infrastructure.replaceAll('\r\n', '\n'))
  .digest('hex');

const baseline = [
  '-- Initial Prisma baseline. Generated from the verified legacy SQL sources.',
  '-- Includes all original functions/triggers and the new auth infrastructure.',
  '-- Already initialized databases mark this migration as applied after catalog validation.',
  'BEGIN;',
  'SET LOCAL search_path = public;',
  legacySchema,
  triggers,
  seeds,
  infrastructure,
  `INSERT INTO backend.schema_migrations (name, sha256) VALUES ('001_auth.sql', '${checksum}');`,
  'COMMIT;',
  '',
]
  .join('\n')
  .replaceAll('\r\n', '\n');

await mkdir('prisma/migrations/0_legacy', { recursive: true });
await writeFile('prisma/migrations/0_legacy/migration.sql', baseline);
console.log('Prisma baseline generated from original SQL, including all six triggers.');

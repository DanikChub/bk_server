import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DatabaseService } from './database.service';

export async function applyLegacyInfrastructure(
  db: DatabaseService,
  directory = resolve(process.cwd(), 'migrations'),
) {
  // Compatibility bridge for databases initialized before Prisma was introduced.
  const client = await db.pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock(740051, 2)');
    for (const name of (await readdir(directory))
      .filter((x) => /^\d+.*\.sql$/.test(x))
      .sort()) {
      const sql = await readFile(resolve(directory, name), 'utf8');
      const sha256 = createHash('sha256')
        .update(sql.replaceAll('\r\n', '\n'))
        .digest('hex');
      const table = await client.query(
        "SELECT to_regclass('backend.schema_migrations') AS name",
      );
      if (table.rows[0].name) {
        const applied = await client.query(
          'SELECT sha256 FROM backend.schema_migrations WHERE name = $1',
          [name],
        );
        if (applied.rows[0]) {
          if (applied.rows[0].sha256 !== sha256)
            throw new Error(`Migration checksum mismatch: ${name}`);
          continue;
        }
      }
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(
        'INSERT INTO backend.schema_migrations (name, sha256) VALUES ($1, $2)',
        [name, sha256],
      );
      await client.query('COMMIT');
      console.log(`Applied ${name}`);
    }
  } finally {
    // A failed multi-statement migration may leave the connection in an aborted transaction.
    await client.query('ROLLBACK');
    await client.query('SELECT pg_advisory_unlock(740051, 2)');
    client.release();
  }
}

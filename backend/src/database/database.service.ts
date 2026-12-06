import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { Pool, PoolClient, QueryResultRow } from 'pg';
import { configuration } from '../config';

export type SqlClient = Pick<PoolClient, 'query'>;

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  readonly pool: Pool;

  constructor() {
    const config = configuration();
    this.pool = new Pool({
      connectionString: config.databaseUrl,
      max: 10,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
      statement_timeout: 15000,
      ssl: config.databaseSsl ? { rejectUnauthorized: true } : undefined,
      application_name: 'consulting-nest',
      options: '-c timezone=UTC',
    });
    // Prevent an idle connection error from terminating the Node process. No credentials in logs.
    this.pool.on('error', () => console.error('PostgreSQL idle connection failed.'));
  }

  async query<T extends QueryResultRow>(sql: string, values: unknown[] = []) {
    return this.pool.query<T>(sql, values);
  }

  async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async assertReady() {
    const { rows } = await this.query<{ ready: boolean }>(`SELECT
      to_regclass('public."AbpUsers"') IS NOT NULL AND
      to_regclass('public."AbpRoles"') IS NOT NULL AND
      to_regclass('public."AbpPermissionGrants"') IS NOT NULL AND
      to_regclass('backend.auth_sessions') IS NOT NULL AND
      to_regclass('backend.login_limits') IS NOT NULL AS ready`);
    if (!rows[0]?.ready)
      throw new Error(
        'Database is not initialized. Apply database/init.sql, then npm run db:migrate.',
      );
  }

  async onApplicationShutdown() {
    await this.pool.end();
  }
}

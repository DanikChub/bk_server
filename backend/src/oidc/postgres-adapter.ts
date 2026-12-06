import type { Adapter, AdapterPayload } from 'oidc-provider';
import { DatabaseService } from '../database/database.service';

/** Durable adapter for authorization codes, refresh tokens, sessions and grants. */
export function postgresAdapter(database: DatabaseService) {
  return class PostgresOidcAdapter implements Adapter {
    constructor(private readonly model: string) {}

    async upsert(id: string, payload: AdapterPayload, expiresIn?: number) {
      await database.query(
        `INSERT INTO backend.oidc_provider_models (model, id, payload, expires_at)
         VALUES (
           $1, $2, $3::jsonb,
           CASE WHEN $4::double precision IS NULL THEN NULL
             ELSE now() + ($4::double precision * interval '1 second') END
         )
         ON CONFLICT (model, id) DO UPDATE
         SET payload = EXCLUDED.payload,
             expires_at = EXCLUDED.expires_at`,
        [this.model, id, JSON.stringify(payload), expiresIn ?? null],
      );
    }

    async find(id: string) {
      const result = await database.query<{ payload: AdapterPayload }>(
        `SELECT payload FROM backend.oidc_provider_models
         WHERE model = $1 AND id = $2
           AND (expires_at IS NULL OR expires_at > now())`,
        [this.model, id],
      );
      return result.rows[0]?.payload;
    }

    async findByUserCode(userCode: string) {
      const result = await database.query<{ payload: AdapterPayload }>(
        `SELECT payload FROM backend.oidc_provider_models
         WHERE model = $1 AND payload ->> 'userCode' = $2
           AND (expires_at IS NULL OR expires_at > now())
         LIMIT 1`,
        [this.model, userCode],
      );
      return result.rows[0]?.payload;
    }

    async findByUid(uid: string) {
      const result = await database.query<{ payload: AdapterPayload }>(
        `SELECT payload FROM backend.oidc_provider_models
         WHERE model = $1 AND payload ->> 'uid' = $2
           AND (expires_at IS NULL OR expires_at > now())
         LIMIT 1`,
        [this.model, uid],
      );
      return result.rows[0]?.payload;
    }

    async consume(id: string) {
      const result = await database.query(
        `UPDATE backend.oidc_provider_models
         SET payload = jsonb_set(
           payload,
           '{consumed}',
           to_jsonb(floor(extract(epoch FROM clock_timestamp()))),
           true
         )
         WHERE model = $1 AND id = $2
           AND NOT (payload ? 'consumed')
           AND (expires_at IS NULL OR expires_at > now())
         RETURNING id`,
        [this.model, id],
      );
      if (result.rowCount !== 1) {
        throw new Error('OIDC model is missing, expired or already consumed.');
      }
    }

    async destroy(id: string) {
      await database.query(
        'DELETE FROM backend.oidc_provider_models WHERE model = $1 AND id = $2',
        [this.model, id],
      );
    }

    async revokeByGrantId(grantId: string) {
      await database.query(
        `DELETE FROM backend.oidc_provider_models
         WHERE payload ->> 'grantId' = $1`,
        [grantId],
      );
    }
  };
}

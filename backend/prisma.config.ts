import { defineConfig } from 'prisma/config';

const databaseUrl = new URL(
  process.env.DATABASE_URL ?? 'postgresql://unused@localhost/unused',
);
// Keep Prisma's migration ledger out of the unchanged legacy public schema.
databaseUrl.searchParams.set('schema', 'backend');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    // Generation does not connect to PostgreSQL. Commands which inspect the DB
    // are run with Node's --env-file-if-exists=.env flag in package.json.
    url: databaseUrl.toString(),
  },
});

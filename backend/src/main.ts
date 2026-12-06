import { createApp } from './app';
import { configuration } from './config';

async function main() {
  const config = configuration();
  const app = await createApp();
  try {
    await app.listen(config.port, config.host);
  } catch (error) {
    await app.close();
    throw error;
  }
  console.log(`Backend: http://${config.host}:${config.port}/api`);
}
main().catch(() => {
  console.error(
    'Backend startup failed. Check PostgreSQL, DATABASE_URL and npm run db:migrate.',
  );
  process.exitCode = 1;
});

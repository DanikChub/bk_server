import { DatabaseService } from './database.service';
import { migrate } from './prisma-migrations';
import { seedTicketStatuses } from '../tickets/ticket-status-seeder';

/** Apply the schema and the default ticket catalog before starting the API. */
export async function migrateAndSeedTicketStatuses(database: DatabaseService) {
  await migrate(database);
  return seedTicketStatuses(database);
}

import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service';

const defaultStatuses = [
  {
    name: 'Renewed',
    displayNameMany: 'Возобновленные',
    displayName: 'Возобновленная',
    icon: 'fa-inbox',
    style: null,
  },
  {
    name: 'New',
    displayNameMany: 'Новые',
    displayName: 'Новая',
    icon: 'fa-newspaper',
    style: 'label-info',
  },
  {
    name: 'InProgress',
    displayNameMany: 'В работе',
    displayName: 'В работе',
    icon: 'fa fa-envelope-o',
    style: 'label-warning',
  },
  {
    name: 'WaitingForSpecialistResponse',
    displayNameMany: 'Ожидание ответа',
    displayName: 'Ожидание ответа',
    icon: 'fa-inbox',
    style: null,
  },
  {
    name: 'MoreDetails',
    displayNameMany: 'Требуется уточнение',
    displayName: 'Требуется уточнение',
    icon: 'fa fa-certificate',
    style: 'label-danger',
  },
  {
    name: 'Answered',
    displayNameMany: 'Закрытые',
    displayName: 'Закрыта',
    icon: 'fa-archive',
    style: 'label-success',
  },
  {
    name: 'Draft',
    displayNameMany: 'Черновики',
    displayName: 'Черновик',
    icon: 'fa-pen',
    style: 'label-secondary',
  },
] as const;

/** Reproduces ContractSeederContributor without changing imported/custom rows. */
export async function seedTicketStatuses(database: DatabaseService) {
  return database.transaction(async (client) => {
    // Serialize concurrent migrator/bootstrap invocations; the legacy table has
    // no unique constraint on Name, so a transaction lock is required here.
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [1162888787, 233]);
    let inserted = 0;
    for (const status of defaultStatuses) {
      const result = await client.query(
        `INSERT INTO public."TicketStatuses"
           ("Id", "Name", "DisplayNameMany", "DisplayName", "Icon", "IsPublic", "Style")
         SELECT $1, $2, $3, $4, $5, true, $6
         WHERE NOT EXISTS (
           SELECT 1 FROM public."TicketStatuses" WHERE "Name"=$2
         )`,
        [
          randomUUID(),
          status.name,
          status.displayNameMany,
          status.displayName,
          status.icon,
          status.style,
        ],
      );
      inserted += result.rowCount ?? 0;
    }
    return { inserted, total: defaultStatuses.length };
  });
}

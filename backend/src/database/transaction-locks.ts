import { TransactionClient } from './prisma.service';

// Prisma does not expose FOR UPDATE / advisory locks through its model API.
// Keep those few PostgreSQL primitives here, on the SAME transaction connection
// as the Prisma operations which follow them.
export async function lockResource(transaction: TransactionClient, resource: string) {
  await transaction.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${resource}, 0))
  `;
}

export async function lockUser(transaction: TransactionClient, userId: string) {
  await transaction.$queryRaw`
    SELECT "Id"
    FROM public."AbpUsers"
    WHERE "Id" = ${userId}::uuid
    FOR UPDATE
  `;
}

export async function lockOrganization(
  transaction: TransactionClient,
  tenantId: string,
): Promise<boolean> {
  const organizations = await transaction.$queryRaw<{ id: string }[]>`
    SELECT tenant."Id" AS id
    FROM public."AbpTenants" AS tenant
    JOIN public."TenantProfiles" AS profile ON profile."Id" = tenant."Id"
    WHERE tenant."Id" = ${tenantId}::uuid
      AND NOT tenant."IsDeleted"
      AND NOT profile."IsDeleted"
    FOR SHARE OF tenant, profile
  `;

  return organizations.length > 0;
}

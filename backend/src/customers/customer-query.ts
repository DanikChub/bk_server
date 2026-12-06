import { Prisma } from '../generated/prisma/client';

/** Mirrors the exact optional responsible-manager predicates in the legacy C# service. */
export function responsibleManagerFilter(
  searchLastName?: string,
  identityUserId?: string,
): Prisma.OrganizationWhereInput['employeeProfiles'] | undefined {
  const where: Prisma.EmployeeProfileWhereInput = {};
  if (searchLastName !== undefined && searchLastName !== '') {
    where.lastName = { equals: searchLastName };
  }
  if (identityUserId) where.identityUserId = identityUserId;
  return Object.keys(where).length ? { is: where } : undefined;
}

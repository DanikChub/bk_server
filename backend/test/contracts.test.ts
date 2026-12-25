import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ContractsService } from '../src/contracts/contracts.service';
import { Principal } from '../src/auth/auth.types';
import { PrismaService } from '../src/database/prisma.service';

const completeStatusId = 'c0ffee00-0000-4000-8000-000000000001';
const explicitStatusId = 'd0ffee00-0000-4000-8000-000000000002';
const contractId = 'e0ffee00-0000-4000-8000-000000000004';
const tenantId = 'f0ffee00-0000-4000-8000-000000000005';

function serviceWithCapturedWhere() {
  let captured: Record<string, unknown> | undefined;
  const prisma = {
    contractStatuses: {
      findFirst: async () => ({ id: completeStatusId }),
    },
    contracts: {
      count: ({ where }: { where: Record<string, unknown> }) => {
        captured = where;
        return Promise.resolve(0);
      },
      findMany: ({ where }: { where: Record<string, unknown> }) => {
        captured = where;
        return Promise.resolve([]);
      },
    },
    $transaction: (operations: Promise<unknown>[]) => Promise.all(operations),
  } as unknown as PrismaService;
  const principal: Principal = {
    id: 'a0ffee00-0000-4000-8000-000000000003',
    tenantId: null,
    userName: 'admin',
    email: 'admin@example.test',
    name: 'Admin',
    surname: null,
    phoneNumber: null,
    roles: ['admin'],
    permissions: ['Contract', 'Contract.Get'],
    mustChangePassword: false,
  };
  return {
    service: new ContractsService(prisma),
    principal,
    capturedWhere: () => captured,
  };
}

function serviceWithCapturedUpdate(updatedData: Record<string, unknown>) {
  const contractRow = {
    id: contractId,
    name: 'Updated contract',
    contractStartDate: new Date('2026-01-01T00:00:00.000Z'),
    contractFinishDate: new Date('2027-01-01T00:00:00.000Z'),
    contractPayer: null,
    statusId: completeStatusId,
    contractStatuses: { title: 'Active', code: 'active' },
    tenantId,
    tenantProfiles: {
      shortName: 'Customer',
      displayName: 'Customer LLC',
      isDeleted: false,
    },
    isDraft: false,
    isArchive: false,
    contractServicePackages: [],
    creationTime: new Date('2026-01-01T00:00:00.000Z'),
    creatorId: null,
    lastModificationTime: null,
    lastModifierId: null,
  };
  const prisma = {
    contracts: {
      findFirst: async () => contractRow,
      update: async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(updatedData, data);
        return { ...contractRow, ...data };
      },
    },
    contractStatuses: {
      findFirst: async () => ({ id: completeStatusId }),
    },
  } as unknown as PrismaService;
  const principal: Principal = {
    id: 'a0ffee00-0000-4000-8000-000000000003',
    tenantId: null,
    userName: 'admin',
    email: 'admin@example.test',
    name: 'Admin',
    surname: null,
    phoneNumber: null,
    roles: ['admin'],
    permissions: ['Contract', 'Contract.Edit'],
    mustChangePassword: false,
  };

  return { service: new ContractsService(prisma), principal };
}

function serviceWithCapturedCreate(createdData: Record<string, unknown>) {
  const prisma = {
    transaction: (run: (client: unknown) => Promise<unknown>) => run(prisma),
    organization: { findFirst: async () => ({ id: tenantId }) },
    contractStatuses: { findFirst: async () => ({ id: completeStatusId }) },
    contracts: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(createdData, data);
        return {
          id: contractId,
          ...data,
          contractStatuses: { title: 'Active', code: 'active' },
          tenantProfiles: {
            shortName: 'Customer',
            displayName: 'Customer LLC',
            isDeleted: false,
          },
          contractServicePackages: [],
        };
      },
    },
  } as unknown as PrismaService;
  const principal: Principal = {
    id: 'a0ffee00-0000-4000-8000-000000000003',
    tenantId: null,
    userName: 'admin',
    email: 'admin@example.test',
    name: 'Admin',
    surname: null,
    phoneNumber: null,
    roles: ['admin'],
    permissions: ['Contract', 'Contract.Create'],
    mustChangePassword: false,
  };
  return { service: new ContractsService(prisma), principal };
}

test('contract active filter follows legacy complete-status semantics', async () => {
  for (const [searchByActive, expected] of [
    ['active', completeStatusId],
    ['inactive', { not: completeStatusId }],
  ] as const) {
    const fixture = serviceWithCapturedWhere();
    await fixture.service.list(
      { skipCount: 0, maxResultCount: 10, searchByActive },
      fixture.principal,
    );
    assert.equal(
      JSON.stringify(fixture.capturedWhere()?.statusId),
      JSON.stringify(expected),
    );
  }
});

test('explicit contract status takes precedence over legacy active filter', async () => {
  const fixture = serviceWithCapturedWhere();
  await fixture.service.list(
    {
      skipCount: 0,
      maxResultCount: 10,
      searchByActive: 'active',
      searchStatusId: explicitStatusId,
    },
    fixture.principal,
  );
  assert.equal(fixture.capturedWhere()?.statusId, explicitStatusId);
});

test('contract update writes the supplied legacy registration date', async () => {
  const updatedData: Record<string, unknown> = {};
  const fixture = serviceWithCapturedUpdate(updatedData);
  const registrationDate = '2018-05-06T00:00:00.000Z';

  await fixture.service.update(
    contractId,
    {
      name: 'Updated contract',
      contractStartDate: '2026-01-01T00:00:00.000Z',
      contractFinishDate: '2027-01-01T00:00:00.000Z',
      tenantId,
      statusId: completeStatusId,
      creationTime: registrationDate,
    },
    fixture.principal,
  );

  assert.equal((updatedData.creationTime as Date).toISOString(), registrationDate);
});

test('contract update preserves registration date when legacy caller omits it', async () => {
  const updatedData: Record<string, unknown> = {};
  const fixture = serviceWithCapturedUpdate(updatedData);

  await fixture.service.update(
    contractId,
    {
      name: 'Updated contract',
      contractStartDate: '2026-01-01T00:00:00.000Z',
      contractFinishDate: '2027-01-01T00:00:00.000Z',
      tenantId,
      statusId: completeStatusId,
    },
    fixture.principal,
  );

  assert.equal(Object.hasOwn(updatedData, 'creationTime'), false);
});

test('contract creation preserves a Figma-supplied registration date and payer', async () => {
  const createdData: Record<string, unknown> = {};
  const fixture = serviceWithCapturedCreate(createdData);
  const registrationDate = '2018-05-06T00:00:00.000Z';

  await fixture.service.create(
    {
      name: 'Contract 001',
      contractPayer: 'Customer authority',
      contractStartDate: '2026-01-01T00:00:00.000Z',
      contractFinishDate: '2027-01-01T00:00:00.000Z',
      creationTime: registrationDate,
      tenantId,
      statusId: completeStatusId,
    },
    fixture.principal,
  );

  assert.equal(createdData.contractPayer, 'Customer authority');
  assert.equal((createdData.creationTime as Date).toISOString(), registrationDate);
});

test('legacy tenant package endpoint returns only the first non-deleted contract packages', async () => {
  let captured: Record<string, unknown> | undefined;
  const packageRow = {
    id: 'a0ffee00-0000-4000-8000-000000000003',
    name: 'Linked',
    style: 'blue',
  };
  const prisma = {
    contracts: {
      findFirst: async (args: Record<string, unknown>) => {
        captured = args;
        return {
          contractServicePackages: [{ servicePackages: packageRow }],
        };
      },
    },
  } as unknown as PrismaService;
  const tenantPrincipal: Principal = {
    id: 'a0ffee00-0000-4000-8000-000000000003',
    tenantId,
    userName: 'tenant',
    email: 'tenant@example.test',
    name: 'Tenant',
    surname: null,
    phoneNumber: null,
    roles: [],
    permissions: ['Contract.Get'],
    mustChangePassword: false,
  };
  const service = new ContractsService(prisma);

  assert.deepEqual(await service.servicePackagesByTenantId(tenantId, tenantPrincipal), [
    packageRow,
  ]);
  assert.deepEqual(captured?.where, { tenantId, isDeleted: false });
  assert.deepEqual(captured?.include, {
    contractServicePackages: {
      include: {
        servicePackages: { select: { id: true, name: true, style: true } },
      },
    },
  });
  await assert.rejects(service.servicePackagesByTenantId(contractId, tenantPrincipal));
});

test('legacy tenant package endpoint returns the whole catalog to host users', async () => {
  let queriedContracts = false;
  const packageRows = [{ id: contractId, name: 'Global package', style: null }];
  const prisma = {
    servicePackages: {
      findMany: async (args?: Record<string, unknown>) => {
        assert.equal(args, undefined, 'legacy host query has no explicit order');
        return packageRows;
      },
    },
    contracts: {
      findFirst: async () => {
        queriedContracts = true;
        return null;
      },
    },
  } as unknown as PrismaService;
  const fixture = serviceWithCapturedWhere();
  const service = new ContractsService(prisma);

  assert.deepEqual(
    await service.servicePackagesByTenantId(tenantId, fixture.principal),
    packageRows,
  );
  assert.equal(queriedContracts, false);
});

test('contract details require edit rights before any write and use nested creates', async () => {
  const data: Record<string, unknown> = {};
  const { service, principal } = serviceWithCapturedCreate(data);
  const input = {
    name: 'Contract with limits',
    contractStartDate: '2026-01-01T00:00:00.000Z',
    contractFinishDate: '2027-01-01T00:00:00.000Z',
    tenantId,
    statusId: completeStatusId,
    servicePackageId: contractId,
    limits: [{ constraintTypeId: completeStatusId, max: 7 }],
  };
  await assert.rejects(service.create(input, principal), /Недостаточно прав/);
  assert.deepEqual(data, {});
  await service.create(input, {
    ...principal,
    permissions: [...principal.permissions, 'Contract.Edit'],
  });
  const settings = data.contractSettings as { create: { max: number }[] };
  assert.equal(settings.create[0]?.max, 7);
  const packages = data.contractServicePackages as {
    create: { servicePackageId: string };
  };
  assert.equal(packages.create.servicePackageId, contractId);
});

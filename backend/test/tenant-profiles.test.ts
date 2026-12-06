import assert from 'node:assert/strict';
import test from 'node:test';
import 'reflect-metadata';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AuthService } from '../src/auth/auth.service';
import { Principal } from '../src/auth/auth.types';
import { PrismaService } from '../src/database/prisma.service';
import { TenantProfilesController } from '../src/customers/tenant-profiles.controller';
import { TenantProfilesService } from '../src/customers/tenant-profiles.service';

const actor = { id: 'actor-id' } as Principal;

test('TenantProfile list preserves the ABP page shape, soft-delete filter and sorting', async () => {
  const calls: unknown[] = [];
  const prisma = {
    organization: {
      findMany: async (args: unknown) => {
        calls.push(args);
        return [
          { id: 'tenant-id', shortName: 'Acme', longName: 'Acme LLC', address: 'Moscow' },
        ];
      },
      count: async (args: unknown) => {
        calls.push(args);
        return 1;
      },
    },
  } as unknown as PrismaService;
  const service = new TenantProfilesService(prisma, {} as AuthService);

  const result = await service.list({
    skipCount: 20,
    maxResultCount: 10,
    sorting: 'ShortName desc',
  });

  assert.deepEqual(result, {
    items: [
      { id: 'tenant-id', shortName: 'Acme', longName: 'Acme LLC', address: 'Moscow' },
    ],
    totalCount: 1,
  });
  assert.deepEqual(calls[0], {
    where: { isDeleted: false },
    select: { id: true, shortName: true, longName: true, address: true },
    skip: 20,
    take: 10,
    orderBy: { shortName: 'desc' },
  });
  assert.deepEqual(calls[1], { where: { isDeleted: false } });
});

test('TenantProfile create uses the supplied tenant identity and only legacy DTO fields', async () => {
  let data: unknown;
  const prisma = {
    organization: {
      create: async (args: { data: unknown; select: unknown }) => {
        data = args.data;
        return {
          id: 'tenant-id',
          shortName: 'Acme',
          longName: 'Acme LLC',
          address: 'Moscow',
        };
      },
    },
  } as unknown as PrismaService;
  const service = new TenantProfilesService(prisma, {} as AuthService);

  await service.create(
    { id: 'tenant-id', shortName: 'Acme', longName: 'Acme LLC', address: 'Moscow' },
    actor,
  );

  assert.deepEqual(data, {
    id: 'tenant-id',
    shortName: 'Acme',
    longName: 'Acme LLC',
    address: 'Moscow',
    creatorId: 'actor-id',
    creationTime: (data as { creationTime: Date }).creationTime,
  });
  assert.ok((data as { creationTime: Date }).creationTime instanceof Date);
});

test('TenantProfile delete soft-deletes and records deleter audit fields', async () => {
  let updateData: Record<string, unknown> | undefined;
  const prisma = {
    organization: {
      findFirst: async () => ({ id: 'tenant-id' }),
      update: async (args: { data: Record<string, unknown> }) => {
        updateData = args.data;
      },
    },
  } as unknown as PrismaService;
  const service = new TenantProfilesService(prisma, {} as AuthService);

  await service.delete('tenant-id', actor);

  assert.equal(updateData?.isDeleted, true);
  assert.equal(updateData?.deleterId, 'actor-id');
  assert.ok(updateData?.deletionTime instanceof Date);
});

test('TenantProfile get and update return not found for soft-deleted or missing records', async () => {
  const prisma = {
    organization: {
      findFirst: async () => null,
    },
  } as unknown as PrismaService;
  const service = new TenantProfilesService(prisma, {} as AuthService);

  await assert.rejects(service.get('tenant-id'), NotFoundException);
  await assert.rejects(
    service.update(
      'tenant-id',
      { id: 'tenant-id', shortName: 'Acme', longName: 'Acme LLC', address: 'Moscow' },
      actor,
    ),
    NotFoundException,
  );
});

test('TenantProfile endpoints retain class and method level legacy permission checks', () => {
  const methods = [
    ['list', 'TenantProfileManagement.Get'],
    ['getTenantProfileList', 'TenantProfileManagement.Get'],
    ['get', 'TenantProfileManagement.Get'],
    ['create', 'TenantProfileManagement.Create'],
    ['update', 'TenantProfileManagement.Edit'],
    ['delete', 'TenantProfileManagement.Delete'],
  ] as const;
  for (const [method, permission] of methods) {
    const handler = TenantProfilesController.prototype[method];
    assert.deepEqual(Reflect.getMetadata('permissions', handler), [
      'TenantProfileManagement',
      permission,
    ]);
  }
  assert.deepEqual(
    Reflect.getMetadata('permissions', TenantProfilesController.prototype.provision),
    undefined,
  );
});

test('TenantProfile provision checks legacy nested-service grants before opening a transaction', async () => {
  let transactionStarted = false;
  const prisma = {
    transaction: async () => {
      transactionStarted = true;
      throw new Error('transaction should not be reached');
    },
  } as unknown as PrismaService;
  const service = new TenantProfilesService(prisma, {} as AuthService);

  await assert.rejects(
    service.provision(
      {
        shortName: 'Acme',
        longName: 'Acme LLC',
        address: 'Moscow',
        adminEmailAddress: 'admin@example.test',
        adminPassword: 'Valid-Password-123!',
      },
      { ...actor, permissions: [] },
    ),
    BadRequestException,
  );
  assert.equal(transactionStarted, false);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { TicketsService } from '../src/tickets/tickets.service';

const section = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Муниципальный контроль',
};

test('ticket section management keeps the requested sort, offset, page size and legacy DTO', async () => {
  let countArgs: unknown;
  let findArgs: unknown;
  const service = Object.assign(Object.create(TicketsService.prototype), {
    prisma: {
      ticketSections: {
        count: async (args: unknown) => {
          countArgs = args;
          return 21;
        },
        findMany: async (args: unknown) => {
          findArgs = args;
          return [section];
        },
      },
      $transaction: async (queries: Promise<unknown>[]) => Promise.all(queries),
    },
  }) as TicketsService;

  assert.deepEqual(
    await service.managementSections({
      skipCount: 10,
      maxResultCount: 10,
      sorting: 'Name asc',
    }),
    { totalCount: 21, items: [{ Id: section.id, Name: section.name }] },
  );
  assert.equal(countArgs, undefined);
  assert.deepEqual(findArgs, {
    orderBy: [{ name: 'asc' }],
    skip: 10,
    take: 10,
  });
});

test('ticket section management rejects unsupported sort fields before querying', async () => {
  let queried = false;
  const service = Object.assign(Object.create(TicketsService.prototype), {
    prisma: {
      ticketSections: {
        count: async () => {
          queried = true;
          return 0;
        },
        findMany: async () => {
          queried = true;
          return [];
        },
      },
      $transaction: async (queries: Promise<unknown>[]) => Promise.all(queries),
    },
  }) as TicketsService;

  await assert.rejects(
    service.managementSections({
      skipCount: 0,
      maxResultCount: 10,
      sorting: 'Name; DROP TABLE TicketSections',
    }),
    BadRequestException,
  );
  assert.equal(queried, false);
});

test('ticket assignment options use host employee profile IDs and the legacy DTO', async () => {
  let findArgs: unknown;
  const service = Object.assign(Object.create(TicketsService.prototype), {
    prisma: {
      employeeProfile: {
        findMany: async (args: unknown) => {
          findArgs = args;
          return [
            {
              id: 'employee-profile-id',
              firstName: 'Иван',
              lastName: 'Иванов',
              middleName: 'Иванович',
            },
          ];
        },
      },
    },
  }) as TicketsService;

  assert.deepEqual(await service.ticketSpecialists(), [
    {
      Id: 'employee-profile-id',
      FirstName: 'Иван',
      LastName: 'Иванов',
      MiddleName: 'Иванович',
    },
  ]);
  assert.deepEqual(findArgs, {
    where: { user: { is: { tenantId: null } } },
    select: { id: true, firstName: true, lastName: true, middleName: true },
    orderBy: [{ lastName: 'asc' }, { id: 'asc' }],
  });
});

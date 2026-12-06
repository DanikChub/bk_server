import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ForbiddenException } from '@nestjs/common';
import { Principal } from '../src/auth/auth.types';
import { TicketsService } from '../src/tickets/tickets.service';

const principal = (permissions: string[]): Principal => ({
  id: '00000000-0000-4000-8000-000000000001',
  tenantId: null,
  userName: 'staff',
  email: 'staff@example.test',
  name: null,
  surname: null,
  phoneNumber: null,
  roles: [],
  permissions,
  mustChangePassword: false,
});

test('setting a ticket constraint requires both Ticket and Ticket.Edit', async () => {
  const service = Object.create(TicketsService.prototype) as TicketsService;
  const input = {
    constraintTypeId: '00000000-0000-4000-8000-000000000002',
    value: 3,
  };

  await assert.rejects(
    service.setTicketConstraint('1', input, principal(['Ticket'])),
    ForbiddenException,
  );
  await assert.rejects(
    service.setTicketConstraint('1', input, principal(['Ticket.Edit'])),
    ForbiddenException,
  );
});

test('staff ticket details require the legacy specialist profile read permission', async () => {
  const service = Object.assign(Object.create(TicketsService.prototype), {
    database: {
      transaction: (
        run: (database: { query: () => Promise<{ rows: unknown[] }> }) => unknown,
      ) => run({ query: async () => ({ rows: [{ Id: '1' }] }) }),
    },
  }) as TicketsService;

  await assert.rejects(
    service.details('1', principal(['Ticket.Get'])),
    ForbiddenException,
  );
});

test('legacy ticket status list keeps the unfiltered, unsorted full catalog projection', async () => {
  let query: unknown = 'not-called';
  const service = Object.assign(Object.create(TicketsService.prototype), {
    prisma: {
      ticketStatuses: {
        findMany: async (input?: unknown) => {
          query = input;
          return [
            {
              id: '00000000-0000-4000-8000-000000000003',
              name: 'Pending',
              isPublic: false,
              displayName: 'Ожидает',
              style: 'muted',
              displayNameMany: 'Ожидают',
              icon: 'clock',
            },
          ];
        },
      },
    },
  }) as TicketsService;

  assert.deepEqual(await service.listLegacyStatuses(), [
    {
      Id: '00000000-0000-4000-8000-000000000003',
      Name: 'Pending',
      DisplayName: 'Ожидает',
      DisplayNameMany: 'Ожидают',
      Style: 'muted',
      Icon: 'clock',
      IsPublic: false,
    },
  ]);
  assert.equal(query, undefined);
});

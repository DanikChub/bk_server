import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CustomersService } from '../src/customers/customers.service';

test('customer statistics fill empty catalogs and preserve recorded contract limits', async () => {
  const contracts = {
    contractStartDate: new Date('2023-01-15'),
    contractFinishDate: new Date('2023-02-01'),
  };
  const catalog = { findMany: async () => [{ id: 'a', name: 'A' }] };
  const empty = { groupBy: async () => [] };
  const prisma = {
    ticketTypes: catalog,
    ticketSections: catalog,
    constraintTypes: catalog,
    contractTicketsByTicketSectionByMonths: empty,
    contractTicketsByTicketTypeByMonths: empty,
    contractConstraintsByMonths: {
      findMany: async () => [
        {
          year: 2023,
          month: 1,
          contractId: 'first',
          constraintTypeId: 'a',
          sum: 3,
          maxCount: 7,
        },
      ],
    },
    contractSettings: {
      findMany: async () =>
        ['first', 'second'].map((contractId) => ({
          contractId,
          contracts,
          constraintTypeId: 'a',
          max: 10,
        })),
    },
  };
  const service = new CustomersService(prisma as never, {} as never, {} as never);
  const months = await service.statistics('customer', true);
  const [january, february, march] = months.reverse();
  assert.deepEqual(january!.constraintsByMonths, [{ name: 'A', sum: 3, maxCount: 17 }]);
  assert.equal(february!.constraintsByMonths[0]!.maxCount, 20);
  assert.equal(march!.constraintsByMonths[0]!.maxCount, 0);
  assert.deepEqual(march!.ticketTypesByMonths, [{ name: 'A', count: 0 }]);
  assert.deepEqual(march!.ticketSectionsByMonths, [{ name: 'A', count: 0 }]);
});

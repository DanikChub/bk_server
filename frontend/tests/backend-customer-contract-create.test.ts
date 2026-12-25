import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createContract,
} from '../src/entities/contract/model/create-contract';

const input = {
  name: 'Договор клиента',
  contractPayer: 'Администрация клиента',
  creationTime: '2026-12-03',
  tenantId: 'tenant-id',
  statusId: 'status-id',
  startsAt: '2026-12-03',
  endsAt: '2027-12-03',
  servicePackageId: 'package-id',
  tags: [' Приоритетный ', ' ', 'Новый клиент'],
  limits: [
    { name: 'бухучет', constraintTypeId: 'accounting-id', max: 3 },
    { name: 'претензии', constraintTypeId: 'claim-id', max: 4 },
    { name: 'нпа', constraintTypeId: 'npa-id', max: 15 },
    { name: 'торги', constraintTypeId: 'trading-id', max: 8 },
    { name: 'закупки', constraintTypeId: 'purchase-id', max: 0 },
  ],
};

test('contract creation sends one request including package, tags and validated limit fields', async () => {
  const calls: Array<[string, unknown]> = [];
  const result = await createContract(input, async <T>(path: string, body: unknown) => {
    calls.push([path, body]);
    return (path === 'contracts' ? { id: 'contract-id' } : {}) as T;
  });

  assert.equal(result.id, 'contract-id');
  assert.deepEqual(calls.map(([path]) => path), ['contracts']);
  assert.deepEqual(calls[0]?.[1], {
    name: input.name,
    contractPayer: input.contractPayer,
    creationTime: '2026-12-03T00:00:00.000Z',
    tenantId: input.tenantId,
    statusId: input.statusId,
    contractStartDate: '2026-12-03T00:00:00.000Z',
    contractFinishDate: '2027-12-03T00:00:00.000Z',
    servicePackageId: input.servicePackageId,
    tags: ['Приоритетный', 'Новый клиент'],
    limits: [
      { constraintTypeId: 'accounting-id', max: 3 },
      { constraintTypeId: 'claim-id', max: 4 },
      { constraintTypeId: 'npa-id', max: 15 },
      { constraintTypeId: 'trading-id', max: 8 },
    ],
  });
});

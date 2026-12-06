import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  saveContractLegacySequence,
  LegacyContractCreateError,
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

test('contract creation keeps the legacy ordered, separate writes', async () => {
  const calls: Array<[string, unknown]> = [];
  const result = await saveContractLegacySequence(input, async <T>(path: string, body: unknown) => {
    calls.push([path, body]);
    return (path === 'contracts' ? { id: 'contract-id' } : {}) as T;
  });

  assert.equal(result.id, 'contract-id');
  assert.deepEqual(calls.map(([path]) => path), [
    'contracts',
    'contracts/contract-id/service-packages',
    'contracts/contract-id/tags',
    'contracts/contract-id/tags',
    'contracts/contract-id/limits',
    'contracts/contract-id/limits',
    'contracts/contract-id/limits',
    'contracts/contract-id/limits',
  ]);
  assert.deepEqual(calls[0]?.[1], {
    name: input.name,
    contractPayer: input.contractPayer,
    creationTime: '2026-12-03T00:00:00.000Z',
    tenantId: input.tenantId,
    statusId: input.statusId,
    contractStartDate: '2026-12-03T00:00:00.000Z',
    contractFinishDate: '2027-12-03T00:00:00.000Z',
  });
  assert.deepEqual(calls[2]?.[1], { name: 'Приоритетный' });
  assert.deepEqual(calls.slice(4).map(([, body]) => (body as { constraintTypeId: string }).constraintTypeId), [
    'npa-id', 'trading-id', 'accounting-id', 'claim-id',
  ]);
});

test('later customer contract failure retains the created contract ID and prior writes', async () => {
  const calls: string[] = [];
  await assert.rejects(
    saveContractLegacySequence(input, async <T>(path: string) => {
      calls.push(path);
      if (path === 'contracts') return { id: 'contract-id' } as T;
      if (path.endsWith('/tags')) throw new Error('tag denied');
      return {} as T;
    }),
    (error: unknown) => {
      assert.ok(error instanceof LegacyContractCreateError);
      assert.equal(error.contractId, 'contract-id');
      assert.equal(error.message, 'tag denied');
      return true;
    },
  );
  assert.deepEqual(calls, [
    'contracts',
    'contracts/contract-id/service-packages',
    'contracts/contract-id/tags',
  ]);
});

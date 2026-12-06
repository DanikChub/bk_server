import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ContractStore,
  ContractTarget,
  LegacyContractRow,
  LegacyContractSource,
  migrateLegacyContracts,
} from '../src/migration/contracts';

const tenantId = '00000000-0000-4000-8000-000000000001';
const packageId = '00000000-0000-4000-8000-000000000002';
const statusIds = {
  draft: '00000000-0000-4000-8000-000000000003',
  complete: '00000000-0000-4000-8000-000000000004',
  'in progress': '00000000-0000-4000-8000-000000000005',
};

function legacyContract(
  Id: number,
  overrides: Partial<LegacyContractRow> = {},
): LegacyContractRow {
  return {
    Id,
    ContractEnd: new Date('2024-01-01T00:00:00Z'),
    ContractNumber: 'Договор 12',
    ContractStart: new Date('2023-01-01T00:00:00Z'),
    IsActive: true,
    ContractCreated: new Date('2023-01-02T00:00:00Z'),
    NotSigned: false,
    VendorDisplayName: 'Компания',
    VendorAddress: 'Москва',
    ServicePackageName: 'Полный',
    ...overrides,
  };
}

function makeSource(rows: LegacyContractRow[]): LegacyContractSource {
  return {
    async listContracts() {
      return rows;
    },
  };
}

function makeTarget(overrides: Partial<ContractStore> = {}) {
  const inserted: ContractTarget[] = [];
  const store: ContractStore = {
    async listContracts() {
      return [];
    },
    async findTenantId(displayName, address) {
      assert.equal(displayName, 'Компания');
      assert.equal(address, 'Москва');
      return tenantId;
    },
    async findServicePackageId(name) {
      assert.equal(name, 'Полный');
      return packageId;
    },
    async findStatusId(code) {
      return statusIds[code as keyof typeof statusIds] ?? null;
    },
    async insertContractWithServicePackage(contract) {
      inserted.push(contract);
    },
    ...overrides,
  };
  return { store, inserted };
}

test('legacy contract maps draft/complete/open status, flags, dates and package relation', async () => {
  const { store, inserted } = makeTarget();
  const rows = [
    legacyContract(1, {
      ContractCreated: null,
      NotSigned: true,
      ContractStart: new Date('2021-01-01T00:00:00Z'),
    }),
    legacyContract(2, { ContractStart: new Date('2022-01-01T00:00:00Z') }),
    legacyContract(3, {
      ContractStart: new Date('2023-01-01T00:00:00Z'),
      ContractEnd: new Date('2027-01-01T00:00:00Z'),
      IsActive: false,
    }),
  ];
  let nextId = 0;
  const result = await migrateLegacyContracts(makeSource(rows), store, {
    dryRun: false,
    createId: () => `00000000-0000-4000-8000-${String(++nextId).padStart(12, '0')}`,
    now: () => new Date('2025-01-01T00:00:00Z'),
  });

  assert.equal(result.sourceCount, 3);
  assert.equal(result.inserted, 3);
  assert.deepEqual(
    inserted.map((contract) => contract.statusId),
    [statusIds.draft, statusIds.complete, statusIds['in progress']],
  );
  assert.equal(inserted[0]?.name, 'Договор 12');
  assert.equal(inserted[0]?.creationTime.toISOString(), '2021-01-01T00:00:00.000Z');
  assert.equal(inserted[0]?.isDraft, true);
  assert.equal(inserted[0]?.isArchive, false);
  assert.equal(inserted[2]?.isArchive, true);
  assert.equal(inserted[2]?.tenantId, tenantId);
  assert.equal(inserted[2]?.servicePackageId, packageId);
});

test('legacy contract skips an existing date pair and dry-run does not insert', async () => {
  const existing = legacyContract(8);
  const { store, inserted } = makeTarget({
    async listContracts() {
      return [{ startDate: existing.ContractStart, finishDate: existing.ContractEnd }];
    },
  });
  const result = await migrateLegacyContracts(makeSource([existing]), store, {
    dryRun: true,
    createId: () => assert.fail('dry-run must not allocate an ID'),
  });

  assert.equal(result.planned, 0);
  assert.equal(result.skipped, 1);
  assert.deepEqual(inserted, []);
});

test('legacy contract migration stops when its tenant is not mapped', async () => {
  const { store } = makeTarget({
    async findTenantId() {
      return null;
    },
  });
  await assert.rejects(
    migrateLegacyContracts(makeSource([legacyContract(42)]), store, {
      dryRun: true,
      createId: () => 'unused',
    }),
    /Legacy contract 42 has no matching tenant profile/,
  );
});

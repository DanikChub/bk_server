import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LegacyTenantSource,
  LegacyTenantStore,
  migrateLegacyTenants,
} from '../src/migration/tenants';

const vendor = {
  Id: 4201,
  DisplayName: 'Клиент отображаемый',
  Address: 'Москва',
  ContactEmail: 'contact@example.test',
  Description: 'Описание',
  DirectorEmail: 'director@example.test',
  DirectorFullName: 'Иванов Иван Иванович',
  DirectorPhone: '+7 999 123 45 67, доб. 10',
  Innnumber: '7700000001',
  IsActive: true,
  Kppnumber: '770001001',
  OfficialName: 'Полное название',
  ShortName: 'Короткое',
  SiteUrl: 'нет',
  CommentNotes: 'Примечание',
  RegionTitle: 'Москва',
  DirectorLogin: 'director.login',
  ContractOwner: 'Владелец',
};

function source(overrides: Partial<LegacyTenantSource> = {}): LegacyTenantSource {
  return {
    async listVendors() {
      return [vendor];
    },
    async listTenantProfileUsers() {
      return [
        {
          UserName: 'director.login',
          PasswordHash: null,
          PhoneNumberConfirmed: true,
          Created: new Date('2019-03-04T05:06:07Z'),
          Updated: new Date('2020-04-05T06:07:08Z'),
          DateOfBirth: new Date('1980-01-02T00:00:00Z'),
          JobPost: 'Руководитель',
        },
      ];
    },
    async listAspNetUsers() {
      return [
        {
          UserName: 'director.login',
          FirstName: 'Иван',
          Email: 'director@example.test',
          PasswordHash: 'legacy-hash',
        },
      ];
    },
    ...overrides,
  };
}

function target(overrides: Partial<LegacyTenantStore> = {}) {
  const inserted: Parameters<LegacyTenantStore['insertTenant']>[0][] = [];
  const store: LegacyTenantStore = {
    async listTenantNames() {
      return [];
    },
    async hasIdentityUser() {
      return false;
    },
    async findRegionId(name) {
      assert.equal(name, 'Москва');
      return '00000000-0000-4000-8000-000000000001';
    },
    async insertTenant(data) {
      inserted.push(data);
    },
    ...overrides,
  };
  return { store, inserted };
}

function options(dryRun = false) {
  let next = 0;
  return {
    dryRun,
    createId: () => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`,
    logger: {
      rowFailure: (id: number) => assert.fail(`unexpected vendor failure ${id}`),
    },
    now: () => new Date('2026-01-02T03:04:05Z'),
  };
}

test('legacy tenant import maps vendor, admin identity, contact and existing HD profile', async () => {
  const { store, inserted } = target();
  const result = await migrateLegacyTenants(source(), store, options());

  assert.equal(result.inserted, 1);
  assert.equal(result.failed, 0);
  const migrated = inserted[0];
  assert.ok(migrated);
  assert.equal(migrated.tenantName, 'CUSTOMER_4201');
  assert.equal(migrated.identityUser.userName, 'director.login');
  assert.equal(migrated.identityUser.name, 'Иван');
  assert.equal(migrated.identityUser.surname, 'Иванов');
  assert.equal(migrated.identityUser.passwordHash, 'legacy-hash');
  assert.equal(migrated.identityUser.phoneNumber, null);
  assert.equal(migrated.identityUser.phoneNumberConfirmed, true);
  assert.equal(
    migrated.identityUser.creationTime.toISOString(),
    '2019-03-04T05:06:07.000Z',
  );
  assert.equal(migrated.customerProfileNote, vendor.DirectorPhone);
  assert.equal(migrated.customerProfileJobPost, 'Руководитель');
  assert.equal(
    migrated.customerProfileDateOfBirth?.toISOString(),
    '1980-01-02T00:00:00.000Z',
  );
  assert.equal(migrated.customerProfileLastName, 'Иванов');
  assert.equal(migrated.vendor.SiteUrl, 'нет');
  assert.equal(migrated.regionId, '00000000-0000-4000-8000-000000000001');
  assert.equal(migrated.contactIdentityUserId, migrated.identityUser.id);
});

test('legacy tenant import skips existing tenant names and global usernames', async () => {
  let usernameChecks = 0;
  const existingTenant = target({
    async listTenantNames() {
      return ['CUSTOMER_4201'];
    },
  });
  const byTenant = await migrateLegacyTenants(source(), existingTenant.store, options());
  assert.equal(byTenant.skipped, 1);
  assert.equal(existingTenant.inserted.length, 0);

  const existingUser = target({
    async hasIdentityUser(userName) {
      usernameChecks++;
      assert.equal(userName, 'director.login');
      return true;
    },
  });
  const byUser = await migrateLegacyTenants(source(), existingUser.store, options());
  assert.equal(byUser.skipped, 1);
  assert.equal(usernameChecks, 1);
  assert.equal(existingUser.inserted.length, 0);
});

test('legacy tenant dry-run plans rows without inserting and reports missing regions', async () => {
  const { store, inserted } = target();
  const planned = await migrateLegacyTenants(source(), store, options(true));
  assert.equal(planned.planned, 1);
  assert.equal(planned.inserted, 0);
  assert.equal(inserted.length, 0);

  const failures: number[] = [];
  const noRegion = target({
    async findRegionId() {
      return null;
    },
  });
  const failed = await migrateLegacyTenants(source(), noRegion.store, {
    ...options(),
    logger: { rowFailure: (id) => failures.push(id) },
  });
  assert.equal(failed.failed, 1);
  assert.deepEqual(failures, [4201]);
  assert.equal(noRegion.inserted.length, 0);
});

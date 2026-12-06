import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LegacyCustomerProfile,
  LegacyCustomerProfileSource,
  LegacyCustomerProfileStore,
  migrateLegacyCustomerProfiles,
} from '../src/migration/customer-profiles';

const profile: LegacyCustomerProfile = {
  Id: 522,
  UserName: 'customer.login',
  UserEmail: 'old-email@example.test',
  PasswordHash: 'legacy-hash',
  FirstName: 'Иван',
  LastName: 'Иванов',
  MiddleName: 'Иванович',
  EmailConfirmed: true,
  PhoneNumber: '+7 999 123 45 67, добавочный 10',
  PhoneNumberConfirmed: true,
  VendorId: 72,
  VendorAddress: 'Москва',
  VendorInnnumber: '7700000001',
  JobPost: 'Менеджер',
  Created: new Date('2019-03-04T05:06:07Z'),
  Updated: new Date('2020-04-05T06:07:08Z'),
  DateOfBirth: new Date('1980-01-02T00:00:00Z'),
};

function makeSource(rows = [profile]): LegacyCustomerProfileSource {
  return {
    async listCustomerProfiles() {
      return rows;
    },
  };
}

function makeTarget(overrides: Partial<LegacyCustomerProfileStore> = {}) {
  const inserted: Parameters<LegacyCustomerProfileStore['insertCustomerProfile']>[0][] =
    [];
  const store: LegacyCustomerProfileStore = {
    async listProfileUserNames() {
      return [];
    },
    async findTenantId(address, innNumber) {
      assert.equal(address, 'Москва');
      assert.equal(innNumber, '7700000001');
      return '00000000-0000-4000-8000-000000000001';
    },
    async insertCustomerProfile(row) {
      inserted.push(row);
    },
    ...overrides,
  };
  return { store, inserted };
}

function makeOptions(dryRun = false) {
  let next = 0;
  return {
    dryRun,
    createId: () => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`,
    logger: {
      rowFailure: (id: number) => assert.fail(`unexpected profile failure ${id}`),
    },
  };
}

test('legacy customer profile imports identity, profile, password, phone and dates', async () => {
  const { store, inserted } = makeTarget();
  const result = await migrateLegacyCustomerProfiles(makeSource(), store, makeOptions());

  assert.equal(result.inserted, 1);
  assert.equal(result.failed, 0);
  const migrated = inserted[0];
  assert.ok(migrated);
  assert.equal(migrated.userName, 'customer.login');
  assert.equal(migrated.identityEmail, 'customer.login@kv.system');
  assert.equal(migrated.normalizedEmail, 'CUSTOMER.LOGIN@KV.SYSTEM');
  assert.equal(migrated.emailConfirmed, true);
  assert.equal(migrated.passwordHash, 'legacy-hash');
  assert.equal(migrated.phoneNumber, null);
  assert.equal(migrated.phoneNumberConfirmed, true);
  assert.equal(migrated.name, 'Иван');
  assert.equal(migrated.surname, 'Иванов');
  assert.equal(migrated.profileEmail, 'old-email@example.test');
  assert.equal(migrated.profileNote, profile.PhoneNumber);
  assert.equal(migrated.profileJobPost, 'Менеджер');
  assert.equal(migrated.profileLastName, 'Иванов');
  assert.equal(migrated.profileMiddleName, 'Иванович');
  assert.equal(migrated.profileDateOfBirth?.toISOString(), '1980-01-02T00:00:00.000Z');
  assert.equal(migrated.tenantId, '00000000-0000-4000-8000-000000000001');
});

test('legacy customer profiles skip existing usernames and special vendor 87', async () => {
  const existing = makeTarget({
    async listProfileUserNames() {
      return ['customer.login'];
    },
  });
  const duplicate = await migrateLegacyCustomerProfiles(
    makeSource(),
    existing.store,
    makeOptions(),
  );
  assert.equal(duplicate.skipped, 1);
  assert.equal(existing.inserted.length, 0);

  const specialProfile = { ...profile, VendorId: 87 };
  const special = makeTarget();
  const skipped = await migrateLegacyCustomerProfiles(
    makeSource([specialProfile]),
    special.store,
    makeOptions(),
  );
  assert.equal(skipped.skipped, 1);
  assert.equal(special.inserted.length, 0);
});

test('legacy customer profile dry-run and blank username follow legacy email fallbacks', async () => {
  const blankUserName = {
    ...profile,
    UserName: '  ',
    UserEmail: 'fallback@example.test',
  };
  const { store, inserted } = makeTarget();
  const preview = await migrateLegacyCustomerProfiles(
    makeSource([blankUserName]),
    store,
    makeOptions(true),
  );
  assert.equal(preview.planned, 1);
  assert.equal(preview.inserted, 0);
  assert.equal(inserted.length, 0);

  const migrated = await migrateLegacyCustomerProfiles(
    makeSource([blankUserName]),
    store,
    makeOptions(),
  );
  assert.equal(migrated.inserted, 1);
  assert.equal(inserted[0]?.userName, 'fallback@example.test');
  assert.equal(inserted[0]?.identityEmail, '@kv.system');
});

test('legacy customer profile migration stops on the first missing tenant', async () => {
  const secondProfile = { ...profile, Id: 523, UserName: 'second.login' };
  let lookups = 0;
  const target = makeTarget({
    async findTenantId() {
      lookups++;
      return null;
    },
  });

  await assert.rejects(
    migrateLegacyCustomerProfiles(
      makeSource([profile, secondProfile]),
      target.store,
      makeOptions(),
    ),
    /Legacy customer tenant does not exist/,
  );
  assert.equal(lookups, 1);
  assert.equal(target.inserted.length, 0);
});

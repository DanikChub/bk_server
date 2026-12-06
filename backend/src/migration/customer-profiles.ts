import { parseLegacyFullName } from './tenants';

export interface LegacyCustomerProfile {
  Id: number;
  UserName: string | null;
  UserEmail: string | null;
  PasswordHash: string | null;
  FirstName: string | null;
  LastName: string | null;
  MiddleName: string | null;
  EmailConfirmed: boolean;
  PhoneNumber: string | null;
  PhoneNumberConfirmed: boolean;
  VendorId: number;
  VendorAddress: string | null;
  VendorInnnumber: string | null;
  JobPost: string | null;
  Created: Date;
  Updated: Date;
  DateOfBirth: Date | null;
}

export interface LegacyCustomerProfileSource {
  listCustomerProfiles(): Promise<LegacyCustomerProfile[]>;
}

export interface MigratedCustomerProfile {
  identityUserId: string;
  userName: string;
  identityEmail: string;
  normalizedEmail: string;
  emailConfirmed: boolean;
  passwordHash: string | null;
  phoneNumber: string | null;
  phoneNumberConfirmed: boolean;
  name: string | null;
  surname: string | null;
  creationTime: Date;
  lastModificationTime: Date;
  tenantId: string;
  profileId: string;
  profileConcurrencyStamp: string;
  profileEmail: string | null;
  profileNote: string | null;
  profileDateOfBirth: Date | null;
  profileJobPost: string | null;
  profileLastName: string | null;
  profileFirstName: string | null;
  profileMiddleName: string | null;
}

export interface LegacyCustomerProfileStore {
  listProfileUserNames(): Promise<Array<string | null>>;
  findTenantId(address: string | null, innNumber: string | null): Promise<string | null>;
  insertCustomerProfile(profile: MigratedCustomerProfile): Promise<void>;
}

export interface CustomerProfileMigrationOptions {
  dryRun: boolean;
  createId: () => string;
}

function parseUserName(profile: LegacyCustomerProfile) {
  return profile.UserName?.trim() ? profile.UserName : profile.UserEmail;
}

function nonBlank(value: string | null) {
  return value?.trim() ? value : null;
}

function mapProfile(
  source: LegacyCustomerProfile,
  tenantId: string,
  options: CustomerProfileMigrationOptions,
): MigratedCustomerProfile {
  const rawFullName = `${source.LastName ?? ''} ${source.FirstName ?? ''} ${source.MiddleName ?? ''}`;
  const parsedName = parseLegacyFullName(rawFullName);
  const lastName = parsedName.parsed ? parsedName.lastName : nonBlank(source.LastName);
  const firstName = parsedName.parsed ? parsedName.firstName : nonBlank(source.FirstName);
  const middleName = parsedName.parsed
    ? parsedName.middleName
    : nonBlank(source.MiddleName);
  const legacyUserName = parseUserName(source);
  const longPhone = (source.PhoneNumber?.length ?? 0) > 16;

  if (legacyUserName === null) {
    throw new Error('Legacy profile has neither UserName nor Email.');
  }

  return {
    identityUserId: options.createId(),
    userName: legacyUserName,
    identityEmail: `${source.UserName?.trim() ?? ''}@kv.system`,
    normalizedEmail: `${source.UserName?.trim() ?? ''}@kv.system`.toUpperCase(),
    emailConfirmed: source.EmailConfirmed,
    passwordHash: source.PasswordHash,
    phoneNumber: longPhone ? null : source.PhoneNumber,
    phoneNumberConfirmed: source.PhoneNumberConfirmed,
    name: firstName,
    surname: lastName,
    creationTime: source.Created,
    lastModificationTime: source.Updated,
    tenantId,
    profileId: options.createId(),
    profileConcurrencyStamp: options.createId(),
    profileEmail: source.UserEmail,
    profileNote: longPhone ? source.PhoneNumber : null,
    profileDateOfBirth: source.DateOfBirth,
    profileJobPost: source.JobPost,
    profileLastName: lastName,
    profileFirstName: firstName,
    profileMiddleName: middleName,
  };
}

export async function migrateLegacyCustomerProfiles(
  source: LegacyCustomerProfileSource,
  target: LegacyCustomerProfileStore,
  options: CustomerProfileMigrationOptions,
) {
  const [profiles, existingProfileUserNames] = await Promise.all([
    source.listCustomerProfiles(),
    target.listProfileUserNames(),
  ]);
  const existing = new Set(existingProfileUserNames);
  let planned = 0;
  let inserted = 0;
  let skipped = 0;

  for (const profile of profiles) {
    if (existing.has(profile.UserName)) {
      skipped++;
      continue;
    }

    const tenantId = await target.findTenantId(
      profile.VendorAddress,
      profile.VendorInnnumber,
    );
    if (!tenantId) throw new Error('Legacy customer tenant does not exist in target.');
    if (profile.VendorId === 87) {
      skipped++;
      continue;
    }

    const migrated = mapProfile(profile, tenantId, options);
    planned++;
    if (options.dryRun) continue;
    await target.insertCustomerProfile(migrated);
    inserted++;
  }

  return {
    sourceCount: profiles.length,
    planned,
    inserted,
    skipped,
    failed: 0,
    dryRun: options.dryRun,
  };
}

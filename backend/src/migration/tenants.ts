export interface LegacyVendor {
  Id: number;
  DisplayName: string | null;
  Address: string | null;
  ContactEmail: string | null;
  Description: string | null;
  DirectorEmail: string | null;
  DirectorFullName: string | null;
  DirectorPhone: string | null;
  Innnumber: string | null;
  IsActive: boolean;
  Kppnumber: string | null;
  OfficialName: string | null;
  ShortName: string | null;
  SiteUrl: string | null;
  CommentNotes: string | null;
  RegionTitle: string | null;
  DirectorLogin: string | null;
  ContractOwner: string | null;
}

export interface LegacyTenantProfileUser {
  UserName: string | null;
  PasswordHash: string | null;
  PhoneNumberConfirmed: boolean;
  Created: Date;
  Updated: Date;
  DateOfBirth: Date | null;
  JobPost: string | null;
}

export interface LegacyAspNetUser {
  UserName: string | null;
  FirstName: string | null;
  Email: string | null;
  PasswordHash: string | null;
}

export interface LegacyTenantSource {
  listVendors(): Promise<LegacyVendor[]>;
  listTenantProfileUsers(): Promise<LegacyTenantProfileUser[]>;
  listAspNetUsers(): Promise<LegacyAspNetUser[]>;
}

export interface TenantIdentityUser {
  id: string;
  tenantId: string;
  userName: string;
  email: string;
  name: string | null;
  surname: string | null;
  passwordHash: string | null;
  phoneNumber: string | null;
  phoneNumberConfirmed: boolean;
  isActive: boolean;
  creationTime: Date;
  lastModificationTime: Date | null;
  securityStamp: string;
  concurrencyStamp: string;
}

export interface MigratedTenantData {
  tenantId: string;
  tenantName: string;
  tenantConcurrencyStamp: string;
  tenantProfileId: string;
  tenantProfileConcurrencyStamp: string;
  tenantProfileCreationTime: Date;
  regionId: string;
  vendor: LegacyVendor;
  contactProfileId: string;
  contactProfileConcurrencyStamp: string;
  contactProfileCreationTime: Date;
  contactIdentityUserId: string;
  identityUser: TenantIdentityUser;
  customerProfileId: string;
  customerProfileConcurrencyStamp: string;
  customerProfileCreationTime: Date;
  customerProfileLastModificationTime: Date | null;
  customerProfileDateOfBirth: Date | null;
  customerProfileJobPost: string | null;
  customerProfileNote: string | null;
  customerProfileLastName: string | null;
  customerProfileFirstName: string | null;
  customerProfileMiddleName: string | null;
  customerProfileTenantId: string;
  roleId: string;
  roleConcurrencyStamp: string;
}

export interface LegacyTenantStore {
  listTenantNames(): Promise<string[]>;
  hasIdentityUser(userName: string): Promise<boolean>;
  findRegionId(name: string | null): Promise<string | null>;
  insertTenant(data: MigratedTenantData): Promise<void>;
}

export interface TenantMigrationOptions {
  dryRun: boolean;
  createId: () => string;
  logger: { rowFailure(legacyId: number, error: unknown): void };
  now?: () => Date;
}

export interface TenantMigrationResult {
  sourceCount: number;
  planned: number;
  inserted: number;
  skipped: number;
  failed: number;
  dryRun: boolean;
}

const FALLBACK_CREATION_TIME = new Date('2016-12-09T13:45:10.000Z');

export function parseLegacyFullName(fullName: string | null) {
  if (fullName === null)
    return { lastName: null, firstName: null, middleName: null, parsed: false };
  const parts = fullName.replace(/\s+/g, ' ').replaceAll('.', '. ').trim().split(' ');
  if (parts.length !== 3)
    return { lastName: null, firstName: null, middleName: null, parsed: false };
  return {
    lastName: parts[0]!.trim() || null,
    firstName: parts[1]!.trim() || null,
    middleName: parts[2]!.trim() || null,
    parsed: true,
  };
}

function userNameFor(vendor: LegacyVendor) {
  return vendor.DirectorLogin?.trim() ? vendor.DirectorLogin : vendor.DirectorEmail;
}

function makeTenantData(
  vendor: LegacyVendor,
  userName: string,
  tenantProfileUser: LegacyTenantProfileUser | undefined,
  passwordHash: string | null,
  regionId: string,
  options: TenantMigrationOptions,
): MigratedTenantData {
  const tenantId = options.createId();
  const identityUserId = options.createId();
  const parsedName = parseLegacyFullName(vendor.DirectorFullName);
  const contactCreationTime = options.now?.() ?? new Date();
  const identityCreationTime = tenantProfileUser?.Created ?? FALLBACK_CREATION_TIME;
  const phoneIsNote = (vendor.DirectorPhone?.length ?? 0) > 16;

  return {
    tenantId,
    tenantName: `CUSTOMER_${vendor.Id}`,
    tenantConcurrencyStamp: options.createId(),
    tenantProfileId: tenantId,
    tenantProfileConcurrencyStamp: options.createId(),
    tenantProfileCreationTime: contactCreationTime,
    regionId,
    vendor,
    contactProfileId: options.createId(),
    contactProfileConcurrencyStamp: options.createId(),
    contactProfileCreationTime: contactCreationTime,
    contactIdentityUserId: identityUserId,
    identityUser: {
      id: identityUserId,
      tenantId,
      userName,
      email: vendor.DirectorEmail ?? '',
      name: parsedName.firstName,
      surname: parsedName.lastName,
      passwordHash,
      phoneNumber: phoneIsNote ? null : vendor.DirectorPhone,
      phoneNumberConfirmed: tenantProfileUser?.PhoneNumberConfirmed ?? false,
      isActive: vendor.IsActive,
      creationTime: identityCreationTime,
      lastModificationTime: tenantProfileUser?.Updated ?? null,
      securityStamp: options.createId(),
      concurrencyStamp: options.createId(),
    },
    customerProfileId: options.createId(),
    customerProfileConcurrencyStamp: options.createId(),
    customerProfileCreationTime: identityCreationTime,
    customerProfileLastModificationTime: tenantProfileUser?.Updated ?? null,
    customerProfileDateOfBirth: tenantProfileUser?.DateOfBirth ?? null,
    customerProfileJobPost: tenantProfileUser?.JobPost ?? 'Директор',
    customerProfileNote: phoneIsNote ? vendor.DirectorPhone : null,
    customerProfileLastName: parsedName.lastName,
    customerProfileFirstName: parsedName.firstName,
    customerProfileMiddleName: parsedName.middleName,
    customerProfileTenantId: tenantId,
    roleId: options.createId(),
    roleConcurrencyStamp: options.createId(),
  };
}

export async function migrateLegacyTenants(
  source: LegacyTenantSource,
  target: LegacyTenantStore,
  options: TenantMigrationOptions,
): Promise<TenantMigrationResult> {
  const [vendors, tenantProfileUsers, aspNetUsers, tenantNames] = await Promise.all([
    source.listVendors(),
    source.listTenantProfileUsers(),
    source.listAspNetUsers(),
    target.listTenantNames(),
  ]);
  const existingTenantNames = new Set(tenantNames);
  let planned = 0;
  let inserted = 0;
  let skipped = 0;
  let failed = 0;

  for (const vendor of vendors) {
    const tenantName = `CUSTOMER_${vendor.Id}`;
    if (existingTenantNames.has(tenantName)) {
      skipped++;
      continue;
    }

    try {
      const userName = userNameFor(vendor);
      if (userName === null)
        throw new Error('Legacy director username and email are empty.');
      if (await target.hasIdentityUser(userName)) {
        skipped++;
        continue;
      }

      const regionId = await target.findRegionId(vendor.RegionTitle);
      if (!regionId)
        throw new Error('Legacy region does not exist in the target database.');

      const tenantProfileUser = tenantProfileUsers.find(
        (profile) => profile.UserName === userName,
      );
      const parsedName = parseLegacyFullName(vendor.DirectorFullName);
      const parsedFirstName = parsedName.parsed ? parsedName.firstName : null;
      const fallbackUser = aspNetUsers.find(
        (user) =>
          user.UserName === userName &&
          user.FirstName === parsedFirstName &&
          user.Email === vendor.DirectorEmail,
      );
      const passwordHash =
        tenantProfileUser?.PasswordHash ?? fallbackUser?.PasswordHash ?? null;
      const data = makeTenantData(
        vendor,
        userName,
        tenantProfileUser,
        passwordHash,
        regionId,
        options,
      );

      planned++;
      if (options.dryRun) continue;
      await target.insertTenant(data);
      inserted++;
    } catch (error) {
      failed++;
      options.logger.rowFailure(vendor.Id, error);
    }
  }

  return {
    sourceCount: vendors.length,
    planned,
    inserted,
    skipped,
    failed,
    dryRun: options.dryRun,
  };
}

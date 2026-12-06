import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { RegisterDto } from '../auth/auth.dto';
import { AuthService } from '../auth/auth.service';
import { Principal } from '../auth/auth.types';
import { IdentitySettingsService } from '../auth/identity-settings.service';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { lockUser } from '../database/transaction-locks';
import { hashPassword } from '../auth/password';
import {
  decryptLegacyPassword,
  encryptLegacyPassword,
} from './legacy-password-encryption';
import {
  BirthdayRangeQueryDto,
  CreateCustomerUserProfileDto,
  CreateTenantUserDto,
  IdentityDirectoryQueryDto,
  UpdateCustomerUserProfileDto,
  UserDirectoryQueryDto,
} from './users.dto';
import { LegacyCustomerProfileResponse } from './users.responses';

function parseExtraProperties(value: string | null): Record<string, unknown> {
  if (!value) return {};
  const parsed: unknown = JSON.parse(value);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {};
  }
  return parsed as Record<string, unknown>;
}

function legacyCustomerProfile<T extends object>(
  profile: T,
): LegacyCustomerProfileResponse {
  const fields = Object.fromEntries(
    Object.entries(profile)
      .filter(([name]) => name !== 'extraProperties')
      .map(([name, value]) => [name[0]!.toUpperCase() + name.slice(1), value]),
  );
  return fields as LegacyCustomerProfileResponse;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly identitySettings: IdentitySettingsService,
  ) {}

  async identityUsersByTenantId(tenantId: string) {
    const users = await this.prisma.user.findMany({
      where: { tenantId, isDeleted: false },
      select: {
        id: true,
        tenantId: true,
        userName: true,
        name: true,
        surname: true,
        email: true,
        emailConfirmed: true,
        phoneNumber: true,
        phoneNumberConfirmed: true,
        isActive: true,
        lockoutEnabled: true,
        lockoutEnd: true,
        shouldChangePasswordOnNextLogin: true,
        creationTime: true,
        isExternal: true,
        twoFactorEnabled: true,
        extraProperties: true,
        concurrencyStamp: true,
      },
    });

    return users.map((user) => ({
      id: user.id,
      tenantId: user.tenantId,
      userName: user.userName,
      name: user.name,
      surname: user.surname,
      email: user.email,
      emailConfirmed: user.emailConfirmed,
      phoneNumber: user.phoneNumber,
      phoneNumberConfirmed: user.phoneNumberConfirmed,
      isActive: user.isActive,
      lockoutEnabled: user.lockoutEnabled,
      lockoutEnd: user.lockoutEnd,
      shouldChangePasswordOnNextLogin: user.shouldChangePasswordOnNextLogin,
      creationTime: user.creationTime,
      isExternal: user.isExternal,
      twoFactorEnabled: user.twoFactorEnabled,
      extraProperties: parseExtraProperties(user.extraProperties),
      concurrencyStamp: user.concurrencyStamp,
    }));
  }

  async identityDirectory(query: IdentityDirectoryQueryDto, actor: Principal) {
    if (actor.tenantId !== null) {
      throw new NotFoundException('Список пользователей недоступен.');
    }
    const where: Prisma.UserWhereInput = {
      tenantId: query.tenantId ?? null,
      isDeleted: false,
    };
    const search = query.search?.trim();
    if (search) {
      const terms = search.split(/\s+/).filter(Boolean);
      const fullNameMatch: Prisma.UserWhereInput = {
        AND: terms.map((term) => ({
          OR: [
            { surname: { contains: term, mode: 'insensitive' } },
            { name: { contains: term, mode: 'insensitive' } },
          ],
        })),
      };
      where.OR = [
        { userName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        fullNameMatch,
      ];
    }

    const [totalCount, users] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: [{ userName: 'asc' }, { id: 'asc' }],
        skip: query.skip,
        take: query.take,
        select: {
          id: true,
          tenantId: true,
          userName: true,
          name: true,
          surname: true,
          email: true,
          phoneNumber: true,
          isActive: true,
          creationTime: true,
          lockoutEnd: true,
          customerUserProfiles: { take: 1, select: { id: true } },
          employeeProfiles: { take: 1, select: { id: true } },
        },
      }),
    ]);

    return {
      items: users.map((user) => ({
        id: user.id,
        tenantId: user.tenantId,
        userName: user.userName,
        name: user.name,
        surname: user.surname,
        email: user.email,
        phoneNumber: user.phoneNumber,
        isActive: user.isActive,
        creationTime: user.creationTime,
        lockoutEnd: user.lockoutEnd,
        hasCustomerProfile: user.customerUserProfiles.length > 0,
        hasEmployeeProfile: user.employeeProfiles.length > 0,
      })),
      totalCount,
    };
  }

  async customerUserIdentity(profileId: string) {
    const profile = await this.prisma.customerProfile.findUnique({
      where: { id: profileId },
      select: { identityUserId: true },
    });
    if (!profile) throw new NotFoundException('Пользователь клиента не найден.');

    const user = await this.prisma.user.findFirst({
      where: { id: profile.identityUserId, isDeleted: false },
      select: {
        id: true,
        tenantId: true,
        userName: true,
        name: true,
        surname: true,
        email: true,
        emailConfirmed: true,
        phoneNumber: true,
        phoneNumberConfirmed: true,
        isActive: true,
        lockoutEnabled: true,
        lockoutEnd: true,
        shouldChangePasswordOnNextLogin: true,
        creationTime: true,
        isExternal: true,
        twoFactorEnabled: true,
        extraProperties: true,
        concurrencyStamp: true,
      },
    });
    if (!user) throw new NotFoundException('Пользователь клиента не найден.');

    return {
      id: user.id,
      tenantId: user.tenantId,
      userName: user.userName,
      name: user.name,
      surname: user.surname,
      email: user.email,
      emailConfirmed: user.emailConfirmed,
      phoneNumber: user.phoneNumber,
      phoneNumberConfirmed: user.phoneNumberConfirmed,
      isActive: user.isActive,
      lockoutEnabled: user.lockoutEnabled,
      lockoutEnd: user.lockoutEnd,
      shouldChangePasswordOnNextLogin: user.shouldChangePasswordOnNextLogin,
      creationTime: user.creationTime,
      isExternal: user.isExternal,
      twoFactorEnabled: user.twoFactorEnabled,
      extraProperties: parseExtraProperties(user.extraProperties),
      concurrencyStamp: user.concurrencyStamp,
    };
  }

  async customerUserRoles(profileId: string) {
    const profile = await this.prisma.customerProfile.findUnique({
      where: { id: profileId },
      select: { identityUserId: true },
    });
    if (!profile) throw new NotFoundException('Пользователь клиента не найден.');

    const assignments = await this.prisma.userRole.findMany({
      where: { userId: profile.identityUserId },
      select: {
        role: {
          select: {
            id: true,
            name: true,
            isDefault: true,
            isStatic: true,
            isPublic: true,
            extraProperties: true,
            concurrencyStamp: true,
          },
        },
      },
    });
    return assignments.map(({ role }) => ({
      id: role.id,
      name: role.name,
      isDefault: role.isDefault,
      isStatic: role.isStatic,
      isPublic: role.isPublic,
      extraProperties: parseExtraProperties(role.extraProperties),
      concurrencyStamp: role.concurrencyStamp,
    }));
  }

  async customerUserPassword(profileId: string) {
    const profile = await this.prisma.customerProfile.findUnique({
      where: { id: profileId },
      select: { extraProperties: true },
    });
    if (!profile) throw new NotFoundException('Пользователь клиента не найден.');

    const encryptedPassword = parseExtraProperties(
      profile.extraProperties,
    ).EncryptedPassword;
    if (typeof encryptedPassword !== 'string' || !encryptedPassword) {
      return 'Пароль не задан';
    }
    try {
      return decryptLegacyPassword(encryptedPassword);
    } catch {
      throw new BadRequestException('Расшифровка пароля пользователя не настроена.');
    }
  }

  async resetCustomerUserPassword(
    profileId: string,
    newPassword: string,
    actor: Principal,
  ) {
    await this.prisma.transaction(async (transaction) => {
      const profile = await transaction.customerProfile.findUnique({
        where: { id: profileId },
        select: {
          id: true,
          identityUserId: true,
          extraProperties: true,
        },
      });
      if (!profile) throw new NotFoundException('Пользователь клиента не найден.');

      await lockUser(transaction, profile.identityUserId);
      const user = await transaction.user.findFirst({
        where: { id: profile.identityUserId, isDeleted: false },
      });
      if (!user) throw new NotFoundException('Пользователь клиента не найден.');

      await this.identitySettings.validatePassword(
        newPassword,
        user.tenantId,
        transaction,
      );
      const extraProperties = parseExtraProperties(profile.extraProperties);
      const encryptedPassword = encryptLegacyPassword(newPassword);
      if (encryptedPassword) extraProperties.EncryptedPassword = encryptedPassword;
      else delete extraProperties.EncryptedPassword;

      const now = new Date();
      await transaction.user.update({
        where: { id: user.id },
        data: {
          passwordHash: await hashPassword(newPassword),
          securityStamp: randomUUID(),
          concurrencyStamp: randomUUID(),
          lastPasswordChangeTime: now,
          accessFailedCount: 0,
          lockoutEnd: null,
          lastModificationTime: now,
          lastModifierId: actor.id,
          entityVersion: { increment: 1 },
          shouldChangePasswordOnNextLogin: false,
        },
      });
      await transaction.customerProfile.update({
        where: { id: profile.id },
        data: {
          extraProperties: JSON.stringify(extraProperties),
          concurrencyStamp: randomUUID(),
          lastModificationTime: now,
          lastModifierId: actor.id,
        },
      });
      await transaction.authSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await transaction.$executeRaw`DELETE FROM public."NextSessions" WHERE "UserId" = ${user.id}::uuid`;
      await this.auth.revokeOidcAuthorizations(transaction, user.id);
      await this.auth.securityLog(transaction, 'ResetPassword', undefined, actor, {
        targetId: user.id,
      });
    });
    return { success: true };
  }

  async specialists() {
    const profiles = await this.prisma.customerProfile.findMany({
      where: {
        tenantId: null,
        user: { is: { isDeleted: false } },
      },
    });
    return profiles.map((profile) => legacyCustomerProfile(profile));
  }

  async customerUserProfiles() {
    const profiles = await this.prisma.customerProfile.findMany({
      where: { user: { is: { isDeleted: false } } },
      include: {
        user: true,
        organization: { select: { displayName: true } },
      },
    });
    return profiles.map(({ user, organization, ...profile }) => ({
      ...legacyCustomerProfile(profile),
      TenantProfileDisplayName: organization?.displayName ?? null,
      PhoneNumber: user.phoneNumber,
      UserName: user.userName,
      INN: null,
      KPP: null,
      Site: null,
      IsActive: user.isActive,
    }));
  }

  async setCustomerUserProfileActive(
    profileId: string,
    active: boolean,
    actor: Principal,
  ) {
    const profile = await this.prisma.customerProfile.findFirst({
      where: {
        id: profileId,
        user: { is: { isDeleted: false } },
      },
      select: { identityUserId: true },
    });
    if (!profile) throw new NotFoundException('Профиль пользователя не найден.');
    const modificationTime = new Date();
    await this.prisma.transaction(async (transaction) => {
      await this.auth.setActiveInTransaction(
        transaction,
        profile.identityUserId,
        active,
        actor,
        modificationTime,
        { revokeSessions: false, writeSecurityLog: false },
      );
      await transaction.customerProfile.update({
        where: { id: profileId },
        data: {
          lastModificationTime: modificationTime,
          lastModifierId: actor.id,
          concurrencyStamp: randomUUID(),
        },
      });
    });
    return { success: true };
  }

  async colleaguesByIdentityUserId(identityUserId: string) {
    const identityUser = await this.prisma.user.findUnique({
      where: { id: identityUserId },
      select: { id: true, tenantId: true, isDeleted: true },
    });
    if (!identityUser || identityUser.isDeleted) return [];

    const profiles = await this.prisma.customerProfile.findMany({
      where: {
        tenantId: identityUser.tenantId,
        id: { not: identityUser.id },
        user: { is: { isDeleted: false } },
      },
      include: {
        user: {
          select: { userName: true, phoneNumber: true, isActive: true },
        },
        organization: { select: { displayName: true } },
      },
    });

    return profiles.map((profile) => {
      const { user, organization, ...profileFields } = profile;
      return {
        id: profileFields.id,
        identityUserId: profileFields.identityUserId,
        tenantId: profileFields.tenantId,
        firstName: profileFields.firstName,
        lastName: profileFields.lastName,
        middleName: profileFields.middleName,
        jobPost: profileFields.jobPost,
        dateOfBirthDay: profileFields.dateOfBirthDay,
        userAvatarFileId: profileFields.userAvatarFileId,
        email: profileFields.email,
        country: profileFields.country,
        city: profileFields.city,
        street: profileFields.street,
        note: profileFields.note,
        creationTime: profileFields.creationTime,
        creatorId: profileFields.creatorId,
        lastModificationTime: profileFields.lastModificationTime,
        lastModifierId: profileFields.lastModifierId,
        userName: user.userName,
        phoneNumber: user.phoneNumber,
        isActive: user.isActive,
        tenantProfileDisplayName: organization?.displayName ?? null,
        inn: null,
        kpp: null,
        site: null,
      };
    });
  }

  async customerUserProfileByIdentityId(identityUserId: string, actor: Principal) {
    if (actor.tenantId !== null) throw new NotFoundException('Профиль не найден.');
    const profile = await this.prisma.customerProfile.findFirst({
      where: { identityUserId, user: { is: { isDeleted: false } } },
    });
    if (!profile) throw new NotFoundException('Профиль не найден.');
    return legacyCustomerProfile(profile);
  }

  async customerUserProfileByUserName(userName: string) {
    if (!userName) throw new BadRequestException('Укажите логин пользователя.');
    const profile = await this.prisma.customerProfile.findFirst({
      where: {
        user: { is: { userName, isDeleted: false } },
      },
      include: {
        user: { select: { userName: true, phoneNumber: true, isActive: true } },
        organization: { select: { displayName: true } },
      },
    });
    if (!profile) return null;
    const { user, organization } = profile;
    const fields = Object.fromEntries(
      Object.entries(profile).filter(
        ([name]) =>
          name !== 'user' &&
          name !== 'organization' &&
          name !== 'concurrencyStamp' &&
          name !== 'extraProperties',
      ),
    );
    return {
      ...legacyCustomerProfile(fields),
      TenantProfileDisplayName: organization?.displayName ?? null,
      PhoneNumber: user.phoneNumber,
      UserName: user.userName,
      INN: null,
      KPP: null,
      Site: null,
      IsActive: user.isActive,
    };
  }

  async createCustomerUserProfileByIdentityId(identityUserId: string, actor: Principal) {
    if (actor.tenantId !== null) throw new ForbiddenException();
    return this.prisma.transaction(async (transaction) => {
      await lockUser(transaction, identityUserId);
      const user = await transaction.user.findFirst({
        where: { id: identityUserId, isDeleted: false },
        select: {
          id: true,
          tenantId: true,
          name: true,
          surname: true,
          email: true,
        },
      });
      if (!user) throw new NotFoundException('Пользователь не найден.');
      const existing = await transaction.customerProfile.findFirst({
        where: { identityUserId },
        select: { id: true },
      });
      if (existing) throw new ConflictException('Профиль уже создан.');
      const profile = await transaction.customerProfile.create({
        data: {
          id: identityUserId,
          identityUserId,
          tenantId: user.tenantId,
          firstName: user.name,
          lastName: user.surname,
          middleName: '',
          email: user.email,
          jobPost: '',
          creationTime: new Date(),
          creatorId: actor.id,
        },
      });
      return legacyCustomerProfile(profile);
    });
  }

  async createCustomerUserProfile(input: CreateCustomerUserProfileDto, actor: Principal) {
    if (actor.tenantId !== null) throw new ForbiddenException();
    return this.prisma.transaction(async (transaction) => {
      const profile = await transaction.customerProfile.create({
        data: {
          id: input.id,
          identityUserId: input.identityUserId,
          userAvatarFileId: input.userAvatarFileId ?? null,
          tenantId: input.tenantId ?? null,
          firstName: input.firstName ?? '',
          lastName: input.lastName ?? '',
          middleName: input.middleName ?? '',
          jobPost: input.jobPost ?? null,
          dateOfBirthDay: input.dateOfBirthDay ? new Date(input.dateOfBirthDay) : null,
          country: input.country ?? null,
          city: input.city ?? null,
          street: input.street ?? null,
          note: input.note ?? null,
          email: null,
          extraProperties: '{}',
          concurrencyStamp: randomUUID(),
          creationTime: new Date(),
          creatorId: actor.id,
        },
      });
      return legacyCustomerProfile(profile);
    });
  }

  async updateCustomerUserProfileByIdentityId(
    identityUserId: string,
    input: UpdateCustomerUserProfileDto,
    actor: Principal,
  ) {
    if (actor.tenantId !== null) throw new NotFoundException('Профиль не найден.');
    return this.prisma.transaction(async (transaction) => {
      const profile = await transaction.customerProfile.findFirst({
        where: {
          identityUserId,
          user: { is: { isDeleted: false } },
        },
        select: { id: true, identityUserId: true },
      });
      if (!profile) throw new NotFoundException('Профиль не найден.');
      const now = new Date();
      const userData: Prisma.UserUpdateInput = {
        lastModificationTime: now,
        lastModifierId: actor.id,
        concurrencyStamp: randomUUID(),
        entityVersion: { increment: 1 },
      };
      const profileData: Prisma.CustomerProfileUpdateInput = {
        lastModificationTime: now,
        lastModifierId: actor.id,
        concurrencyStamp: randomUUID(),
      };
      if (input.email !== undefined) {
        Object.assign(userData, {
          email: input.email,
          normalizedEmail: input.email.toUpperCase(),
        });
        profileData.email = input.email;
      }
      if (input.firstName !== undefined) {
        userData.name = input.firstName;
        profileData.firstName = input.firstName;
      }
      if (input.lastName !== undefined) {
        userData.surname = input.lastName;
        profileData.lastName = input.lastName;
      }
      // The legacy CustomerUserProfilesAppService calls
      // IdentityUser.SetPhoneNumber(phone, confirmed: false) on every profile
      // update, even when the submitted phone equals the stored value.
      userData.phoneNumberConfirmed = false;
      if (input.phone !== undefined) userData.phoneNumber = input.phone;
      if (input.middleName !== undefined) profileData.middleName = input.middleName;
      if (input.jobPost !== undefined) profileData.jobPost = input.jobPost;
      if (input.birthday !== undefined) {
        profileData.dateOfBirthDay = input.birthday ? new Date(input.birthday) : null;
      }
      if (input.country !== undefined) profileData.country = input.country;
      if (input.city !== undefined) profileData.city = input.city;
      if (input.street !== undefined) profileData.street = input.street;
      if (input.note !== undefined) profileData.note = input.note;
      await transaction.user.update({
        where: { id: identityUserId },
        data: userData,
      });
      const updated = await transaction.customerProfile.update({
        where: { id: profile.id },
        data: profileData,
      });
      return legacyCustomerProfile(updated);
    });
  }

  async birthdays(query: BirthdayRangeQueryDto, actor: Principal) {
    if (actor.tenantId !== null) throw new ForbiddenException('Доступно сотрудникам.');
    const start = new Date(query.start);
    const end = new Date(query.end);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()))
      throw new BadRequestException('Укажите корректный период.');
    if (end < start) throw new BadRequestException('Проверьте период.');
    return this.prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT p."Id",p."IdentityUserId",p."FirstName",p."LastName",p."MiddleName",
              p."JobPost",p."Email",p."DateOfBirthDay",p."TenantId",
              t."ShortName" AS "CustomerName",t."ShortName" AS "TenantProfileDisplayName"
       FROM "CustomerUserProfiles" p
       JOIN "AbpUsers" u ON u."Id"=p."IdentityUserId"
       LEFT JOIN "TenantProfiles" t ON t."Id"=p."TenantId"
       WHERE p."DateOfBirthDay" IS NOT NULL AND NOT u."IsDeleted"
         AND make_date(extract(year FROM now())::integer,
                       extract(month FROM p."DateOfBirthDay")::integer,
                       least(extract(day FROM p."DateOfBirthDay")::integer,
                         extract(day FROM (make_date(extract(year FROM now())::integer,
                           extract(month FROM p."DateOfBirthDay")::integer,1)
                           + interval '1 month - 1 day'))::integer))
             BETWEEN $1::date AND $2::date
       ORDER BY extract(month FROM p."DateOfBirthDay"),
                extract(day FROM p."DateOfBirthDay"),p."LastName"`,
      start,
      end,
    );
  }

  private caseVariants(value: string) {
    const lower = value.toLowerCase();
    const title = lower.replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase());
    return [...new Set([value, lower, value.toUpperCase(), title])];
  }

  private fieldFilter(
    field:
      | 'firstName'
      | 'lastName'
      | 'middleName'
      | 'jobPost'
      | 'email'
      | 'userName'
      | 'tenantShortName',
    value: string,
  ): Prisma.CustomerProfileWhereInput {
    switch (field) {
      case 'firstName':
        return { firstName: { contains: value } };
      case 'lastName':
        return { lastName: { contains: value } };
      case 'middleName':
        return { middleName: { contains: value } };
      case 'jobPost':
        return { jobPost: { contains: value } };
      case 'email':
        return { email: { contains: value } };
      case 'userName':
        return { user: { is: { userName: { contains: value } } } };
      case 'tenantShortName':
        return { organization: { is: { shortName: { contains: value } } } };
    }
  }

  private containsAny(
    fields: Array<
      | 'firstName'
      | 'lastName'
      | 'middleName'
      | 'jobPost'
      | 'email'
      | 'userName'
      | 'tenantShortName'
    >,
    value: string,
  ): Prisma.CustomerProfileWhereInput {
    return {
      OR: fields.flatMap((field) =>
        this.caseVariants(value).map((variant) => this.fieldFilter(field, variant)),
      ),
    };
  }

  private splitFullName(value: string) {
    const parts = value.replaceAll('.', '. ').replace(/\s+/g, ' ').trim().split(' ');
    let firstName = '';
    let middleName = '';
    if (parts.length === 2) firstName = parts[1] ?? '';
    else if (parts.length === 3) {
      firstName = parts[1] ?? '';
      middleName = parts[2] ?? '';
    } else if (parts.length > 3) {
      firstName = parts[1] ?? '';
      middleName = parts.slice(2, -2).join('');
    }
    return { lastName: parts[0] ?? '', firstName, middleName };
  }

  async list(query: UserDirectoryQueryDto) {
    const where: Prisma.CustomerProfileWhereInput = {
      user: { is: { isDeleted: false } },
    };
    const filters: Prisma.CustomerProfileWhereInput[] = [];
    const search = query.search?.trim();
    if (search)
      filters.push(
        this.containsAny(
          [
            'firstName',
            'lastName',
            'middleName',
            'jobPost',
            'email',
            'userName',
            'tenantShortName',
          ],
          search,
        ),
      );
    const fullName = query.searchFullName?.trim();
    if (fullName) {
      const parsed = this.splitFullName(fullName);
      if (parsed.firstName)
        filters.push(this.containsAny(['firstName'], parsed.firstName));
      if (parsed.lastName) filters.push(this.containsAny(['lastName'], parsed.lastName));
      if (parsed.middleName)
        filters.push(this.containsAny(['middleName'], parsed.middleName));
    }
    const searchStr = query.searchStr?.trim();
    if (searchStr) {
      const parsed = this.splitFullName(searchStr);
      filters.push({
        OR: [
          ...this.containsAny(['lastName'], parsed.lastName).OR!,
          ...this.containsAny(['jobPost', 'tenantShortName'], searchStr).OR!,
        ],
      });
    }
    if (query.searchJobPost?.trim())
      filters.push(this.containsAny(['jobPost'], query.searchJobPost.trim()));
    if (query.searchTenantShortName?.trim())
      filters.push(
        this.containsAny(['tenantShortName'], query.searchTenantShortName.trim()),
      );
    if (query.searchResponsibleManagerId) {
      const employee = await this.prisma.employeeProfile.findFirst({
        where: { identityUserId: query.searchResponsibleManagerId },
        select: { id: true },
      });
      if (employee)
        filters.push({ organization: { is: { responsibleManagerId: employee.id } } });
    }
    if (query.searchByActive === 'block')
      filters.push({ user: { is: { isActive: false } } });
    else if (query.searchByActive === 'active')
      filters.push({
        organization: { is: { contracts: { some: { isDeleted: false } } } },
      });
    else if (query.searchByActive)
      filters.push({
        organization: { is: { contracts: { none: { isDeleted: false } } } },
      });
    if (query.searchActualizationTime) {
      const day = new Date(query.searchActualizationTime);
      const from = new Date(
        Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()),
      );
      const until = new Date(from.getTime() + 24 * 60 * 60 * 1000);
      filters.push({ lastModificationTime: { gte: from, lt: until } });
    }
    if (filters.length) where.AND = filters;
    const sortMap: Record<string, Prisma.CustomerProfileOrderByWithRelationInput> = {
      'fullName asc': { lastName: 'asc' },
      'fullName desc': { lastName: 'desc' },
      'jobPost asc': { jobPost: 'asc' },
      'jobPost desc': { jobPost: 'desc' },
      'tenantShortName asc': { organization: { shortName: 'asc' } },
      'tenantShortName desc': { organization: { shortName: 'desc' } },
      'actualizationTime asc': { lastModificationTime: 'asc' },
      'actualizationTime desc': { lastModificationTime: 'desc' },
    };
    const sorting = query.sorting?.trim();
    const orderBy =
      sorting === 'direction asc' || sorting === 'direction desc'
        ? undefined
        : sorting
          ? [
              sortMap[sorting] ??
                (() => {
                  throw new BadRequestException(
                    'Параметр sorting содержит неизвестное поле.',
                  );
                })(),
            ]
          : [{ creationTime: 'desc' as const }];
    const [totalCount, profiles] = await this.prisma.$transaction([
      this.prisma.customerProfile.count({ where }),
      this.prisma.customerProfile.findMany({
        where,
        orderBy,
        skip: query.skipCount,
        take: query.maxResultCount || 10,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          middleName: true,
          jobPost: true,
          email: true,
          tenantId: true,
          lastModificationTime: true,
          organization: { select: { shortName: true } },
          user: {
            select: { userName: true, email: true, phoneNumber: true, isActive: true },
          },
        },
      }),
    ]);
    return {
      totalCount,
      items: profiles.map((profile) => ({
        id: profile.id,
        tenantId: profile.tenantId,
        userName: profile.user.userName,
        email: profile.email ?? profile.user.email,
        firstName: profile.firstName ?? profile.user.userName,
        lastName: profile.lastName,
        middleName: profile.middleName,
        fullName: `${profile.lastName ?? ''} ${profile.middleName ?? ''} ${profile.firstName ?? ''}`,
        jobPost: profile.jobPost,
        direction: null,
        phoneNumber: profile.user.phoneNumber,
        tenantShortName: profile.organization?.shortName,
        actualizationTime:
          profile.lastModificationTime ?? new Date('0001-01-01T00:00:00.000Z'),
        isActive: profile.user.isActive,
      })),
    };
  }

  async create(input: CreateTenantUserDto, actor: Principal) {
    const targetTenantId = input.tenantId ?? null;
    if (targetTenantId) {
      const tenant = await this.prisma.organization.findFirst({
        where: { id: targetTenantId, isDeleted: false },
        select: { id: true },
      });
      if (!tenant) throw new NotFoundException('Организация не найдена.');
    }

    return this.prisma.transaction(async (transaction) => {
      const created = await this.auth.registerInTransaction(
        transaction,
        Object.assign(new RegisterDto(), {
          tenantId: targetTenantId,
          login: input.userName,
          password: input.password,
          email: input.email,
          firstName: input.firstName ?? '',
          lastName: input.lastName ?? '',
          middleName: input.middleName ?? '',
          phoneNumber: input.phoneNumber,
          jobPost: input.jobPost ?? '',
          dateOfBirthDay: input.dateOfBirth,
        }),
        actor,
        {
          assignClientRole: false,
          profileEmail: null,
          recordCreationLog: false,
          identityEmail: input.email,
          initialTenantId: actor.tenantId,
          passwordPolicyTenantId: actor.tenantId,
          lockoutEnabled: false,
          allowTenantActor: true,
        },
      );
      return { id: created.id, tenantId: targetTenantId, userName: input.userName };
    });
  }

  async get(id: string) {
    const profile = await this.prisma.customerProfile.findFirst({
      where: { id },
      select: {
        id: true,
        identityUserId: true,
        tenantId: true,
        firstName: true,
        lastName: true,
        middleName: true,
        jobPost: true,
        dateOfBirthDay: true,
        email: true,
        street: true,
        city: true,
        country: true,
        note: true,
        userAvatarFileId: true,
        creationTime: true,
        creatorId: true,
        lastModificationTime: true,
        lastModifierId: true,
        organization: { select: { shortName: true, displayName: true } },
        user: {
          select: { userName: true, email: true, phoneNumber: true, isActive: true },
        },
      },
    });
    if (!profile) return null;
    return {
      id: profile.id,
      identityUserId: profile.identityUserId,
      tenantId: profile.tenantId,
      userName: profile.user.userName,
      firstName: profile.firstName,
      lastName: profile.lastName,
      middleName: profile.middleName,
      jobPost: profile.jobPost,
      dateOfBirthDay: profile.dateOfBirthDay,
      email: profile.email,
      phoneNumber: profile.user.phoneNumber,
      street: profile.street,
      city: profile.city,
      country: profile.country,
      note: profile.note,
      userAvatarFileId: profile.userAvatarFileId,
      tenantShortName: profile.organization?.shortName,
      tenantProfileDisplayName: profile.organization?.displayName,
      inn: null,
      kpp: null,
      site: null,
      creationTime: profile.creationTime,
      creatorId: profile.creatorId,
      lastModificationTime: profile.lastModificationTime,
      lastModifierId: profile.lastModifierId,
      isActive: profile.user.isActive,
      userEmail: profile.user.email,
    };
  }

  async delete(id: string) {
    return this.prisma.transaction(async (transaction) => {
      const profile = await transaction.customerProfile.findFirst({
        where: { id },
        select: { id: true },
      });
      if (!profile) return { success: true };

      // The legacy UsersAppService deletes only the CustomerUserProfile entity.
      // Clear nullable references first; the linked Identity user is retained.
      await transaction.organization.updateMany({
        where: { contactUserProfileId: profile.id },
        data: { contactUserProfileId: null },
      });
      await transaction.tickets.updateMany({
        where: { customerUserProfileId: profile.id },
        data: { customerUserProfileId: null },
      });
      await transaction.ticketSpecialistFavorites.updateMany({
        where: { customerUserProfileId: profile.id },
        data: { customerUserProfileId: null },
      });
      await transaction.customerProfile.delete({ where: { id: profile.id } });
      return { success: true };
    });
  }
}

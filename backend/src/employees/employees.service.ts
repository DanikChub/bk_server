import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { lockResource } from '../database/transaction-locks';
import { AuthService } from '../auth/auth.service';
import { IdentitySettingsService } from '../auth/identity-settings.service';
import { hashPassword } from '../auth/password';
import { deleteObject, getObject, putObject } from '../storage/s3';
import { Principal } from '../auth/auth.types';
import {
  decryptLegacyPassword,
  encryptLegacyPassword,
} from '../users/legacy-password-encryption';
import {
  CreateEmployeeDto,
  EmployeeDirectoryQueryDto,
  UpdateEmployeeDto,
} from './employees.dto';

export interface EmployeeAvatarUpload {
  originalname: string;
  size: number;
  buffer: Buffer;
}

function parseExtraProperties(value: string | null | undefined): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
      return parsed as Record<string, unknown>;
  } catch {
    throw new BadRequestException('Дополнительные свойства сотрудника повреждены.');
  }
  throw new BadRequestException('Дополнительные свойства сотрудника повреждены.');
}

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly settings: IdentitySettingsService,
  ) {}

  private caseVariants(value: string) {
    const lower = value.toLowerCase();
    return [
      ...new Set([
        value,
        lower,
        value.toUpperCase(),
        lower.replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase()),
      ]),
    ];
  }

  private contains(
    field: 'firstName' | 'lastName' | 'middleName' | 'jobPost',
    value: string,
  ): Prisma.EmployeeProfileWhereInput {
    return {
      OR: this.caseVariants(value).map((variant) => ({ [field]: { contains: variant } })),
    };
  }

  async list(query: EmployeeDirectoryQueryDto, actor: Principal) {
    if (actor.tenantId !== null)
      throw new NotFoundException('Список сотрудников недоступен.');
    const filters: Prisma.EmployeeProfileWhereInput[] = [
      {
        user: {
          is: {
            tenantId: null,
            isDeleted: false,
            ...(query.searchByActive === 'active'
              ? { isActive: true }
              : query.searchByActive === 'inactive'
                ? { isActive: false }
                : {}),
          },
        },
      },
    ];
    if (query.search?.trim()) {
      const search = query.search.trim();
      filters.push({
        OR: [
          this.contains('firstName', search),
          this.contains('lastName', search),
          this.contains('middleName', search),
          this.contains('jobPost', search),
          { phone: { contains: search } },
          { email: { contains: search, mode: 'insensitive' } },
        ],
      });
    }
    if (query.searchFirstName?.trim())
      filters.push(this.contains('firstName', query.searchFirstName.trim()));
    if (query.searchLastName?.trim())
      filters.push(this.contains('lastName', query.searchLastName.trim()));
    if (query.searchMiddleName?.trim())
      filters.push(this.contains('middleName', query.searchMiddleName.trim()));
    if (query.searchJobPost?.trim())
      filters.push(this.contains('jobPost', query.searchJobPost.trim()));
    if (query.searchDateOfBirthDay?.trim()) {
      const date = new Date(query.searchDateOfBirthDay);
      if (!Number.isNaN(date.getTime())) filters.push({ birthday: { gte: date } });
    }
    const sorting = query.sorting?.trim();
    const sortMap: Record<string, Prisma.EmployeeProfileOrderByWithRelationInput> = {
      'jobPost asc': { jobPost: 'asc' },
      'jobPost desc': { jobPost: 'desc' },
      'lastName asc': { lastName: 'asc' },
      'lastName desc': { lastName: 'desc' },
    };
    const orderBy = sorting
      ? sortMap[sorting]
        ? [sortMap[sorting]!]
        : undefined
      : [{ creationTime: 'desc' as const }];
    const where: Prisma.EmployeeProfileWhereInput = { AND: filters };
    const take = query.maxResultCount || 10;
    const [totalCount, employees] = await this.prisma.$transaction([
      this.prisma.employeeProfile.count({ where }),
      this.prisma.employeeProfile.findMany({
        where,
        orderBy,
        skip: query.skipCount,
        take,
        select: {
          id: true,
          identityUserId: true,
          firstName: true,
          lastName: true,
          middleName: true,
          jobPost: true,
          phone: true,
          email: true,
          birthday: true,
          extraProperties: true,
          userAvatarFileId: true,
          creationTime: true,
          lastModificationTime: true,
          user: {
            select: {
              userName: true,
              isActive: true,
            },
          },
        },
      }),
    ]);
    return {
      totalCount,
      items: employees.map((employee) => ({
        id: employee.id,
        identityUserId: employee.identityUserId,
        firstName: employee.firstName,
        lastName: employee.lastName,
        middleName: employee.middleName,
        jobPost: employee.jobPost,
        login: employee.user.userName,
        email: employee.email,
        phone: employee.phone,
        birthday: employee.birthday,
        userAvatarFileId: employee.userAvatarFileId,
        creationTime: employee.creationTime,
        lastModificationTime: employee.lastModificationTime,
        isActive: employee.user.isActive,
        department: parseExtraProperties(employee.extraProperties).Department ?? '',
      })),
    };
  }

  async create(input: CreateEmployeeDto, actor: Principal) {
    if (actor.tenantId !== null) throw new ForbiddenException();
    const login = input.login.trim();
    const email = `${login}@kv.system`;
    try {
      return await this.prisma.transaction(async (transaction) => {
        await lockResource(transaction, 'identity:host');
        const duplicate = await transaction.user.findFirst({
          where: {
            tenantId: null,
            normalizedUserName: login.toUpperCase(),
            isDeleted: false,
          },
          select: { id: true },
        });
        if (duplicate) throw new ConflictException('Такой пользователь уже существует.');
        await this.settings.validatePassword(input.password, null, transaction);
        const identity = await this.auth.insertUser(transaction, {
          id: randomUUID(),
          tenantId: null,
          userName: login,
          email,
          password: input.password,
          name: input.firstName ?? '',
          surname: input.lastName ?? '',
          phone: input.personalPhone ?? input.phone ?? null,
          lockoutEnabled: (await this.settings.load(null, transaction)).lockoutNewUsers,
          creatorId: actor.id,
        });
        const encrypted = encryptLegacyPassword(input.password);
        const extra: Record<string, unknown> = {};
        if (encrypted) extra.EncryptedPassword = encrypted;
        if (input.department !== undefined) extra.Department = input.department;
        if (input.employmentStartDate !== undefined) {
          if (input.employmentStartDate)
            extra.EmploymentStartDate = input.employmentStartDate;
          else delete extra.EmploymentStartDate;
        }
        if (input.employmentEndDate !== undefined) {
          if (input.employmentEndDate) extra.EmploymentEndDate = input.employmentEndDate;
          else delete extra.EmploymentEndDate;
        }
        const extraProperties = JSON.stringify(extra);
        const profile = await transaction.employeeProfile.create({
          data: {
            id: randomUUID(),
            identityUserId: identity.id,
            firstName: input.firstName ?? '',
            lastName: input.lastName ?? '',
            middleName: input.middleName ?? '',
            jobPost: input.jobPost ?? null,
            phone: input.workPhone ?? input.phone ?? null,
            email: input.email,
            // The legacy Razor view binds Birthday as DateTime? and maps null
            // to DateTime.MinValue in CreateUpdateEmployeeProfileDto.
            birthday: input.birthday
              ? new Date(input.birthday)
              : new Date('0001-01-01T00:00:00.000Z'),
            userAvatarFileId: input.userAvatarFileId ?? null,
            extraProperties,
            concurrencyStamp: randomUUID(),
            creationTime: new Date(),
            creatorId: actor.id,
          },
        });
        // The legacy page calls Identity AddToRoleAsync for each requested
        // role but does not check the returned IdentityResult. Missing roles
        // therefore do not abort employee creation, and duplicate names are
        // effectively idempotent. Match that behavior while resolving names
        // through Identity's normalized, case-insensitive role key.
        const normalizedRoleNames = [
          ...new Set(input.roleNames.map((name) => name.toUpperCase())),
        ];
        const roles = normalizedRoleNames.length
          ? await transaction.role.findMany({
              where: { tenantId: null, normalizedName: { in: normalizedRoleNames } },
              select: { id: true, name: true },
            })
          : [];
        if (roles.length)
          await transaction.userRole.createMany({
            data: roles.map((role) => ({
              userId: identity.id,
              roleId: role.id,
              tenantId: null,
            })),
          });
        await this.auth.securityLog(transaction, 'EmployeeCreated', identity, actor, {
          targetId: identity.id,
        });
        return { id: profile.id, identityUserId: identity.id, login };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Такой пользователь уже существует.');
      }
      throw error;
    }
  }

  async get(id: string, actor: Principal, allowTenantActor = false) {
    if (actor.tenantId !== null && !allowTenantActor)
      throw new NotFoundException('Сотрудник не найден.');
    const employee = await this.prisma.employeeProfile.findFirst({
      where: {
        id,
        ...(!allowTenantActor
          ? { user: { is: { tenantId: null, isDeleted: false } } }
          : {}),
      },
      select: {
        id: true,
        identityUserId: true,
        firstName: true,
        lastName: true,
        middleName: true,
        jobPost: true,
        phone: true,
        email: true,
        birthday: true,
        extraProperties: true,
        userAvatarFileId: true,
        creationTime: true,
        lastModificationTime: true,
        user: {
          select: { userName: true, isActive: true, email: true, phoneNumber: true },
        },
      },
    });
    if (!employee) throw new NotFoundException('Сотрудник не найден.');
    const roles = await this.prisma.userRole.findMany({
      where: { userId: employee.identityUserId },
      select: { role: { select: { id: true, name: true } } },
      orderBy: { role: { name: 'asc' } },
    });
    return {
      id: employee.id,
      identityUserId: employee.identityUserId,
      firstName: employee.firstName,
      lastName: employee.lastName,
      middleName: employee.middleName,
      jobPost: employee.jobPost,
      login: employee.user.userName,
      email: employee.email,
      identityEmail: employee.user.email,
      phone: employee.phone,
      workPhone: employee.phone,
      personalPhone: employee.user.phoneNumber,
      department: parseExtraProperties(employee.extraProperties).Department ?? '',
      employmentStartDate:
        parseExtraProperties(employee.extraProperties).EmploymentStartDate ?? null,
      employmentEndDate:
        parseExtraProperties(employee.extraProperties).EmploymentEndDate ?? null,
      birthday: employee.birthday,
      userAvatarFileId: employee.userAvatarFileId,
      creationTime: employee.creationTime,
      lastModificationTime: employee.lastModificationTime,
      isActive: employee.user.isActive,
      roles: roles.map((item) => item.role),
    };
  }

  async roles(id: string, actor: Principal) {
    const employee = await this.get(id, actor);
    return employee.roles.map((role) => role.name);
  }

  async all(actor: Principal, activeOnly = false) {
    if (actor.tenantId !== null)
      throw new NotFoundException('Список сотрудников недоступен.');
    const employees = await this.prisma.employeeProfile.findMany({
      where: {
        user: {
          is: {
            tenantId: null,
            isDeleted: false,
            ...(activeOnly ? { isActive: true } : {}),
          },
        },
      },
      orderBy: { creationTime: 'desc' },
      select: {
        id: true,
        identityUserId: true,
        firstName: true,
        lastName: true,
        middleName: true,
        jobPost: true,
        phone: true,
        email: true,
        birthday: true,
        extraProperties: true,
        userAvatarFileId: true,
        creationTime: true,
        user: { select: { userName: true, isActive: true } },
      },
    });
    return employees.map((employee) => ({
      id: employee.id,
      identityUserId: employee.identityUserId,
      firstName: employee.firstName,
      lastName: employee.lastName,
      middleName: employee.middleName,
      jobPost: employee.jobPost,
      login: employee.user.userName,
      phone: employee.phone,
      department: parseExtraProperties(employee.extraProperties).Department ?? '',
      email: employee.email,
      birthday: employee.birthday,
      userAvatarFileId: employee.userAvatarFileId,
      creationTime: employee.creationTime,
      isActive: employee.user.isActive,
    }));
  }

  async byUserName(userName: string, actor: Principal) {
    if (actor.tenantId !== null) throw new NotFoundException('Сотрудник не найден.');
    const employee = await this.prisma.employeeProfile.findFirst({
      where: { user: { is: { userName, tenantId: null, isDeleted: false } } },
      select: { id: true },
    });
    if (!employee) throw new NotFoundException('Сотрудник не найден.');
    return this.get(employee.id, actor);
  }

  async byIdentityId(identityUserId: string, actor: Principal) {
    const employee = await this.prisma.employeeProfile.findFirst({
      where: { identityUserId },
      select: { id: true },
    });
    if (!employee) throw new NotFoundException('Сотрудник не найден.');
    return this.get(employee.id, actor, true);
  }

  async password(id: string, actor: Principal) {
    const employee = await this.prisma.employeeProfile.findFirst({
      where: { id, user: { is: { tenantId: null, isDeleted: false } } },
      select: { extraProperties: true },
    });
    if (!employee) throw new NotFoundException('Сотрудник не найден.');
    const encrypted = (
      JSON.parse(employee.extraProperties || '{}') as Record<string, unknown>
    ).EncryptedPassword;
    if (typeof encrypted !== 'string' || !encrypted) return 'Пароль не задан';
    try {
      return decryptLegacyPassword(encrypted);
    } catch {
      throw new BadRequestException('Расшифровка пароля сотрудника не настроена.');
    }
  }

  async avatar(id: string, actor: Principal) {
    const employee = await this.prisma.employeeProfile.findFirst({
      where: { id, user: { is: { tenantId: actor.tenantId, isDeleted: false } } },
      select: { userAvatarFileId: true },
    });
    return this.avatarForFileId(employee?.userAvatarFileId ?? null);
  }

  private async avatarForFileId(fileId: string | null) {
    if (!fileId) return null;
    const file = await this.prisma.uploadedFiles.findUnique({
      where: { id: fileId },
      select: { id: true, contentType: true },
    });
    if (!file) return null;
    let stream: Readable;
    try {
      stream = await getObject('employee-avatar', null, file.id);
    } catch {
      return null;
    }
    return {
      stream,
      contentType: file.contentType || 'image/jpeg',
    };
  }

  async legacyAvatar(employeeId?: string, identityUserId?: string) {
    let resolvedEmployeeId = employeeId;
    if (identityUserId) {
      const employee = await this.prisma.employeeProfile.findFirst({
        where: {
          identityUserId,
          user: { is: { tenantId: null, isDeleted: false } },
        },
        select: { id: true },
      });
      if (employee) resolvedEmployeeId = employee.id;
    }

    if (!resolvedEmployeeId) return null;
    const employee = await this.prisma.employeeProfile.findFirst({
      where: {
        id: resolvedEmployeeId,
        user: { is: { tenantId: null, isDeleted: false } },
      },
      select: { id: true },
    });
    return employee ? this.avatarForEmployeeId(employee.id) : null;
  }

  private async avatarForEmployeeId(id: string) {
    const employee = await this.prisma.employeeProfile.findUnique({
      where: { id },
      select: { userAvatarFileId: true },
    });
    return this.avatarForFileId(employee?.userAvatarFileId ?? null);
  }

  async uploadAvatar(id: string, file: EmployeeAvatarUpload, actor: Principal) {
    if (actor.tenantId !== null) throw new NotFoundException('Сотрудник не найден.');
    if (!file?.buffer?.length) throw new BadRequestException('Изображение отсутствует.');
    if (file.size > 5 * 1024 * 1024)
      throw new BadRequestException('Изображение больше 5 МБ.');
    if (!file.originalname || file.originalname.length > 1024)
      throw new BadRequestException('Недопустимое имя файла.');
    const contentType = file.buffer
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      ? 'image/png'
      : file.buffer[0] === 255 && file.buffer[1] === 216 && file.buffer[2] === 255
        ? 'image/jpeg'
        : file.buffer.subarray(0, 4).toString() === 'RIFF' &&
            file.buffer.subarray(8, 12).toString() === 'WEBP'
          ? 'image/webp'
          : null;
    if (!contentType) throw new BadRequestException('Поддерживаются PNG, JPEG и WebP.');

    const idFile = randomUUID();
    const uploadedAt = new Intl.DateTimeFormat('ru-RU', {
      timeZone: 'Europe/Moscow',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .format(new Date())
      .replace(',', '');
    await putObject('employee-avatar', null, idFile, file.buffer, contentType);
    try {
      await this.prisma.transaction(async (transaction) => {
        const employees = await transaction.$queryRawUnsafe<Record<string, unknown>[]>(
          `SELECT e."Id",e."UserAvatarFileId" FROM "EmployeeProfiles" e
           JOIN "AbpUsers" u ON u."Id"=e."IdentityUserId"
           WHERE e."Id"=$1 AND u."TenantId" IS NULL AND NOT u."IsDeleted"
           FOR UPDATE OF e`,
          id,
        );
        const employee = employees[0];
        if (!employee) throw new NotFoundException('Сотрудник не найден.');
        await transaction.uploadedFiles.create({
          data: {
            id: idFile,
            title: `${file.originalname} от ${uploadedAt}`,
            fileName: file.originalname,
            originalFileName: file.originalname,
            contentType,
            sizeInBytes: BigInt(file.size),
            creationTime: new Date(),
            creatorId: actor.id,
            storageProvider: 'S3',
          },
        });
        await transaction.employeeProfile.update({
          where: { id },
          data: {
            userAvatarFileId: idFile,
            lastModificationTime: new Date(),
            lastModifierId: actor.id,
            concurrencyStamp: randomUUID(),
          },
        });
        if (employee.UserAvatarFileId) {
          await transaction.$executeRawUnsafe(
            `INSERT INTO "NextJobs" ("Id","Kind","Payload","DedupeKey")
             VALUES ($1,'file.delete-if-unreferenced',$2::jsonb,$3)
             ON CONFLICT ("DedupeKey") DO NOTHING`,
            randomUUID(),
            JSON.stringify({
              id: employee.UserAvatarFileId,
              tenantId: null,
              container: 'employee-avatar',
            }),
            `employee-avatar-replaced:${employee.UserAvatarFileId}:${idFile}`,
          );
        }
      });
    } catch (error) {
      try {
        const stored = await this.prisma.uploadedFiles.findUnique({
          where: { id: idFile },
          select: { id: true },
        });
        if (!stored) await deleteObject('employee-avatar', null, idFile);
      } catch {
        try {
          await this.prisma.$executeRawUnsafe(
            `INSERT INTO "NextJobs" ("Id","Kind","Payload","DedupeKey")
             VALUES ($1,'file.delete-if-unreferenced',$2::jsonb,$3)
             ON CONFLICT ("DedupeKey") DO NOTHING`,
            randomUUID(),
            JSON.stringify({ id: idFile, tenantId: null, container: 'employee-avatar' }),
            `employee-avatar-upload-rollback:${idFile}`,
          );
        } catch {
          // Keep the original persistence error as the request failure.
        }
      }
      throw error;
    }
    return { id: idFile, url: `/api/nest/employees/${id}/avatar` };
  }

  async avatarByIdentityId(identityUserId: string, actor: Principal) {
    const employee = await this.prisma.employeeProfile.findFirst({
      where: {
        identityUserId,
        user: { is: { tenantId: actor.tenantId, isDeleted: false } },
      },
      select: { id: true },
    });
    if (!employee) return null;
    return this.avatar(employee.id, actor);
  }

  async uploadAvatarByIdentityId(
    identityUserId: string,
    file: EmployeeAvatarUpload,
    actor: Principal,
  ) {
    if (actor.tenantId !== null) throw new NotFoundException('Сотрудник не найден.');
    const employee = await this.prisma.employeeProfile.findFirst({
      where: { identityUserId, user: { is: { tenantId: null, isDeleted: false } } },
      select: { id: true },
    });
    if (!employee) throw new NotFoundException('Сотрудник не найден.');
    return this.uploadAvatar(employee.id, file, actor);
  }

  async update(id: string, input: UpdateEmployeeDto, actor: Principal) {
    if (actor.tenantId !== null) throw new NotFoundException('Сотрудник не найден.');
    await this.prisma.transaction(async (transaction) => {
      const employee = await transaction.employeeProfile.findFirst({
        where: { id, user: { is: { tenantId: null, isDeleted: false } } },
        include: { user: true },
      });
      if (!employee) throw new NotFoundException('Сотрудник не найден.');
      const now = new Date();
      const profileData: Prisma.EmployeeProfileUpdateInput = {
        firstName: input.firstName ?? null,
        lastName: input.lastName ?? null,
        middleName: input.middleName ?? null,
        jobPost: input.jobPost ?? null,
        birthday: input.birthday
          ? new Date(input.birthday)
          : new Date('0001-01-01T00:00:00.000Z'),
        ...((input.workPhone ?? input.phone)
          ? { phone: input.workPhone ?? input.phone }
          : {}),
        ...(input.email ? { email: input.email } : {}),
        lastModificationTime: now,
        lastModifierId: actor.id,
        concurrencyStamp: randomUUID(),
      };
      const extra = parseExtraProperties(employee.extraProperties);
      if (input.department !== undefined) extra.Department = input.department;
      if (input.employmentStartDate !== undefined) {
        if (input.employmentStartDate)
          extra.EmploymentStartDate = input.employmentStartDate;
        else delete extra.EmploymentStartDate;
      }
      if (input.employmentEndDate !== undefined) {
        if (input.employmentEndDate) extra.EmploymentEndDate = input.employmentEndDate;
        else delete extra.EmploymentEndDate;
      }
      if (
        input.department !== undefined ||
        input.employmentStartDate !== undefined ||
        input.employmentEndDate !== undefined
      )
        profileData.extraProperties = JSON.stringify(extra);

      if (input.password !== undefined) {
        await this.settings.validatePassword(input.password, null, transaction);
        const encrypted = encryptLegacyPassword(input.password);
        if (encrypted) extra.EncryptedPassword = encrypted;
        else delete extra.EncryptedPassword;
        profileData.extraProperties = JSON.stringify(extra);
        await transaction.user.update({
          where: { id: employee.identityUserId },
          data: {
            passwordHash: await hashPassword(input.password),
            securityStamp: randomUUID(),
            concurrencyStamp: randomUUID(),
            lastPasswordChangeTime: now,
            accessFailedCount: 0,
            lockoutEnd: null,
            lastModificationTime: now,
            lastModifierId: actor.id,
            entityVersion: { increment: 1 },
          },
        });
        await transaction.authSession.updateMany({
          where: { userId: employee.identityUserId, revokedAt: null },
          data: { revokedAt: now },
        });
        await this.auth.securityLog(transaction, 'ResetPassword', undefined, actor, {
          targetId: employee.identityUserId,
        });
      }
      if (input.roleNames?.length) {
        const roles = await transaction.role.findMany({
          where: { tenantId: null, name: { in: input.roleNames } },
          select: { id: true, name: true },
        });
        if (roles.length !== input.roleNames.length)
          throw new BadRequestException('Одна из выбранных ролей не найдена.');
        await transaction.userRole.deleteMany({
          where: { userId: employee.identityUserId },
        });
        await transaction.userRole.createMany({
          data: roles.map((role) => ({
            userId: employee.identityUserId,
            roleId: role.id,
            tenantId: null,
          })),
        });
      }
      const identityName: Prisma.UserUpdateInput = {};
      if (input.personalPhone !== undefined)
        identityName.phoneNumber = input.personalPhone || null;
      const nextName = input.firstName ?? null;
      const nextSurname = input.lastName ?? null;
      if (employee.user.name !== nextName) identityName.name = nextName;
      if (employee.user.surname !== nextSurname) identityName.surname = nextSurname;
      if (Object.keys(identityName).length > 0) {
        await transaction.user.update({
          where: { id: employee.identityUserId },
          data: {
            ...identityName,
            lastModificationTime: now,
            lastModifierId: actor.id,
            concurrencyStamp: randomUUID(),
            entityVersion: { increment: 1 },
          },
        });
      }
      await transaction.employeeProfile.update({ where: { id }, data: profileData });
      await this.auth.securityLog(transaction, 'EmployeeUpdated', undefined, actor, {
        targetId: employee.identityUserId,
      });
    });
    return this.get(id, actor);
  }
}

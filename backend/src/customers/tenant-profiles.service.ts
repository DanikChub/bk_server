import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuthService } from '../auth/auth.service';
import { RegisterDto } from '../auth/auth.dto';
import { PrismaService } from '../database/prisma.service';
import { Principal } from '../auth/auth.types';
import { lockResource } from '../database/transaction-locks';
import { allowedOnSide, permissionDefinitions } from '../access/permissions';
import { TenantProfileProvisionDto } from './tenant-profiles.dto';
import {
  TenantProfileCreateUpdateDto,
  TenantProfileListQueryDto,
} from './tenant-profiles.dto';

const tenantProfileSelect = {
  id: true,
  shortName: true,
  longName: true,
  address: true,
} as const;

@Injectable()
export class TenantProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  async provision(input: TenantProfileProvisionDto, actor: Principal) {
    const requiredPermissions = [
      'AbpTenantManagement.Tenants.Create',
      'TenantProfileManagement',
      'TenantProfileManagement.Create',
    ];
    if (
      !requiredPermissions.every((permission) => actor.permissions.includes(permission))
    ) {
      // The Razor handler catches service authorization failures and returns BadRequest.
      throw new BadRequestException();
    }

    const id = randomUUID();
    const now = new Date();
    const login = input.adminEmailAddress.trim();
    if (login.length > 246) {
      throw new BadRequestException('Email администратора слишком длинный для логина.');
    }
    if (login.toLowerCase() === input.adminPassword.toLowerCase()) {
      throw new BadRequestException('Email и пароль не должны совпадать.');
    }

    try {
      return await this.prisma.transaction(async (transaction) => {
        await lockResource(transaction, `tenant-name:${input.shortName.toUpperCase()}`);
        await transaction.tenant.create({
          data: {
            id,
            name: input.shortName,
            creationTime: now,
            creatorId: actor.id,
            extraProperties: '{}',
            concurrencyStamp: randomUUID(),
            isDeleted: false,
          },
        });
        await transaction.organization.create({
          data: {
            id,
            shortName: input.shortName,
            longName: input.longName,
            address: input.address,
            displayName: input.longName,
            isActive: true,
            creationTime: now,
            creatorId: actor.id,
            extraProperties: '{}',
            concurrencyStamp: randomUUID(),
            isDeleted: false,
          },
        });

        const account = Object.assign(new RegisterDto(), {
          tenantId: id,
          login,
          email: login,
          password: input.adminPassword,
          firstName: 'Администратор',
          lastName: '',
          middleName: '',
          jobPost: 'Администратор организации',
        });
        const admin = await this.auth.registerInTransaction(transaction, account, actor, {
          assignClientRole: false,
          recordCreationLog: false,
          identityEmail: login,
          profileEmail: login,
        });
        await transaction.organization.update({
          where: { id },
          data: {
            contactUserProfileId: admin.id,
            lastModificationTime: new Date(),
            lastModifierId: actor.id,
          },
        });

        const role = await transaction.role.create({
          data: {
            id: randomUUID(),
            tenantId: id,
            name: 'admin',
            normalizedName: 'ADMIN',
            isDefault: false,
            isStatic: true,
            isPublic: false,
            extraProperties: '{}',
            concurrencyStamp: randomUUID(),
          },
        });
        const hostAdminGrants = await transaction.permissionGrant.findMany({
          where: { tenantId: null, providerName: 'R', providerKey: 'admin' },
          select: { name: true },
        });
        const tenantPermissionNames = new Set(
          permissionDefinitions
            .filter((permission) => allowedOnSide(permission.name, id))
            .map((permission) => permission.name),
        );
        const grants = hostAdminGrants.filter(({ name }) =>
          tenantPermissionNames.has(name),
        );
        if (grants.length) {
          await transaction.permissionGrant.createMany({
            data: grants.map(({ name }) => ({
              id: randomUUID(),
              tenantId: id,
              name,
              providerName: 'R',
              providerKey: role.name,
            })),
          });
        }
        await transaction.userRole.create({
          data: { userId: admin.id, roleId: role.id, tenantId: id },
        });
        await this.auth.securityLog(transaction, 'TenantCreated', undefined, actor, {
          targetId: id,
        });
        await transaction.$executeRaw`
          INSERT INTO public."NextJobs" ("Id", "Kind", "Payload", "DedupeKey")
          VALUES (${randomUUID()}::uuid, 'tenant.created', ${JSON.stringify({ id, name: input.shortName })}::jsonb, ${`tenant.created:${id}`})
          ON CONFLICT ("DedupeKey") DO NOTHING
        `;
        return {
          id,
          shortName: input.shortName,
          longName: input.longName,
          address: input.address,
        };
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new BadRequestException(
          'Тенант или учетная запись с такими данными уже существует.',
        );
      }
      // CreateModalModel.OnPostAsync catches any TenantAppService/profile failure
      // and responds with BadRequest instead of propagating the original status.
      throw new BadRequestException();
    }
  }

  async list(query: TenantProfileListQueryDto) {
    const orderBy = this.sorting(query.sorting);
    const where = { isDeleted: false };
    const [items, totalCount] = await Promise.all([
      this.prisma.organization.findMany({
        where,
        select: tenantProfileSelect,
        skip: query.skipCount,
        take: query.maxResultCount || 10,
        ...(orderBy ? { orderBy } : {}),
      }),
      this.prisma.organization.count({ where }),
    ]);
    return { items, totalCount };
  }

  async getTenantProfileList() {
    return this.prisma.organization.findMany({
      where: { isDeleted: false },
      select: tenantProfileSelect,
    });
  }

  async get(id: string) {
    const profile = await this.prisma.organization.findFirst({
      where: { id, isDeleted: false },
      select: tenantProfileSelect,
    });
    if (!profile) throw new NotFoundException('Профиль тенанта не найден.');
    return profile;
  }

  async create(input: TenantProfileCreateUpdateDto, actor: Principal) {
    return this.prisma.organization.create({
      data: {
        id: input.id,
        shortName: input.shortName,
        longName: input.longName,
        address: input.address,
        creationTime: new Date(),
        creatorId: actor.id,
      },
      select: tenantProfileSelect,
    });
  }

  async update(id: string, input: TenantProfileCreateUpdateDto, actor: Principal) {
    const existing = await this.prisma.organization.findFirst({
      where: { id, isDeleted: false },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Профиль тенанта не найден.');
    return this.prisma.organization.update({
      where: { id },
      data: {
        shortName: input.shortName,
        longName: input.longName,
        address: input.address,
        lastModificationTime: new Date(),
        lastModifierId: actor.id,
      },
      select: tenantProfileSelect,
    });
  }

  async delete(id: string, actor: Principal) {
    const existing = await this.prisma.organization.findFirst({
      where: { id, isDeleted: false },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Профиль тенанта не найден.');
    await this.prisma.organization.update({
      where: { id },
      data: {
        isDeleted: true,
        deletionTime: new Date(),
        deleterId: actor.id,
      },
    });
  }

  private sorting(value?: string) {
    if (!value?.trim()) return undefined;
    const match = /^(ShortName|LongName|Address)\s+(asc|desc)$/i.exec(value.trim());
    if (!match)
      throw new BadRequestException('Некорректная сортировка профилей тенантов.');
    const field =
      match[1]!.toLowerCase() === 'shortname'
        ? 'shortName'
        : match[1]!.toLowerCase() === 'longname'
          ? 'longName'
          : 'address';
    return { [field]: match[2]!.toLowerCase() as 'asc' | 'desc' };
  }
}

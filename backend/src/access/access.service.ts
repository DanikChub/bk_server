import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '../generated/prisma/client';
import { DataClient, PrismaService } from '../database/prisma.service';
import { lockResource, lockUser } from '../database/transaction-locks';
import { AuthService } from '../auth/auth.service';
import { Principal } from '../auth/auth.types';
import {
  AssignRolesDto,
  CreateRoleDto,
  GrantDto,
  ReplaceRolePermissionsDto,
  UpdateRoleDto,
} from '../auth/auth.dto';
import { allowedOnSide, permissionDefinitions, permissionMap } from './permissions';

type GrantTarget = 'role' | 'user';

interface PermissionOwner {
  id: string;
  tenantId: string | null;
  name: string;
}

@Injectable()
export class AccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  catalog(actor: Principal) {
    return permissionDefinitions.filter((permission) =>
      allowedOnSide(permission.name, actor.tenantId),
    );
  }

  private assertScope(actor: Principal, tenantId: string | null) {
    if (actor.tenantId !== null && actor.tenantId !== tenantId) {
      throw new ForbiddenException();
    }
  }

  private async target(
    kind: GrantTarget,
    id: string,
    actor: Principal,
    client: DataClient = this.prisma,
  ): Promise<PermissionOwner> {
    let target: PermissionOwner | null;

    if (kind === 'role') {
      target = await client.role.findUnique({
        where: { id },
        select: { id: true, tenantId: true, name: true },
      });
    } else {
      const user = await client.user.findFirst({
        where: { id, isDeleted: false },
        select: { id: true, tenantId: true, userName: true },
      });
      target = user
        ? { id: user.id, tenantId: user.tenantId, name: user.userName }
        : null;
    }

    if (!target) {
      throw new NotFoundException();
    }

    this.assertScope(actor, target.tenantId);
    return target;
  }

  async roles(actor: Principal, tenantId?: string) {
    const scope = tenantId ?? actor.tenantId;
    this.assertScope(actor, scope);

    return this.prisma.role.findMany({
      where: { tenantId: scope },
      select: { id: true, name: true, tenantId: true, isDefault: true, isStatic: true },
      orderBy: { name: 'asc' },
    });
  }

  async role(id: string, actor: Principal) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        tenantId: true,
        isDefault: true,
        isStatic: true,
        isPublic: true,
      },
    });
    if (!role) throw new NotFoundException();
    this.assertScope(actor, role.tenantId);
    return { ...role, permissions: await this.grants('role', id, actor) };
  }

  async createRole(input: CreateRoleDto, actor: Principal) {
    const name = input.name.trim();
    const tenantId = input.tenantId ?? actor.tenantId;
    this.assertScope(actor, tenantId);

    try {
      return await this.prisma.transaction(async (transaction) => {
        await lockResource(transaction, `identity:${tenantId ?? 'host'}`);

        if (tenantId) {
          const tenant = await transaction.tenant.findFirst({
            where: { id: tenantId, isDeleted: false },
            select: { id: true },
          });
          if (!tenant) {
            throw new BadRequestException('Организация не найдена.');
          }
        }

        const existingRole = await transaction.role.findFirst({
          where: { tenantId, normalizedName: name.toUpperCase() },
          select: { id: true },
        });
        if (existingRole) {
          throw new ConflictException('Роль уже существует.');
        }

        const role = await transaction.role.create({
          data: {
            id: randomUUID(),
            tenantId,
            name,
            normalizedName: name.toUpperCase(),
            isDefault: false,
            isStatic: false,
            isPublic: true,
            extraProperties: '{}',
            concurrencyStamp: randomUUID(),
          },
          select: { id: true, name: true, tenantId: true },
        });

        await this.auth.securityLog(transaction, 'RoleCreated', undefined, actor, {
          targetId: role.id,
        });
        return role;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Роль уже существует.');
      }
      throw error;
    }
  }

  async updateRole(id: string, input: UpdateRoleDto, actor: Principal) {
    const name = input.name.trim();
    try {
      return await this.prisma.transaction(async (transaction) => {
        const role = await this.target('role', id, actor, transaction);
        await lockResource(transaction, `identity:${role.tenantId ?? 'host'}`);

        const currentRole = await transaction.role.findUnique({
          where: { id },
          select: { id: true, tenantId: true, name: true, isStatic: true },
        });
        if (!currentRole) throw new NotFoundException();
        if (currentRole.isStatic) {
          throw new ConflictException('Статическую роль нельзя изменить.');
        }

        const normalizedName = name.toUpperCase();
        const duplicate = await transaction.role.findFirst({
          where: {
            tenantId: currentRole.tenantId,
            normalizedName,
            id: { not: id },
          },
          select: { id: true },
        });
        if (duplicate) throw new ConflictException('Роль уже существует.');

        const updatedRole = await transaction.role.update({
          where: { id },
          data: {
            name,
            normalizedName,
            concurrencyStamp: randomUUID(),
            entityVersion: { increment: 1 },
          },
          select: { id: true, name: true, tenantId: true },
        });

        if (currentRole.name !== name) {
          await transaction.permissionGrant.updateMany({
            where: {
              tenantId: currentRole.tenantId,
              providerName: 'R',
              providerKey: currentRole.name,
            },
            data: { providerKey: name },
          });
        }

        await this.auth.securityLog(transaction, 'RoleUpdated', undefined, actor, {
          targetId: id,
          previousName: currentRole.name,
          name,
        });
        return updatedRole;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Роль уже существует.');
      }
      throw error;
    }
  }

  async deleteRole(id: string, actor: Principal) {
    await this.prisma.transaction(async (transaction) => {
      const role = await this.target('role', id, actor, transaction);
      await lockResource(transaction, `identity:${role.tenantId ?? 'host'}`);

      const currentRole = await transaction.role.findUnique({
        where: { id },
        select: { id: true, tenantId: true, name: true, isStatic: true },
      });
      if (!currentRole) throw new NotFoundException();
      if (currentRole.isStatic) {
        throw new ConflictException('Статическую роль нельзя удалить.');
      }

      await transaction.permissionGrant.deleteMany({
        where: {
          tenantId: currentRole.tenantId,
          providerName: 'R',
          providerKey: currentRole.name,
        },
      });
      await transaction.role.delete({ where: { id } });
      await this.auth.securityLog(transaction, 'RoleDeleted', undefined, actor, {
        targetId: id,
        name: currentRole.name,
      });
    });
    return { success: true };
  }

  async grants(kind: GrantTarget, id: string, actor: Principal) {
    const target = await this.target(kind, id, actor);
    const grants = await this.prisma.permissionGrant.findMany({
      where: {
        tenantId: target.tenantId,
        providerName: kind === 'role' ? 'R' : 'U',
        providerKey: kind === 'role' ? target.name : target.id,
      },
      select: { name: true },
      orderBy: { name: 'asc' },
    });

    return grants.map((grant) => grant.name);
  }

  async grant(kind: GrantTarget, id: string, input: GrantDto, actor: Principal) {
    await this.prisma.transaction(async (transaction) => {
      const target = await this.target(kind, id, actor, transaction);
      if (kind === 'role') {
        const role = await transaction.role.findUnique({
          where: { id },
          select: { name: true, isStatic: true },
        });
        if (role?.isStatic || role?.name === 'admin') {
          throw new ConflictException('Права статической роли нельзя изменить.');
        }
      }
      const validPermission =
        permissionMap.has(input.name) && allowedOnSide(input.name, target.tenantId);

      if (!validPermission) {
        throw new BadRequestException(
          'Неизвестное или недоступное для этой организации разрешение.',
        );
      }

      const providerName = kind === 'role' ? 'R' : 'U';
      const providerKey = kind === 'role' ? target.name : target.id;
      const grant = {
        tenantId: target.tenantId,
        name: input.name,
        providerName,
        providerKey,
      };

      await lockResource(
        transaction,
        `grant:${target.tenantId}:${providerName}:${providerKey}:${input.name}`,
      );

      // Presence means granted in ABP. Removing U does not veto a grant through R.
      await transaction.permissionGrant.deleteMany({ where: grant });
      if (input.granted) {
        await transaction.permissionGrant.create({
          data: { id: randomUUID(), ...grant },
        });
      }

      await this.auth.securityLog(transaction, 'PermissionChanged', undefined, actor, {
        targetId: id,
        permission: input.name,
      });
    });
    return { success: true };
  }

  async replaceRolePermissions(
    id: string,
    input: ReplaceRolePermissionsDto,
    actor: Principal,
  ) {
    await this.prisma.transaction(async (transaction) => {
      const target = await this.target('role', id, actor, transaction);
      await lockResource(transaction, `identity:${target.tenantId ?? 'host'}`);

      const role = await transaction.role.findUnique({
        where: { id },
        select: { name: true, isStatic: true },
      });
      if (!role) throw new NotFoundException();
      if (role.isStatic || role.name === 'admin') {
        throw new ConflictException('Права статической роли нельзя изменить.');
      }

      if (
        input.permissions.some(
          (name) => !permissionMap.has(name) || !allowedOnSide(name, target.tenantId),
        )
      ) {
        throw new BadRequestException(
          'Неизвестное или недоступное для этой организации разрешение.',
        );
      }

      const providerKey = target.name;
      await transaction.permissionGrant.deleteMany({
        where: {
          tenantId: target.tenantId,
          providerName: 'R',
          providerKey,
        },
      });
      if (input.permissions.length) {
        await transaction.permissionGrant.createMany({
          data: input.permissions.map((name) => ({
            id: randomUUID(),
            tenantId: target.tenantId,
            name,
            providerName: 'R',
            providerKey,
          })),
        });
      }
      await this.auth.securityLog(
        transaction,
        'PermissionSetReplaced',
        undefined,
        actor,
        {
          targetId: id,
          permissionCount: input.permissions.length,
        },
      );
    });
    return { success: true };
  }

  async replaceUserPermissions(
    id: string,
    input: ReplaceRolePermissionsDto,
    actor: Principal,
  ) {
    await this.prisma.transaction(async (transaction) => {
      await lockUser(transaction, id);
      const target = await this.target('user', id, actor, transaction);
      if (
        input.permissions.some(
          (name) => !permissionMap.has(name) || !allowedOnSide(name, target.tenantId),
        )
      ) {
        throw new BadRequestException(
          'Неизвестное или недоступное для этой организации разрешение.',
        );
      }

      await transaction.permissionGrant.deleteMany({
        where: {
          tenantId: target.tenantId,
          providerName: 'U',
          providerKey: id,
        },
      });
      if (input.permissions.length) {
        await transaction.permissionGrant.createMany({
          data: input.permissions.map((name) => ({
            id: randomUUID(),
            tenantId: target.tenantId,
            name,
            providerName: 'U',
            providerKey: id,
          })),
        });
      }
      await transaction.user.update({
        where: { id },
        data: { concurrencyStamp: randomUUID(), entityVersion: { increment: 1 } },
      });
      await this.auth.securityLog(
        transaction,
        'PermissionSetReplaced',
        undefined,
        actor,
        {
          targetId: id,
          permissionCount: input.permissions.length,
        },
      );
    });
    return { success: true };
  }

  async assignRoles(userId: string, input: AssignRolesDto, actor: Principal) {
    await this.prisma.transaction(async (transaction) => {
      await lockUser(transaction, userId);
      const user = await this.target('user', userId, actor, transaction);
      const roleCount = await transaction.role.count({
        where: { id: { in: input.roleIds }, tenantId: user.tenantId },
      });

      if (roleCount !== input.roleIds.length) {
        throw new BadRequestException(
          'Роль принадлежит другой организации или отсутствует.',
        );
      }

      await transaction.userRole.deleteMany({ where: { userId } });
      await transaction.userRole.createMany({
        data: input.roleIds.map((roleId) => ({
          userId,
          roleId,
          tenantId: user.tenantId,
        })),
      });
      await transaction.user.update({
        where: { id: userId },
        data: { concurrencyStamp: randomUUID(), entityVersion: { increment: 1 } },
      });
      await this.auth.securityLog(transaction, 'RolesChanged', undefined, actor, {
        targetId: userId,
      });
    });
    return { success: true };
  }
}

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '../generated/prisma/client';
import { Principal } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';
import {
  ContractListQueryDto,
  ContractCatalogListQueryDto,
  ContractStatusDto,
  ContractTagDto,
  CreateContractServicePackageDto,
  ContractWithDetailsDto,
  ServicePackageDto,
  SetContractPackageDto,
  UpdateContractDto,
  UpdateContractLimitDto,
} from './contracts.dto';
import {
  ContractDetailsResponse,
  ContractListItem,
  ContractListResponse,
} from './contracts.responses';

const contractInclude = {
  contractStatuses: { select: { id: true, title: true, code: true } },
  tenantProfiles: {
    select: { id: true, shortName: true, displayName: true, isDeleted: true },
  },
  payerOrganization: { select: { isDeleted: true } },
  contractServicePackages: {
    include: { servicePackages: { select: { id: true, name: true, style: true } } },
  },
} satisfies Prisma.ContractsInclude;

type ContractRow = Prisma.ContractsGetPayload<{ include: typeof contractInclude }>;

function contractDto(row: ContractRow): ContractListItem {
  return {
    id: row.id,
    name: row.name,
    contractStartDate: row.contractStartDate,
    contractFinishDate: row.contractFinishDate,
    contractPayer: row.contractPayer,
    payerOrganizationId:
      row.payerOrganization?.isDeleted === false ? row.payerOrganizationId : null,
    statusId: row.statusId,
    statusTitle: row.contractStatuses.title,
    statusCode: row.contractStatuses.code,
    tenantId: row.tenantId,
    tenantProfileShortName: row.tenantProfiles?.shortName ?? null,
    tenantProfileDisplayName: row.tenantProfiles?.displayName ?? null,
    isDraft: row.isDraft,
    isArchive: row.isArchive,
    servicePackages: row.contractServicePackages.map(
      ({ servicePackages, contractStartDate, contractFinishDate }) => ({
        id: servicePackages.id,
        name: servicePackages.name,
        style: servicePackages.style,
        contractStartDate,
        contractFinishDate,
      }),
    ),
    creationTime: row.creationTime,
    creatorId: row.creatorId,
    lastModificationTime: row.lastModificationTime,
    lastModifierId: row.lastModifierId,
  };
}

@Injectable()
export class ContractsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    query: ContractListQueryDto,
    principal: Principal,
  ): Promise<ContractListResponse> {
    const tenantId = this.scopeTenant(query.tenantId, principal);
    const where: Prisma.ContractsWhereInput = {
      isDeleted: false,
      ...(tenantId ? { tenantId } : {}),
      tenantProfiles: { is: { isDeleted: false } },
    };

    if (query.managerId) {
      if (principal.tenantId) throw new ForbiddenException();
      where.OR = [
        { tenantProfiles: { is: { responsibleManagerId: query.managerId } } },
        {
          tenantProfiles: {
            is: { tenantProfileManagers: { some: { managerId: query.managerId } } },
          },
        },
      ];
    }
    if (query.searchName?.trim())
      where.name = { contains: query.searchName.trim(), mode: 'insensitive' };
    if (query.searchContractStartDate)
      where.contractStartDate = { gte: new Date(query.searchContractStartDate) };
    if (query.searchContractFinishDate)
      where.contractFinishDate = { lte: new Date(query.searchContractFinishDate) };
    // CrudContractService applies SearchByActive before SearchStatusId, so an
    // explicit status filter wins when both legacy filters are supplied.
    if (query.searchStatusId) where.statusId = query.searchStatusId;
    if (query.searchServicePackageId) {
      where.contractServicePackages = {
        some: { servicePackageId: query.searchServicePackageId },
      };
    }
    if (query.searchTenantProfileShortName?.trim()) {
      const term = query.searchTenantProfileShortName.trim();
      where.tenantProfiles = {
        is: {
          isDeleted: false,
          OR: [
            { shortName: { contains: term, mode: 'insensitive' } },
            { displayName: { contains: term, mode: 'insensitive' } },
          ],
        },
      };
    }
    if (query.searchByActive?.trim()) {
      const complete = await this.prisma.contractStatuses.findFirst({
        where: { code: { equals: 'complete', mode: 'insensitive' } },
        select: { id: true },
      });
      if (complete && !query.searchStatusId)
        where.statusId =
          query.searchByActive.toLowerCase() === 'active'
            ? complete.id
            : { not: complete.id };
    }

    const packageNameSort =
      query.sorting === 'servicePackageName asc' ||
      query.sorting === 'servicePackageName desc';
    if (packageNameSort) {
      const direction =
        query.sorting === 'servicePackageName desc'
          ? Prisma.sql`DESC NULLS LAST`
          : Prisma.sql`ASC NULLS FIRST`;
      const [totalCount, matchedContracts] = await this.prisma.$transaction([
        this.prisma.contracts.count({ where }),
        this.prisma.contracts.findMany({ where, select: { id: true } }),
      ]);
      if (matchedContracts.length === 0) return { totalCount, items: [] };

      // EF loads the one-to-many navigation using its composite key order;
      // FirstOrDefault() therefore selects the first linked package by ID.
      const page = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT selected."Id" AS id
        FROM unnest(${matchedContracts.map(({ id }) => id)}::uuid[]) AS selected("Id")
        LEFT JOIN LATERAL (
          SELECT service_package."Name"
          FROM public."ContractServicePackages" link
          JOIN public."ServicePackages" service_package
            ON service_package."Id" = link."ServicePackageId"
          WHERE link."ContractId" = selected."Id"
          ORDER BY link."ServicePackageId" ASC
          LIMIT 1
        ) first_package ON TRUE
        ORDER BY first_package."Name" ${direction}, selected."Id" ASC
        LIMIT ${query.maxResultCount || 10} OFFSET ${query.skipCount}
      `);
      if (page.length === 0) return { totalCount, items: [] };
      const rows = await this.prisma.contracts.findMany({
        where: { id: { in: page.map(({ id }) => id) } },
        include: contractInclude,
      });
      const rowsById = new Map(rows.map((row) => [row.id, row]));
      return {
        totalCount,
        items: page.flatMap(({ id }) => {
          const row = rowsById.get(id);
          return row ? [contractDto(row)] : [];
        }),
      };
    }

    const orderBy = this.orderBy(query.sorting);
    const [totalCount, rows] = await this.prisma.$transaction([
      this.prisma.contracts.count({ where }),
      this.prisma.contracts.findMany({
        where,
        include: contractInclude,
        orderBy,
        skip: query.skipCount,
        take: query.maxResultCount || 10,
      }),
    ]);
    return { totalCount, items: rows.map(contractDto) };
  }

  async get(id: string, principal: Principal): Promise<ContractDetailsResponse> {
    const row = await this.findContract(id, principal);
    const [settings, tags] = await Promise.all([
      this.prisma.contractSettings.findMany({
        where: { contractId: id },
        include: { constraintTypes: { select: { name: true } } },
        orderBy: { constraintTypeId: 'asc' },
      }),
      this.prisma.contractTags.findMany({
        where: { contractId: id },
        include: { tags: { select: { id: true, name: true } } },
      }),
    ]);
    return {
      ...contractDto(row),
      settings: settings.map((setting) => ({
        id: setting.id,
        max: setting.max,
        constraintTypeId: setting.constraintTypeId,
        constraintTypeName: setting.constraintTypes.name,
      })),
      tags: tags.map(({ tags: tag }) => ({ id: tag.id, name: tag.name })),
    };
  }

  async active(tenantId: string | undefined, principal: Principal) {
    const scopedTenant = this.scopeTenant(tenantId, principal);
    const now = new Date();
    const rows = await this.prisma.contracts.findMany({
      where: {
        isDeleted: false,
        ...(scopedTenant ? { tenantId: scopedTenant } : {}),
        contractStartDate: { lte: now },
        contractFinishDate: { gte: now },
        contractStatuses: { is: { code: 'in progress' } },
      },
      include: contractInclude,
      orderBy: { contractStartDate: 'desc' },
    });
    return rows.map(contractDto);
  }

  async firstActive(tenantId: string | undefined, principal: Principal) {
    const rows = await this.active(tenantId, principal);
    return rows[0] ?? null;
  }

  async tenantServicePackages(tenantId: string, principal: Principal) {
    this.assertTenant(tenantId, principal);
    const links = await this.prisma.contractServicePackages.findMany({
      where: {
        // The legacy method disables only IMultiTenant; ABP's default
        // ISoftDelete filter still excludes packages on deleted contracts.
        contracts: { is: { tenantId, isDeleted: false } },
      },
      include: { servicePackages: { select: { id: true, name: true, style: true } } },
      // The legacy query has no ordering before LINQ GroupBy(...).First().
    });
    const seen = new Set<string | null>();
    return links.flatMap(({ servicePackages: pack }) => {
      const key = pack.name;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ id: pack.id, name: pack.name, style: pack.style }];
    });
  }

  async tenantInactiveServicePackages(tenantId: string, principal: Principal) {
    this.assertTenant(tenantId, principal);
    // The old method subtracts IDs from the name-deduplicated active list, not
    // every linked ID. With duplicate names, an additional linked package can
    // therefore remain in the inactive catalog.
    const activePackages = await this.tenantServicePackages(tenantId, principal);
    const items = await this.prisma.servicePackages.findMany({
      where: { id: { notIn: activePackages.map(({ id }) => id) } },
    });
    return items.map(({ id, name, style }) => ({ id, name, style }));
  }

  async allByTenant(tenantId: string, principal: Principal) {
    this.assertTenant(tenantId, principal);
    const rows = await this.prisma.contracts.findMany({
      where: { tenantId, isDeleted: false },
      include: contractInclude,
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      tenantProfileShortName: null,
      contractStartDate: row.contractStartDate,
      contractFinishDate: row.contractFinishDate,
      statusId: row.statusId,
      statusTitle: null,
      statusCode: null,
      servicePackageName: '',
      servicePackages: row.contractServicePackages.map(({ servicePackages }) => ({
        id: servicePackages.id,
        name: servicePackages.name,
        style: servicePackages.style,
      })),
      servicePackagesData: row.servicePackagesData,
      contractPayer: row.contractPayer,
      constraintTypeContracts: null,
      tenantId: row.tenantId,
      contractStatistics: null,
      creationTime: row.creationTime,
      creatorId: row.creatorId,
      lastModificationTime: row.lastModificationTime,
      lastModifierId: row.lastModifierId,
      deletionTime: row.deletionTime,
      deleterId: row.deleterId,
      isDeleted: row.isDeleted,
    }));
  }

  async constraintSettings(id: string, principal: Principal) {
    await this.findContract(id, principal);
    const [types, settings] = await Promise.all([
      this.prisma.constraintTypes.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.contractSettings.findMany({ where: { contractId: id } }),
    ]);
    const settingByType = new Map(
      settings.map((setting) => [setting.constraintTypeId, setting]),
    );
    return types.map((type) => {
      const setting = settingByType.get(type.id);
      return {
        id: setting?.id ?? null,
        max: setting?.max ?? 0,
        constraintTypeId: type.id,
        constraintTypeName: type.name,
        contractId: id,
      };
    });
  }

  async byTicket(ticketId: string, principal: Principal) {
    if (!/^\d+$/.test(ticketId)) throw new BadRequestException('Invalid ticket ID');
    const ticket = await this.prisma.tickets.findFirst({
      where: {
        id: BigInt(ticketId),
        isDeleted: false,
        ...(principal.tenantId ? { tenantId: principal.tenantId } : {}),
      },
      select: { id: true, contractId: true, tenantId: true },
    });
    if (!ticket) throw new NotFoundException('Ticket was not found');
    if (ticket.contractId) {
      try {
        return await this.get(ticket.contractId, principal);
      } catch (error) {
        if (!(error instanceof NotFoundException)) throw error;
      }
    }
    const row = await this.prisma.contracts.findFirst({
      where: {
        isDeleted: false,
        tenantId: ticket.tenantId,
        ...(principal.tenantId ? { tenantId: principal.tenantId } : {}),
      },
      include: contractInclude,
      orderBy: { contractFinishDate: 'desc' },
    });
    return row ? contractDto(row) : null;
  }

  async create(
    input: ContractWithDetailsDto,
    principal: Principal,
  ): Promise<ContractListItem> {
    this.assertTenant(input.tenantId, principal);
    this.assertDateRange(input.contractStartDate, input.contractFinishDate);
    const [tenant, status] = await Promise.all([
      this.prisma.organization.findFirst({
        where: { id: input.tenantId, isDeleted: false },
        select: { id: true },
      }),
      this.resolveStatus(input.tenantId, input.statusId, input.statusCode),
    ]);
    if (!tenant) throw new NotFoundException('Customer was not found');
    const payer = await this.resolvePayer(input.payerOrganizationId, principal);
    const now = new Date();
    const names = [
      ...new Set((input.tags ?? []).map((name) => name.trim()).filter(Boolean)),
    ];
    const limits = input.limits ?? [];
    if (
      (names.length || limits.length) &&
      !principal.permissions.includes('Contract.Edit')
    ) {
      throw new ForbiddenException('Недостаточно прав для добавления тегов или лимитов.');
    }
    const row = await this.prisma.transaction(async (tx) => {
      const links = [];
      for (const name of names) {
        const tag =
          (await tx.tags.findFirst({ where: { name } })) ??
          (await tx.tags.create({ data: { id: randomUUID(), name } }));
        links.push({ tagId: tag.id });
      }
      return tx.contracts.create({
        data: {
          id: randomUUID(),
          contractTags: { create: links },
          contractSettings: {
            create: limits.map(({ constraintTypeId, max }) => ({
              id: randomUUID(),
              constraintTypeId,
              max,
              creationTime: now,
              creatorId: principal.id,
            })),
          },
          ...(input.servicePackageId
            ? {
                contractServicePackages: {
                  create: {
                    servicePackageId: input.servicePackageId,
                    contractStartDate: new Date(input.contractStartDate),
                    contractFinishDate: new Date(input.contractFinishDate),
                  },
                },
              }
            : {}),
          name: input.name.trim(),
          contractStartDate: new Date(input.contractStartDate),
          contractFinishDate: new Date(input.contractFinishDate),
          contractPayer:
            (payer?.longName || payer?.shortName) ?? input.contractPayer ?? null,
          ...(payer ? { payerOrganizationId: payer.id } : {}),
          statusId: status.id,
          tenantId: input.tenantId,
          creationTime: input.creationTime ? new Date(input.creationTime) : now,
          creatorId: principal.id,
          isDeleted: false,
          isArchive: false,
          isDraft: false,
        },
        include: contractInclude,
      });
    });
    return contractDto(row);
  }

  async update(
    id: string,
    input: UpdateContractDto,
    principal: Principal,
  ): Promise<ContractListItem> {
    const existing = await this.findContract(id, principal);
    this.assertTenant(input.tenantId, principal);
    this.assertDateRange(input.contractStartDate, input.contractFinishDate);
    const status = await this.resolveStatus(
      input.tenantId,
      input.statusId,
      input.statusCode,
    );
    const payer = await this.resolvePayer(input.payerOrganizationId, principal);
    const payerOrganizationId =
      input.payerOrganizationId === undefined &&
      (input.contractPayer === undefined ||
        input.contractPayer === existing.contractPayer)
        ? existing.payerOrganizationId
        : (payer?.id ?? null);
    const row = await this.prisma.contracts.update({
      where: { id },
      data: {
        name: input.name.trim(),
        contractStartDate: new Date(input.contractStartDate),
        contractFinishDate: new Date(input.contractFinishDate),
        contractPayer:
          (payer?.longName || payer?.shortName) ??
          input.contractPayer ??
          (payerOrganizationId ? existing.contractPayer : null),
        payerOrganizationId,
        tenantId: input.tenantId,
        statusId: status.id,
        ...(input.creationTime ? { creationTime: new Date(input.creationTime) } : {}),
        lastModificationTime: new Date(),
        lastModifierId: principal.id,
      },
      include: contractInclude,
    });
    if (existing.tenantId !== input.tenantId) {
      await this.prisma.contractServicePackages.deleteMany({ where: { contractId: id } });
    }
    return contractDto(row);
  }

  async remove(id: string, principal: Principal): Promise<{ success: true }> {
    await this.findContract(id, principal);
    await this.prisma.contracts.update({
      where: { id },
      data: {
        isDeleted: true,
        deletionTime: new Date(),
        deleterId: principal.id,
      },
    });
    return { success: true };
  }

  async updateLimit(id: string, input: UpdateContractLimitDto, principal: Principal) {
    await this.findContract(id, principal);
    const type = await this.prisma.constraintTypes.findUnique({
      where: { id: input.constraintTypeId },
      select: { id: true },
    });
    if (!type) throw new NotFoundException('Constraint type was not found');
    const existing = await this.prisma.contractSettings.findFirst({
      where: { contractId: id, constraintTypeId: input.constraintTypeId },
      select: { id: true },
    });
    const now = new Date();
    const setting = existing
      ? await this.prisma.contractSettings.update({
          where: { id: existing.id },
          data: {
            max: input.max,
            lastModificationTime: now,
            lastModifierId: principal.id,
          },
        })
      : await this.prisma.contractSettings.create({
          data: {
            id: randomUUID(),
            max: input.max,
            contractId: id,
            constraintTypeId: input.constraintTypeId,
            creationTime: now,
            creatorId: principal.id,
          },
        });
    return {
      id: setting.id,
      max: setting.max,
      constraintTypeId: setting.constraintTypeId,
    };
  }

  async setPackage(id: string, input: SetContractPackageDto, principal: Principal) {
    // CrudContractService.UpdateDetailsAsync is a no-op when ServicePackageId
    // is null; package removal has its own legacy operation.
    if (!input.servicePackageId) return { success: true };
    // The old method loaded the contract with FirstOrDefaultAsync and returned
    // successfully when it was missing or soft-deleted.
    const contract = await this.prisma.contracts.findFirst({
      where: {
        id,
        isDeleted: false,
      },
      select: {
        id: true,
        contractStartDate: true,
        contractFinishDate: true,
      },
    });
    if (!contract) return { success: true };
    const pack = await this.prisma.servicePackages.findUnique({
      where: { id: input.servicePackageId },
      select: { id: true },
    });
    if (!pack) throw new NotFoundException('Service package was not found');
    await this.prisma.transaction(async (tx) => {
      const existing = await tx.contractServicePackages.findFirst({
        where: { contractId: id },
        select: { contractId: true, servicePackageId: true },
      });
      if (existing) {
        await tx.contractServicePackages.delete({
          where: { contractId_servicePackageId: existing },
        });
      }
      await tx.contractServicePackages.create({
        data: {
          contractId: id,
          servicePackageId: input.servicePackageId!,
          contractStartDate: contract.contractStartDate,
          contractFinishDate: contract.contractFinishDate,
        },
      });
    });
    return { success: true };
  }

  async addPackage(
    id: string,
    input: CreateContractServicePackageDto,
    principal: Principal,
  ) {
    const contract = await this.findContract(id, principal);
    const pack = await this.prisma.servicePackages.findUnique({
      where: { id: input.servicePackageId },
      select: { id: true },
    });
    if (!pack) throw new NotFoundException('Service package was not found');
    await this.prisma.contractServicePackages.create({
      data: {
        contractId: id,
        servicePackageId: input.servicePackageId,
        contractStartDate: contract.contractStartDate,
        contractFinishDate: contract.contractFinishDate,
      },
    });
    return { success: true };
  }

  async deletePackageLink(id: string, packageId: string, principal: Principal) {
    await this.findContract(id, principal);
    await this.prisma.contractServicePackages.deleteMany({
      where: { contractId: id, servicePackageId: packageId },
    });
    return { success: true };
  }

  async deleteServicePackageById(contractId: string, packageId: string) {
    const servicePackage = await this.prisma.servicePackages.findUnique({
      where: { id: packageId },
      select: { id: true },
    });
    if (!servicePackage) return;

    const link = await this.prisma.contractServicePackages.findFirst({
      where: { servicePackageId: packageId, contractId },
      select: { contractId: true, servicePackageId: true },
    });
    if (link) {
      await this.prisma.contractServicePackages.delete({
        where: {
          contractId_servicePackageId: {
            contractId: link.contractId,
            servicePackageId: link.servicePackageId,
          },
        },
      });
    }
  }

  async statuses(tenantId: string | undefined, principal: Principal) {
    const scopedTenant = this.scopeTenant(tenantId, principal);
    const rows = await this.prisma.contractStatuses.findMany({
      where: scopedTenant ? { tenantId: scopedTenant } : {},
      orderBy: [{ title: 'asc' }, { code: 'asc' }],
    });
    return rows.map(({ id, title, code, tenantId: statusTenantId }) => ({
      id,
      title,
      code,
      tenantId: statusTenantId,
    }));
  }

  async constraintTypes() {
    const rows = await this.prisma.constraintTypes.findMany({ orderBy: { name: 'asc' } });
    return rows.map(({ id, name }) => ({ id, name }));
  }

  async servicePackages() {
    const rows = await this.prisma.servicePackages.findMany({ orderBy: { name: 'asc' } });
    return rows.map(({ id, name, style }) => ({ id, name, style }));
  }

  async legacyServicePackageList() {
    const rows = await this.prisma.servicePackages.findMany();
    return rows.map(({ id, name, style }) => ({ id, name, style }));
  }

  async servicePackagesByTenantId(tenantId: string, principal: Principal) {
    // CrudServicePackageService.GetListServicePackageByTenantIdAsync returns
    // the whole catalog to host users, regardless of the supplied tenant ID.
    if (principal.tenantId === null) {
      return this.legacyServicePackageList();
    }

    this.assertTenant(tenantId, principal);
    // The legacy query takes the first non-deleted contract for the tenant and
    // projects only that contract's links. It does not union packages across
    // contracts, filter by dates/status, or specify an order.
    const contract = await this.prisma.contracts.findFirst({
      where: { tenantId, isDeleted: false },
      include: {
        contractServicePackages: {
          include: {
            servicePackages: { select: { id: true, name: true, style: true } },
          },
        },
      },
    });
    return (contract?.contractServicePackages ?? []).map(({ servicePackages: pack }) => ({
      id: pack.id,
      name: pack.name,
      style: pack.style,
    }));
  }

  async listStatuses(query: ContractCatalogListQueryDto, principal: Principal) {
    const where: Prisma.ContractStatusesWhereInput = principal.tenantId
      ? { tenantId: principal.tenantId }
      : {};
    const [totalCount, items] = await this.prisma.$transaction([
      this.prisma.contractStatuses.count({ where }),
      this.prisma.contractStatuses.findMany({
        where,
        orderBy: this.catalogOrder(query.sorting, 'title'),
        skip: query.skipCount,
        take: query.maxResultCount || 10,
      }),
    ]);
    return {
      totalCount,
      items: items.map(({ id, title, code, tenantId }) => ({
        id,
        title,
        code,
        tenantId,
      })),
    };
  }

  async getStatus(id: string, principal: Principal) {
    const status = await this.prisma.contractStatuses.findFirst({
      where: { id, ...(principal.tenantId ? { tenantId: principal.tenantId } : {}) },
    });
    if (!status) throw new NotFoundException('Contract status was not found');
    return {
      id: status.id,
      title: status.title,
      code: status.code,
      tenantId: status.tenantId,
    };
  }

  async statusByCode(code: string, principal: Principal) {
    const status = await this.prisma.contractStatuses.findFirst({
      where: {
        code,
        ...(principal.tenantId ? { tenantId: principal.tenantId } : {}),
      },
    });
    if (!status) throw new NotFoundException('Contract status was not found');
    return {
      id: status.id,
      title: status.title,
      code: status.code,
      tenantId: status.tenantId,
    };
  }

  async createStatus(input: ContractStatusDto, principal: Principal) {
    const tenantId = this.scopeTenant(input.tenantId ?? undefined, principal) ?? null;
    if (tenantId) await this.ensureCustomer(tenantId);
    const status = await this.prisma.contractStatuses.create({
      data: {
        id: randomUUID(),
        title: input.title.trim(),
        code: input.code.trim(),
        tenantId,
      },
    });
    return {
      id: status.id,
      title: status.title,
      code: status.code,
      tenantId: status.tenantId,
    };
  }

  async updateStatus(id: string, input: ContractStatusDto, principal: Principal) {
    await this.getStatus(id, principal);
    const tenantId = this.scopeTenant(input.tenantId ?? undefined, principal) ?? null;
    if (tenantId) await this.ensureCustomer(tenantId);
    const status = await this.prisma.contractStatuses.update({
      where: { id },
      data: { title: input.title.trim(), code: input.code.trim(), tenantId },
    });
    return {
      id: status.id,
      title: status.title,
      code: status.code,
      tenantId: status.tenantId,
    };
  }

  async deleteStatus(id: string, principal: Principal) {
    await this.getStatus(id, principal);
    await this.prisma.contractStatuses.delete({ where: { id } });
    return { success: true };
  }

  async listServicePackages(query: ContractCatalogListQueryDto) {
    const [totalCount, items] = await this.prisma.$transaction([
      this.prisma.servicePackages.count(),
      this.prisma.servicePackages.findMany({
        orderBy: this.catalogOrder(query.sorting, 'name'),
        skip: query.skipCount,
        take: query.maxResultCount || 10,
      }),
    ]);
    return {
      totalCount,
      items: items.map(({ id, name, style }) => ({ id, name, style })),
    };
  }

  async getServicePackage(id: string) {
    const item = await this.prisma.servicePackages.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Service package was not found');
    return { id: item.id, name: item.name, style: item.style };
  }

  async createServicePackage(input: ServicePackageDto) {
    const item = await this.prisma.servicePackages.create({
      data: { id: randomUUID(), name: input.name.trim(), style: input.style ?? null },
    });
    return { id: item.id, name: item.name, style: item.style };
  }

  async updateServicePackage(id: string, input: ServicePackageDto) {
    const item = await this.prisma.servicePackages.update({
      where: { id },
      data: {
        name: input.name.trim(),
        ...(input.style !== undefined ? { style: input.style } : {}),
      },
    });
    return { id: item.id, name: item.name, style: item.style };
  }

  async deleteServicePackage(id: string) {
    await this.getServicePackage(id);
    await this.prisma.servicePackages.delete({ where: { id } });
    return { success: true };
  }

  async tags(id: string, principal: Principal) {
    await this.findContract(id, principal);
    const items = await this.prisma.contractTags.findMany({
      where: { contractId: id },
      include: { tags: { select: { id: true, name: true } } },
      orderBy: { tags: { name: 'asc' } },
    });
    return items.map(({ tags: tag }) => ({ id: tag.id, name: tag.name }));
  }

  async createTag(id: string, input: ContractTagDto, principal: Principal) {
    await this.findContract(id, principal);
    if (!input.tagId && input.name === undefined) {
      throw new BadRequestException('Укажите тег');
    }
    return this.prisma.transaction(async (tx) => {
      let tag = input.tagId
        ? await tx.tags.findUnique({ where: { id: input.tagId } })
        : await tx.tags.findFirst({
            where: { name: { contains: input.name! } },
          });
      if (!tag && input.name !== undefined) {
        tag = await tx.tags.create({
          data: { id: randomUUID(), name: input.name },
        });
      }
      if (!tag) throw new NotFoundException('Тег не найден');
      await tx.contractTags.upsert({
        where: { contractId_tagId: { contractId: id, tagId: tag.id } },
        create: { contractId: id, tagId: tag.id },
        update: {},
      });
      return { id: tag.id, name: tag.name };
    });
  }

  async deleteTag(id: string, tagId: string, principal: Principal) {
    await this.findContract(id, principal);
    await this.prisma.contractTags.deleteMany({ where: { contractId: id, tagId } });
    return { success: true };
  }

  private async findContract(id: string, principal: Principal): Promise<ContractRow> {
    const row = await this.prisma.contracts.findFirst({
      where: {
        id,
        isDeleted: false,
        ...(principal.tenantId ? { tenantId: principal.tenantId } : {}),
      },
      include: contractInclude,
    });
    if (!row || row.tenantProfiles?.isDeleted)
      throw new NotFoundException('Contract was not found');
    return row;
  }

  private async resolveStatus(tenantId: string, statusId?: string, statusCode?: string) {
    if (!statusId && !statusCode) {
      throw new BadRequestException('Contract status is required');
    }
    const status = await this.prisma.contractStatuses.findFirst({
      where: {
        tenantId,
        ...(statusId ? { id: statusId } : { code: statusCode }),
      },
      select: { id: true },
    });
    if (!status)
      throw new BadRequestException('Contract status does not belong to this customer');
    return status;
  }

  private async ensureCustomer(tenantId: string) {
    const customer = await this.prisma.organization.findFirst({
      where: { id: tenantId, isDeleted: false },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Customer was not found');
  }

  private catalogOrder(
    sorting: string | undefined,
    fallback: 'title' | 'name',
  ):
    | Prisma.ContractStatusesOrderByWithRelationInput
    | Prisma.ServicePackagesOrderByWithRelationInput {
    if (!sorting?.trim()) return { [fallback]: 'asc' };
    const [field, direction] = sorting.trim().split(/\s+/);
    if (field !== fallback && field !== 'id')
      throw new BadRequestException('Unsupported catalog sorting');
    const dir = direction?.toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { [field]: dir };
  }

  private scopeTenant(requestedTenantId: string | undefined, principal: Principal) {
    if (principal.tenantId) {
      if (requestedTenantId && requestedTenantId !== principal.tenantId)
        throw new ForbiddenException();
      return principal.tenantId;
    }
    return requestedTenantId;
  }

  private async resolvePayer(id: string | null | undefined, principal: Principal) {
    if (!id) return null;
    this.assertTenant(id, principal);
    const payer = await this.prisma.organization.findFirst({
      where: { id, isDeleted: false },
      select: { id: true, longName: true, shortName: true },
    });
    if (!payer) throw new NotFoundException('Организация-плательщик не найдена.');
    return payer;
  }

  private assertTenant(tenantId: string, principal: Principal) {
    if (principal.tenantId && tenantId !== principal.tenantId)
      throw new ForbiddenException();
  }

  private assertDateRange(start: string, finish: string) {
    if (new Date(start).getTime() > new Date(finish).getTime()) {
      throw new BadRequestException('Contract start date must not be after finish date');
    }
  }

  private orderBy(sorting?: string): Prisma.ContractsOrderByWithRelationInput {
    if (!sorting?.trim()) return { creationTime: 'desc' };
    const [field, direction] = (sorting ?? '').trim().split(/\s+/);
    const dir = direction?.toLowerCase() === 'desc' ? 'desc' : 'asc';
    switch (`${field} ${dir}`.trim()) {
      case 'tenantProfileShortName asc':
        return { tenantProfiles: { shortName: 'asc' } };
      case 'tenantProfileShortName desc':
        return { tenantProfiles: { shortName: 'desc' } };
      case 'statusTitle asc':
        return { contractStatuses: { title: 'asc' } };
      case 'statusTitle desc':
        return { contractStatuses: { title: 'desc' } };
      case 'name asc':
        return { name: 'asc' };
      case 'name desc':
        return { name: 'desc' };
      case 'contractStartDate asc':
        return { contractStartDate: 'asc' };
      case 'contractStartDate desc':
        return { contractStartDate: 'desc' };
      case 'contractFinishDate asc':
        return { contractFinishDate: 'asc' };
      case 'contractFinishDate desc':
        return { contractFinishDate: 'desc' };
      case 'creationTime asc':
        return { creationTime: 'asc' };
      case 'creationTime desc':
        return { creationTime: 'desc' };
      default:
        throw new BadRequestException('Unsupported contract sorting');
    }
  }
}

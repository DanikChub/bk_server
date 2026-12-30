import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { randomUUID } from 'node:crypto';
import { RegisterDto } from '../auth/auth.dto';
import { AuthService } from '../auth/auth.service';
import { Principal } from '../auth/auth.types';
import { IdentitySettingsService } from '../auth/identity-settings.service';
import { hashPassword } from '../auth/password';
import { PrismaService } from '../database/prisma.service';
import { lockResource } from '../database/transaction-locks';
import {
  contractStatusTitles,
  type RequestCulture,
} from '../localization/request-culture';
import { deleteObject, getObject, putObject } from '../storage/s3';
import { responsibleManagerFilter } from './customer-query';
import { ticketClosedAt, ticketClosureHistory } from '../tickets/ticket-closed-at';
import {
  customerUserPhoneNumbers,
  normalizeCustomerUserPhoneNumbers,
  parseCustomerUserExtraProperties,
  serializeCustomerUserExtraProperties,
  withCustomerUserPhoneNumbers,
} from './customer-user-phone-numbers';
import { CreateEventDto } from '../events/events.dto';
import { encryptLegacyPassword } from '../users/legacy-password-encryption';
import {
  CreateCustomerDto,
  CreateCustomerCompactModalDto,
  CustomerEditorDto,
  CustomerUserCreateDto,
  CustomerUserRatingDto,
  CustomerUserUpdateDto,
  CustomerContractsQueryDto,
  CustomerEventsQueryDto,
  CustomerListQueryDto,
  CustomerManagersQueryDto,
  CustomerTicketsQueryDto,
  CustomerUsersQueryDto,
  SetCustomerContactDto,
  SetCustomerResponsibleManagerDto,
  UpdateCustomerDto,
} from './customers.dto';
import {
  CustomerCreatedResponse,
  CustomerContractStatisticsResponse,
  CustomerContractsResponse,
  CustomerEventsResponse,
  CustomerListResponse,
  CustomerMonthlyStatisticsResponse,
  CustomerResponse,
  CustomerServicePackageResponse,
  CustomerTicketsResponse,
  CustomerUsersResponse,
} from './customers.responses';

export interface CustomerAvatarUpload {
  originalname: string;
  size: number;
  buffer: Buffer;
  mimetype?: string;
}

const customerSelect = {
  id: true,
  shortName: true,
  longName: true,
  address: true,
  siteUrl: true,
  description: true,
  innNumber: true,
  kppNumber: true,
  responsibleManagerId: true,
  commentNotes: true,
  displayName: true,
  isActive: true,
  extraProperties: true,
  servicePackagesData: true,
  regionId: true,
  email: true,
  phoneNumber: true,
  creationTime: true,
  creatorId: true,
  lastModificationTime: true,
  lastModifierId: true,
  deletionTime: true,
  deleterId: true,
  isDeleted: true,
  regions: { select: { id: true, name: true } },
  employeeProfiles: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      middleName: true,
    },
  },
  contactProfile: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      middleName: true,
      street: true,
      city: true,
      country: true,
      userAvatarFileId: true,
      dateOfBirthDay: true,
      note: true,
      creationTime: true,
      creatorId: true,
      lastModificationTime: true,
      lastModifierId: true,
      jobPost: true,
      email: true,
      identityUserId: true,
      tenantId: true,
      user: {
        select: { userName: true, phoneNumber: true, isActive: true },
      },
    },
  },
} satisfies Prisma.OrganizationSelect;

type CustomerRow = Prisma.OrganizationGetPayload<{ select: typeof customerSelect }>;

function customerUiMeta(extraProperties: string | null): Record<string, unknown> {
  try {
    const stored = JSON.parse(extraProperties || '{}')?.NextCustomerUi;
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  } catch {
    return {};
  }
}

function customerResponse(
  customer: CustomerRow,
  includeResponsibleFullName = true,
): CustomerResponse {
  const responsibleManager = customer.employeeProfiles;
  const responsibleFullName = `${responsibleManager?.lastName ?? ''} ${responsibleManager?.firstName ?? ''} ${responsibleManager?.middleName ?? ''}`;
  const contact = customer.contactProfile;

  return {
    id: customer.id,
    shortName: customer.shortName,
    longName: customer.longName,
    address: customer.address,
    siteUrl: customer.siteUrl,
    description: customer.description,
    innNumber: customer.innNumber,
    kppNumber: customer.kppNumber,
    responsibleFullName: includeResponsibleFullName ? responsibleFullName : null,
    commentNotes: customer.commentNotes,
    displayName: customer.displayName,
    isActive: customer.isActive,
    organizationType: String(
      customerUiMeta(customer.extraProperties).organizationType ?? 'administration',
    ),
    contractOwner: contact
      ? {
          id: contact.id,
          firstName: contact.firstName,
          lastName: contact.lastName,
          middleName: contact.middleName,
          street: contact.street,
          city: contact.city,
          country: contact.country,
          userAvatarFileId: contact.userAvatarFileId,
          dateOfBirthDay: contact.dateOfBirthDay,
          note: contact.note,
          jobPost: contact.jobPost,
          tenantProfileDisplayName: customer.displayName,
          email: contact.email,
          phoneNumber: contact.user.phoneNumber,
          userName: contact.user.userName,
          isActive: contact.user.isActive,
          creationTime: contact.creationTime,
          creatorId: contact.creatorId,
          lastModificationTime: contact.lastModificationTime,
          lastModifierId: contact.lastModifierId,
          inn: null,
          kpp: null,
          site: null,
          identityUserId: contact.identityUserId,
          tenantId: contact.tenantId,
        }
      : null,
    responsibleManagerId: customer.responsibleManagerId,
    responsibleManager: responsibleFullName,
    organizationName: customer.longName,
    servicePackagesData: customer.servicePackagesData,
    regionId: customer.regionId,
    regionName: customer.regions?.name ?? null,
    email: customer.email,
    phoneNumber: customer.phoneNumber,
    creationTime: customer.creationTime,
    creatorId: customer.creatorId,
    lastModificationTime: customer.lastModificationTime,
    lastModifierId: customer.lastModifierId,
    deletionTime: customer.deletionTime,
    deleterId: customer.deleterId,
    isDeleted: customer.isDeleted,
  };
}

function customerOrderBy(
  sorting?: string,
): Prisma.OrganizationOrderByWithRelationInput[] {
  if (!sorting?.trim()) {
    return [{ shortName: 'desc' }, { id: 'asc' }];
  }

  const fields: Record<
    string,
    (direction: 'asc' | 'desc') => Prisma.OrganizationOrderByWithRelationInput
  > = {
    id: (direction) => ({ id: direction }),
    shortname: (direction) => ({ shortName: direction }),
    longname: (direction) => ({ longName: direction }),
    address: (direction) => ({ address: direction }),
    email: (direction) => ({ email: direction }),
    isactive: (direction) => ({ isActive: direction }),
    creationtime: (direction) => ({ creationTime: direction }),
    'responsiblemanager.lastname': (direction) => ({
      employeeProfiles: { lastName: direction },
    }),
    'region.name': (direction) => ({ regions: { name: direction } }),
  };

  return sorting.split(',').map((part) => {
    const [field, rawDirection = 'asc'] = part.trim().split(/\s+/);
    const order = fields[field?.toLowerCase() ?? ''];
    const direction = rawDirection.toLowerCase();
    if (!order || (direction !== 'asc' && direction !== 'desc')) {
      throw new BadRequestException('Параметр sorting содержит неизвестное поле.');
    }
    return order(direction);
  });
}

function customerContractOrderBy(
  sorting?: string,
): Prisma.ContractsOrderByWithRelationInput[] {
  if (!sorting?.trim()) {
    return [{ creationTime: 'desc' }, { id: 'asc' }];
  }

  const fields: Record<
    string,
    (direction: 'asc' | 'desc') => Prisma.ContractsOrderByWithRelationInput
  > = {
    id: (direction) => ({ id: direction }),
    name: (direction) => ({ name: direction }),
    contractstartdate: (direction) => ({ contractStartDate: direction }),
    contractfinishdate: (direction) => ({ contractFinishDate: direction }),
    creationtime: (direction) => ({ creationTime: direction }),
    contractpayer: (direction) => ({ contractPayer: direction }),
    isarchive: (direction) => ({ isArchive: direction }),
    isdraft: (direction) => ({ isDraft: direction }),
    statustitle: (direction) => ({ contractStatuses: { title: direction } }),
  };

  return sorting.split(',').map((part) => {
    const [field, rawDirection = 'asc'] = part.trim().split(/\s+/);
    const order = fields[field?.toLowerCase() ?? ''];
    const direction = rawDirection.toLowerCase();
    if (!order || (direction !== 'asc' && direction !== 'desc')) {
      throw new BadRequestException('Параметр sorting содержит неизвестное поле.');
    }
    return order(direction);
  });
}

function parseContractDate(value: string | undefined, field: string): Date | undefined {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException(`Параметр ${field} должен содержать дату.`);
  }
  return date;
}

export function splitFullName(fullName: null): {
  lastName: null;
  firstName: null;
  middleName: null;
};

export function splitFullName(fullName: string): {
  lastName: string;
  firstName: string;
  middleName: string;
};

export function splitFullName(fullName: string | null) {
  if (fullName === null) {
    return { lastName: null, firstName: null, middleName: null };
  }

  const normalized = fullName.replaceAll('.', '. ').replace(/\s+/g, ' ').trim();
  const parts = normalized.split(' ');
  let firstName = '';
  let middleName = '';

  if (parts.length === 2) {
    firstName = parts[1]!;
  } else if (parts.length === 3) {
    firstName = parts[1]!;
    middleName = parts[2]!;
  } else if (parts.length > 3) {
    firstName = parts[1]!;
    for (let index = 2; index < parts.length - 2; index++) {
      middleName += parts[index]!;
    }
  }

  return { lastName: parts[0]!, firstName, middleName };
}

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly identitySettings: IdentitySettingsService,
  ) {}

  private assertCustomerScope(id: string, actor: Principal) {
    if (actor.tenantId !== null && actor.tenantId !== id) {
      throw new NotFoundException('Клиент не найден.');
    }
  }

  async list(
    query: CustomerListQueryDto,
    _actor: Principal,
    options: { customerCrudSearch?: boolean } = {},
  ): Promise<CustomerListResponse> {
    // Both legacy CrudCustomerAppService list methods query TenantProfile,
    // which is not IMultiTenant. Their Get grant therefore does not imply an
    // actor-tenant filter; TryDisableMultiTenantAsync does not change this.
    const where: Prisma.OrganizationWhereInput = { isDeleted: false };

    if (query.searchOrganizationType) {
      const matches = await this.prisma.$queryRaw<{ Id: string }[]>`
        SELECT "Id" FROM "TenantProfiles"
        WHERE NOT "IsDeleted" AND COALESCE(
          CASE WHEN "ExtraProperties" IS JSON OBJECT
            THEN "ExtraProperties"::json #>> '{NextCustomerUi,organizationType}'
          END,
          'administration'
        ) = ${query.searchOrganizationType}
      `;
      where.id = { in: matches.map(({ Id }) => Id) };
    }

    if (query.managerId) {
      where.OR = [
        { responsibleManagerId: query.managerId },
        { tenantProfileManagers: { some: { managerId: query.managerId } } },
      ];
    }
    if (query.searchByActive?.trim()) {
      const active = query.searchByActive === 'active';
      if (query.requireContractForActive === 'true') {
        where.AND = [
          active
            ? { isActive: true, contracts: { some: { isDeleted: false } } }
            : {
                OR: [{ isActive: false }, { contracts: { none: { isDeleted: false } } }],
              },
        ];
      } else {
        where.isActive = active;
      }
    }
    if (query.searchLongName?.trim()) {
      where.longName = { contains: query.searchLongName.trim(), mode: 'insensitive' };
    }
    if (query.searchShortName?.trim()) {
      where.shortName = { contains: query.searchShortName.trim(), mode: 'insensitive' };
    }
    if (query.searchAddress?.trim()) {
      where.address = { contains: query.searchAddress.trim(), mode: 'insensitive' };
    }
    if (query.searchRegion?.trim()) {
      where.regions = {
        is: { name: { contains: query.searchRegion.trim(), mode: 'insensitive' } },
      };
    }
    if (query.searchServicePackageId) {
      const now = new Date();
      where.contracts = {
        some: {
          isDeleted: false,
          isDraft: false,
          contractServicePackages: {
            some: {
              servicePackageId: query.searchServicePackageId,
              contractFinishDate: { gt: now },
            },
          },
        },
      };
    }
    const responsibleFilter = responsibleManagerFilter(
      query.searchResponsibleManager,
      query.searchResponsibleManagerId,
    );
    if (responsibleFilter) where.employeeProfiles = responsibleFilter;
    if (query.searchStr?.trim()) {
      const search = query.searchStr.trim();
      const searchClause: Prisma.OrganizationWhereInput[] = [
        { longName: { contains: search, mode: 'insensitive' } },
        { address: { contains: search, mode: 'insensitive' } },
        { shortName: { contains: search, mode: 'insensitive' } },
        { innNumber: { contains: search, mode: 'insensitive' } },
        { kppNumber: { contains: search, mode: 'insensitive' } },
        { regions: { is: { name: { contains: search, mode: 'insensitive' } } } },
      ];
      if (!options.customerCrudSearch) {
        searchClause.push(
          {
            employeeProfiles: {
              is: { lastName: { contains: search, mode: 'insensitive' } },
            },
          },
          {
            contactProfile: { is: { email: { contains: search, mode: 'insensitive' } } },
          },
          {
            contactProfile: {
              is: { firstName: { contains: search, mode: 'insensitive' } },
            },
          },
          {
            contactProfile: {
              is: { lastName: { contains: search, mode: 'insensitive' } },
            },
          },
        );
      }
      const existingOr = where.OR;
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
        { OR: searchClause },
      ];
      if (existingOr) {
        where.AND.push({ OR: existingOr });
        delete where.OR;
      }
    }

    const take = query.maxResultCount === 0 ? 10 : query.maxResultCount;
    const totalCount = await this.prisma.organization.count({ where });
    const customers = await this.prisma.organization.findMany({
      where,
      select: {
        ...customerSelect,
        contracts:
          query.requireContractForActive === 'true'
            ? { where: { isDeleted: false }, select: { id: true }, take: 1 }
            : false,
      },
      orderBy: customerOrderBy(query.sorting),
      skip: query.skipCount,
      take,
    });

    return {
      totalCount,
      items: customers.map((customer) => {
        const result = customerResponse(customer, false);
        if (query.requireContractForActive === 'true') {
          result.isActive = result.isActive && customer.contracts.length > 0;
        }
        return result;
      }),
    };
  }

  async get(id: string, actor: Principal): Promise<CustomerResponse> {
    // CrudCustomerAppService.GetAsync disables IMultiTenant. TenantProfile is
    // not an IMultiTenant entity, so the legacy CustomerManagement.Get grant
    // authorizes ID-based reads across organizations.
    void actor;
    const customer = await this.prisma.organization.findFirst({
      where: { id, isDeleted: false },
      select: {
        ...customerSelect,
        contracts: { where: { isDeleted: false }, select: { id: true }, take: 1 },
      },
    });
    if (!customer) {
      throw new NotFoundException('Клиент не найден.');
    }
    return { ...customerResponse(customer), hasContracts: customer.contracts.length > 0 };
  }

  async users(
    id: string,
    query: CustomerUsersQueryDto,
    actor: Principal,
  ): Promise<CustomerUsersResponse> {
    this.assertCustomerScope(id, actor);
    const customer = await this.prisma.organization.findFirst({
      where: { id, isDeleted: false },
      select: { id: true, creatorId: true },
    });
    if (!customer) {
      throw new NotFoundException('Клиент не найден.');
    }

    const isCreator =
      actor.tenantId === null &&
      customer.creatorId === actor.id &&
      actor.permissions.includes('CustomerManagement.Get');
    if (!isCreator && !actor.permissions.includes('EmployeeManagement.Get')) {
      throw new ForbiddenException();
    }

    const where: Prisma.CustomerProfileWhereInput = {
      tenantId: id,
      user: { is: { isDeleted: false } },
    };
    const search = query.searchStr?.trim();
    if (search) {
      where.OR = [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { middleName: { contains: search, mode: 'insensitive' } },
        { jobPost: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { user: { is: { userName: { contains: search, mode: 'insensitive' } } } },
      ];
    }
    const contains = (value: string | undefined) =>
      value?.trim()
        ? { contains: value.trim(), mode: 'insensitive' as const }
        : undefined;
    const firstName = contains(query.searchFirstName);
    const lastName = contains(query.searchLastName);
    const middleName = contains(query.searchMiddleName);
    const jobPost = contains(query.searchJobPost);
    if (firstName) where.firstName = firstName;
    if (lastName) where.lastName = lastName;
    if (middleName) where.middleName = middleName;
    if (jobPost) where.jobPost = jobPost;
    const birthday = query.searchDateOfBirthDay?.trim();
    if (birthday) {
      const parsed = new Date(birthday);
      if (!Number.isNaN(parsed.getTime())) {
        where.dateOfBirthDay = { gte: parsed };
      }
    }

    const orderBy: Prisma.CustomerProfileOrderByWithRelationInput[] = [];
    const sorting = query.sorting?.trim();
    if (!sorting) {
      orderBy.push({ creationTime: 'desc' });
    } else {
      const sortable: Record<
        string,
        (direction: 'asc' | 'desc') => Prisma.CustomerProfileOrderByWithRelationInput
      > = {
        id: (direction) => ({ id: direction }),
        identityUserId: (direction) => ({ identityUserId: direction }),
        firstName: (direction) => ({ firstName: direction }),
        lastName: (direction) => ({ lastName: direction }),
        middleName: (direction) => ({ middleName: direction }),
        street: (direction) => ({ street: direction }),
        city: (direction) => ({ city: direction }),
        country: (direction) => ({ country: direction }),
        jobPost: (direction) => ({ jobPost: direction }),
        dateOfBirthDay: (direction) => ({ dateOfBirthDay: direction }),
        userAvatarFileId: (direction) => ({ userAvatarFileId: direction }),
        email: (direction) => ({ email: direction }),
        note: (direction) => ({ note: direction }),
        tenantId: (direction) => ({ tenantId: direction }),
        creationTime: (direction) => ({ creationTime: direction }),
        creatorId: (direction) => ({ creatorId: direction }),
        lastModificationTime: (direction) => ({ lastModificationTime: direction }),
        lastModifierId: (direction) => ({ lastModifierId: direction }),
        userName: (direction) => ({ user: { userName: direction } }),
        phoneNumber: (direction) => ({ user: { phoneNumber: direction } }),
        responsibleFullName: (direction) => ({ lastName: direction }),
        contractStartDate: (direction) => ({ lastModificationTime: direction }),
        shortName: (direction) => ({ organization: { shortName: direction } }),
      };
      for (const expression of sorting.split(',')) {
        const [rawField, rawDirection = 'asc', ...extra] = expression.trim().split(/\s+/);
        const field = rawField?.replace(/^[A-Z]/, (letter) => letter.toLowerCase());
        const direction = rawDirection.toLowerCase();
        const order = field ? sortable[field] : undefined;
        if (!order || extra.length > 0 || (direction !== 'asc' && direction !== 'desc')) {
          throw new BadRequestException('Параметр sorting содержит неизвестное поле.');
        }
        orderBy.push(order(direction));
      }
    }

    const take = query.maxResultCount === 0 ? 10 : query.maxResultCount;
    const [totalCount, profiles] = await this.prisma.$transaction([
      this.prisma.customerProfile.count({ where }),
      this.prisma.customerProfile.findMany({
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
          email: true,
          note: true,
          country: true,
          city: true,
          street: true,
          dateOfBirthDay: true,
          userAvatarFileId: true,
          tenantId: true,
          creationTime: true,
          creatorId: true,
          lastModificationTime: true,
          lastModifierId: true,
          organization: {
            select: {
              displayName: true,
              innNumber: true,
              kppNumber: true,
              siteUrl: true,
            },
          },
          user: {
            select: { userName: true, phoneNumber: true, isActive: true },
          },
        },
      }),
    ]);
    const ratingStats = profiles.length
      ? await this.prisma.customerUserRatings.groupBy({
          by: ['customerUserProfileId'],
          where: { customerUserProfileId: { in: profiles.map(({ id }) => id) } },
          _avg: { rating: true },
          _count: { rating: true },
        })
      : [];
    const ratingByProfile = new Map(
      ratingStats.map((rating) => [rating.customerUserProfileId, rating]),
    );
    return {
      totalCount,
      items: profiles.map((profile) => ({
        id: profile.id,
        identityUserId: profile.identityUserId,
        firstName: profile.firstName,
        lastName: profile.lastName,
        middleName: profile.middleName,
        jobPost: profile.jobPost,
        email: profile.email,
        tenantProfileDisplayName: profile.organization?.displayName ?? null,
        dateOfBirthDay: profile.dateOfBirthDay,
        userAvatarFileId: profile.userAvatarFileId,
        tenantId: profile.tenantId,
        inn: profile.organization?.innNumber ?? null,
        kpp: profile.organization?.kppNumber ?? null,
        site: profile.organization?.siteUrl ?? null,
        note: profile.note,
        country: profile.country,
        city: profile.city,
        street: profile.street,
        creationTime: profile.creationTime,
        creatorId: profile.creatorId,
        lastModificationTime: profile.lastModificationTime,
        lastModifierId: profile.lastModifierId,
        userName: profile.user.userName,
        phoneNumber: profile.user.phoneNumber,
        isActive: profile.user.isActive,
        averageRating: ratingByProfile.get(profile.id)?._avg.rating ?? null,
        ratingCount: ratingByProfile.get(profile.id)?._count.rating ?? 0,
      })),
    };
  }

  async managers(id: string, query: CustomerManagersQueryDto, actor: Principal) {
    this.assertCustomerScope(id, actor);
    const customer = await this.prisma.organization.findFirst({
      where: { id, isDeleted: false },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Клиент не найден.');
    const [totalCount, links] = await this.prisma.$transaction([
      this.prisma.tenantProfileManagers.count({ where: { tenantProfileId: id } }),
      this.prisma.tenantProfileManagers.findMany({
        where: { tenantProfileId: id },
        include: {
          customerUserProfiles: {
            include: {
              user: true,
              organization: { select: { displayName: true } },
            },
          },
        },
        skip: query.skipCount,
        take: query.maxResultCount || 10,
      }),
    ]);
    return {
      totalCount,
      items: links.map(({ customerUserProfiles: profile }) => ({
        id: profile.id,
        creationTime: profile.creationTime,
        creatorId: profile.creatorId,
        lastModificationTime: profile.lastModificationTime,
        lastModifierId: profile.lastModifierId,
        firstName: profile.firstName,
        lastName: profile.lastName,
        middleName: profile.middleName,
        jobPost: profile.jobPost,
        tenantProfileDisplayName: profile.organization?.displayName ?? null,
        email: profile.email,
        phoneNumber: profile.user.phoneNumber,
        userName: profile.user.userName,
        inn: null,
        kpp: null,
        site: null,
        note: profile.note,
        country: profile.country,
        city: profile.city,
        street: profile.street,
        isActive: profile.user.isActive,
        dateOfBirthDay: profile.dateOfBirthDay,
        userAvatarFileId: profile.userAvatarFileId,
        identityUserId: profile.identityUserId,
        tenantId: profile.tenantId,
      })),
    };
  }

  async addManager(id: string, managerId: string, actor: Principal) {
    this.assertCustomerScope(id, actor);
    const customer = await this.prisma.organization.findFirst({
      where: { id, isDeleted: false },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Клиент не найден.');
    const profile = await this.prisma.customerProfile.findFirst({
      where: {
        id: managerId,
        tenantId: null,
        user: { is: { isDeleted: false } },
      },
      select: { id: true },
    });
    if (!profile) throw new BadRequestException('Менеджер не найден.');
    await this.prisma.tenantProfileManagers.create({
      data: { tenantProfileId: id, managerId },
    });
    return { success: true };
  }

  async deleteManager(id: string, managerId: string, actor: Principal) {
    this.assertCustomerScope(id, actor);
    const customer = await this.prisma.organization.findFirst({
      where: { id, isDeleted: false },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Клиент не найден.');
    await this.prisma.tenantProfileManagers.deleteMany({
      where: { tenantProfileId: id, managerId },
    });
    return { success: true };
  }

  async createUser(id: string, input: CustomerUserCreateDto, actor: Principal) {
    this.assertCustomerScope(id, actor);
    if (actor.tenantId !== null) throw new ForbiddenException();
    const phoneNumbers = normalizeCustomerUserPhoneNumbers(
      input.phoneNumbers ?? [input.phoneNumber],
    );
    return this.prisma.transaction(async (transaction) => {
      const customer = await transaction.organization.findFirst({
        where: { id, isDeleted: false },
        select: { id: true },
      });
      if (!customer) throw new NotFoundException('Клиент не найден.');
      const created = await this.auth.registerInTransaction(
        transaction,
        Object.assign(new RegisterDto(), {
          tenantId: id,
          login: input.login,
          password: input.password,
          email: input.email,
          firstName: input.firstName ?? '',
          lastName: input.lastName ?? '',
          middleName: input.middleName ?? '',
          phoneNumber: phoneNumbers[0] ?? undefined,
          jobPost: input.jobPost ?? '',
          dateOfBirthDay: input.dateOfBirthDay ?? undefined,
        }),
        actor,
      );
      const encryptedPassword = encryptLegacyPassword(input.password);
      const extraProperties = withCustomerUserPhoneNumbers(
        encryptedPassword ? { EncryptedPassword: encryptedPassword } : {},
        phoneNumbers,
      );
      if (Object.keys(extraProperties).length) {
        await transaction.customerProfile.update({
          where: { id: created.id },
          data: { extraProperties: JSON.stringify(extraProperties) },
        });
      }
      if (input.userAvatarFileId) {
        await transaction.customerProfile.update({
          where: { id: created.id },
          data: { userAvatarFileId: input.userAvatarFileId },
        });
      }
      return {
        id: created.id,
        identityUserId: created.id,
        tenantId: id,
        userName: input.login,
        email: input.email,
        phoneNumber: phoneNumbers[0] ?? null,
        phoneNumbers,
      };
    });
  }

  async getUser(customerId: string, userId: string, actor: Principal) {
    this.assertCustomerScope(customerId, actor);
    const profile = await this.prisma.customerProfile.findFirst({
      where: { id: userId, tenantId: customerId, user: { isDeleted: false } },
      select: {
        id: true,
        identityUserId: true,
        tenantId: true,
        firstName: true,
        lastName: true,
        middleName: true,
        jobPost: true,
        dateOfBirthDay: true,
        userAvatarFileId: true,
        email: true,
        country: true,
        city: true,
        street: true,
        note: true,
        extraProperties: true,
        creationTime: true,
        creatorId: true,
        lastModificationTime: true,
        lastModifierId: true,
        organization: { select: { displayName: true } },
        user: {
          select: {
            userName: true,
            phoneNumber: true,
            isActive: true,
            presence: { select: { lastActivityAt: true } },
          },
        },
      },
    });
    if (!profile) throw new NotFoundException('Пользователь клиента не найден.');
    const lastSeenAt = profile.user.presence?.lastActivityAt ?? null;
    const isOnline = Boolean(
      lastSeenAt && lastSeenAt.getTime() >= Date.now() - 5 * 60_000,
    );
    return {
      id: profile.id,
      identityUserId: profile.identityUserId,
      tenantId: profile.tenantId,
      firstName: profile.firstName,
      lastName: profile.lastName,
      middleName: profile.middleName,
      jobPost: profile.jobPost,
      dateOfBirthDay: profile.dateOfBirthDay,
      userAvatarFileId: profile.userAvatarFileId,
      email: profile.email,
      userName: profile.user.userName,
      phoneNumber: profile.user.phoneNumber,
      phoneNumbers: customerUserPhoneNumbers(
        parseCustomerUserExtraProperties(profile.extraProperties) ?? {},
        profile.user.phoneNumber,
      ),
      isActive: profile.user.isActive,
      isOnline,
      lastSeenAt,
      country: profile.country,
      city: profile.city,
      street: profile.street,
      note: profile.note,
      tenantProfileDisplayName: profile.organization?.displayName ?? null,
      inn: null,
      kpp: null,
      site: null,
      creationTime: profile.creationTime,
      creatorId: profile.creatorId,
      lastModificationTime: profile.lastModificationTime,
      lastModifierId: profile.lastModifierId,
    };
  }

  async getUserRatings(customerId: string, userId: string, actor: Principal) {
    this.assertCustomerScope(customerId, actor);
    const profile = await this.prisma.customerProfile.findFirst({
      where: {
        id: userId,
        tenantId: customerId,
        user: { is: { isDeleted: false } },
      },
      select: { id: true },
    });
    if (!profile) throw new NotFoundException('Пользователь клиента не найден.');

    const ratings = await this.prisma.customerUserRatings.findMany({
      where: { customerUserProfileId: profile.id },
      include: { rater: { select: { name: true, surname: true } } },
      orderBy: { creationTime: 'desc' },
    });
    const total = ratings.reduce((sum, item) => sum + item.rating, 0);
    const myRating = ratings.find((item) => item.raterUserId === actor.id);
    return {
      average: ratings.length ? total / ratings.length : null,
      count: ratings.length,
      myRating: myRating ? { rating: myRating.rating, comment: myRating.comment } : null,
      items: ratings.map((item) => ({
        id: item.id,
        rating: item.rating,
        comment: item.comment,
        creationTime: item.creationTime,
        raterName:
          [item.rater.surname, item.rater.name]
            .filter((value) => typeof value === 'string' && value.trim())
            .join(' ') || 'Сотрудник',
      })),
    };
  }

  async rateUser(
    customerId: string,
    userId: string,
    input: CustomerUserRatingDto,
    actor: Principal,
  ) {
    this.assertCustomerScope(customerId, actor);
    const profile = await this.prisma.customerProfile.findFirst({
      where: {
        id: userId,
        tenantId: customerId,
        user: { is: { isDeleted: false } },
      },
      select: { id: true, identityUserId: true },
    });
    if (!profile) throw new NotFoundException('Пользователь клиента не найден.');
    if (profile.identityUserId === actor.id) {
      throw new ForbiddenException('Нельзя оценить собственный профиль.');
    }

    const now = new Date();
    await this.prisma.customerUserRatings.upsert({
      where: {
        customerUserProfileId_raterUserId: {
          customerUserProfileId: profile.id,
          raterUserId: actor.id,
        },
      },
      create: {
        id: randomUUID(),
        customerUserProfileId: profile.id,
        raterUserId: actor.id,
        rating: input.rating,
        comment: input.comment.trim(),
        creationTime: now,
      },
      update: {
        rating: input.rating,
        comment: input.comment.trim(),
        lastModificationTime: now,
      },
    });
    return this.getUserRatings(customerId, userId, actor);
  }

  async createUserEvent(
    customerId: string,
    userId: string,
    input: CreateEventDto,
    actor: Principal,
  ) {
    this.assertCustomerScope(customerId, actor);
    const profile = await this.prisma.customerProfile.findFirst({
      where: {
        id: userId,
        tenantId: customerId,
        user: { is: { isDeleted: false } },
      },
      select: { id: true },
    });
    if (!profile) throw new NotFoundException('Пользователь клиента не найден.');

    const eventDate = input.date ?? input.eventDate;
    if (!eventDate || !Number.isFinite(new Date(eventDate).getTime())) {
      throw new BadRequestException('Укажите корректную дату события.');
    }
    if (input.tenantId && input.tenantId !== customerId) {
      throw new BadRequestException('Организация события не совпадает с профилем.');
    }

    return this.prisma.events.create({
      data: {
        id: randomUUID(),
        title: input.title,
        description: input.description ?? null,
        eventType: input.type ?? input.eventType ?? 0,
        tenantId: customerId,
        eventDate: new Date(eventDate),
        extraProperties: JSON.stringify(input.extraProperties ?? {}),
        creationTime: new Date(),
        creatorId: actor.id,
        isDeleted: false,
        ticketId: null,
      },
    });
  }

  async customerUserAvatar(customerId: string, userId: string, actor: Principal) {
    this.assertCustomerScope(customerId, actor);
    const profile = await this.prisma.customerProfile.findFirst({
      where: {
        id: userId,
        tenantId: customerId,
        user: { is: { isDeleted: false } },
      },
      select: { userAvatarFileId: true, tenantId: true },
    });
    if (!profile) throw new NotFoundException('Пользователь клиента не найден.');
    if (!profile.userAvatarFileId) return null;
    const file = await this.prisma.uploadedFiles.findUnique({
      where: { id: profile.userAvatarFileId },
      select: { id: true, contentType: true },
    });
    if (!file) return null;
    return {
      stream: await getObject('public', profile.tenantId, file.id),
      contentType: file.contentType || 'image/jpeg',
    };
  }

  async uploadCustomerUserAvatar(
    customerId: string,
    userId: string,
    file: CustomerAvatarUpload,
    actor: Principal,
  ) {
    this.assertCustomerScope(customerId, actor);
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

    const fileId = randomUUID();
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
    try {
      await putObject('public', customerId, fileId, file.buffer, contentType);
      await this.prisma.transaction(async (transaction) => {
        const profiles = await transaction.$queryRawUnsafe<Record<string, unknown>[]>(
          `SELECT p."Id",p."UserAvatarFileId" FROM "CustomerUserProfiles" p
           JOIN "AbpUsers" u ON u."Id"=p."IdentityUserId"
           WHERE p."Id"=$1 AND p."TenantId"=$2 AND NOT u."IsDeleted"
           FOR UPDATE OF p`,
          userId,
          customerId,
        );
        const profile = profiles[0];
        if (!profile) throw new NotFoundException('Пользователь клиента не найден.');
        await transaction.uploadedFiles.create({
          data: {
            id: fileId,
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
        await transaction.customerProfile.update({
          where: { id: userId },
          data: {
            userAvatarFileId: fileId,
            lastModificationTime: new Date(),
            lastModifierId: actor.id,
            concurrencyStamp: randomUUID(),
          },
        });
        if (profile.UserAvatarFileId) {
          await transaction.$executeRawUnsafe(
            `INSERT INTO "NextJobs" ("Id","Kind","Payload","DedupeKey")
             VALUES ($1,'file.delete-if-unreferenced',$2::jsonb,$3)
             ON CONFLICT ("DedupeKey") DO NOTHING`,
            randomUUID(),
            JSON.stringify({
              id: profile.UserAvatarFileId,
              tenantId: customerId,
              container: 'public',
            }),
            `customer-user-avatar-replaced:${profile.UserAvatarFileId}:${fileId}`,
          );
        }
      });
    } catch (error) {
      try {
        const stored = await this.prisma.uploadedFiles.findUnique({
          where: { id: fileId },
          select: { id: true },
        });
        if (!stored) await deleteObject('public', customerId, fileId);
      } catch {
        try {
          await this.prisma.$executeRawUnsafe(
            `INSERT INTO "NextJobs" ("Id","Kind","Payload","DedupeKey")
             VALUES ($1,'file.delete-if-unreferenced',$2::jsonb,$3)
             ON CONFLICT ("DedupeKey") DO NOTHING`,
            randomUUID(),
            JSON.stringify({ id: fileId, tenantId: customerId, container: 'public' }),
            `customer-user-avatar-upload-rollback:${fileId}`,
          );
        } catch {
          // Keep the original persistence error as the request failure.
        }
      }
      throw error;
    }
    return {
      id: fileId,
      url: `/api/nest/customers/${customerId}/users/${userId}/avatar`,
    };
  }

  async uploadLegacyCustomerUserAvatar(
    userId: string,
    file: CustomerAvatarUpload,
    actor: Principal,
  ) {
    if (!file?.buffer) throw new BadRequestException('Изображение отсутствует.');
    const fileId = randomUUID();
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

    await this.prisma.transaction(async (transaction) => {
      const profile = await transaction.customerProfile.findUnique({
        where: { id: userId },
        select: { id: true },
      });
      if (!profile) throw new NotFoundException('Пользователь клиента не найден.');

      await transaction.uploadedFiles.create({
        data: {
          id: fileId,
          title: `${file.originalname} от ${uploadedAt}`,
          fileName: file.originalname,
          contentType: file.mimetype ?? null,
          sizeInBytes: BigInt(file.size ?? 0),
          creationTime: new Date(),
          creatorId: actor.id,
        },
      });
      await transaction.customerProfile.update({
        where: { id: profile.id },
        data: {
          userAvatarFileId: fileId,
          lastModificationTime: new Date(),
          lastModifierId: actor.id,
          concurrencyStamp: randomUUID(),
        },
      });

      // The old application method disabled the tenant data filter but left
      // CurrentTenant unchanged, so the blob key belongs to the caller tenant.
      await putObject(
        'public',
        actor.tenantId,
        fileId,
        file.buffer,
        file.mimetype ?? 'application/octet-stream',
      );
    });
  }

  async customerUserAvatarByIdentityId(identityUserId: string, actor: Principal) {
    if (actor.tenantId !== null)
      throw new NotFoundException('Пользователь клиента не найден.');
    const profile = await this.prisma.customerProfile.findFirst({
      where: { identityUserId, user: { isDeleted: false } },
      select: { id: true, tenantId: true },
    });
    if (!profile?.tenantId)
      throw new NotFoundException('Пользователь клиента не найден.');
    return this.customerUserAvatar(profile.tenantId, profile.id, actor);
  }

  async uploadCustomerUserAvatarByIdentityId(
    identityUserId: string,
    file: CustomerAvatarUpload,
    actor: Principal,
  ) {
    if (actor.tenantId !== null)
      throw new NotFoundException('Пользователь клиента не найден.');
    const profile = await this.prisma.customerProfile.findFirst({
      where: { identityUserId, user: { isDeleted: false } },
      select: { id: true, tenantId: true },
    });
    if (!profile?.tenantId)
      throw new NotFoundException('Пользователь клиента не найден.');
    return this.uploadCustomerUserAvatar(profile.tenantId, profile.id, file, actor);
  }

  async updateUser(
    customerId: string,
    userId: string,
    input: CustomerUserUpdateDto,
    actor: Principal,
  ) {
    // CustomerUserProfilesAppService.UpdateAsync disables the tenant filter
    // and addresses the profile by its global ID. Keep the route segment for
    // compatibility with the new page, but preserve the legacy lookup scope.
    void customerId;
    return this.prisma.transaction(async (transaction) => {
      const profile = await transaction.customerProfile.findFirst({
        where: { id: userId, user: { isDeleted: false } },
        select: { id: true, identityUserId: true, extraProperties: true },
      });
      if (!profile) throw new NotFoundException('Пользователь клиента не найден.');
      const now = new Date();
      const profileData: Prisma.CustomerProfileUpdateInput = {
        lastModificationTime: now,
        lastModifierId: actor.id,
        concurrencyStamp: randomUUID(),
      };
      profileData.firstName = input.firstName ?? '';
      profileData.lastName = input.lastName ?? '';
      profileData.middleName = input.middleName ?? null;
      profileData.jobPost = input.jobPost ?? null;
      profileData.country = input.country ?? null;
      profileData.city = input.city ?? null;
      profileData.street = input.street ?? null;
      profileData.note = input.note ?? null;
      profileData.dateOfBirthDay = input.dateOfBirthDay
        ? new Date(input.dateOfBirthDay)
        : null;
      if (input.email) profileData.email = input.email;
      const phoneNumbers =
        input.phoneNumbers === undefined
          ? null
          : normalizeCustomerUserPhoneNumbers(input.phoneNumbers);
      const extraProperties = parseCustomerUserExtraProperties(profile.extraProperties);
      if (!extraProperties && phoneNumbers !== null) {
        throw new ConflictException(
          'Дополнительные данные профиля повреждены; телефоны не сохранены.',
        );
      }
      // Old clients have no phoneNumbers property. Their update replaces the
      // single Identity phone (including clearing it when omitted), so discard
      // any Figma-only list rather than returning stale numbers on the next GET.
      if (extraProperties) {
        profileData.extraProperties = serializeCustomerUserExtraProperties(
          withCustomerUserPhoneNumbers(extraProperties, phoneNumbers ?? []),
        );
      }
      await transaction.customerProfile.update({
        where: { id: profile.id },
        data: profileData,
      });
      await transaction.user.update({
        where: { id: profile.identityUserId },
        data: {
          phoneNumber:
            phoneNumbers === null
              ? (input.phoneNumber ?? null)
              : (phoneNumbers[0] ?? null),
          // CustomerUserProfilesAppService.UpdateAsync always calls
          // IdentityUser.SetPhoneNumber(phoneNumber, confirmed: false).
          phoneNumberConfirmed: false,
          lastModificationTime: now,
          lastModifierId: actor.id,
          concurrencyStamp: randomUUID(),
          entityVersion: { increment: 1 },
        },
      });
      return { success: true };
    });
  }

  async deleteUser(customerId: string, userId: string, actor: Principal) {
    // The legacy application service receives only a profile ID and disables
    // the multi-tenant filter; keep the customer route segment for compatibility.
    void customerId;
    return this.prisma.transaction(async (transaction) => {
      const profile = await transaction.customerProfile.findFirst({
        where: { id: userId },
        select: { id: true, identityUserId: true },
      });
      if (!profile) throw new NotFoundException('Пользователь клиента не найден.');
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
      const now = new Date();
      await transaction.user.update({
        where: { id: profile.identityUserId },
        data: {
          isDeleted: true,
          deletionTime: now,
          deleterId: actor.id,
          concurrencyStamp: randomUUID(),
          lastModificationTime: now,
          lastModifierId: actor.id,
          entityVersion: { increment: 1 },
        },
      });
      return { success: true };
    });
  }

  async tickets(
    id: string,
    query: CustomerTicketsQueryDto,
    actor: Principal,
  ): Promise<CustomerTicketsResponse> {
    this.assertCustomerScope(id, actor);
    if (query.tenantId && query.tenantId !== id) {
      throw new NotFoundException('Клиент не найден.');
    }
    const customer = await this.prisma.organization.findFirst({
      where: { id, isDeleted: false },
      select: { id: true, shortName: true },
    });
    if (!customer) {
      throw new NotFoundException('Клиент не найден.');
    }

    const conditions: Prisma.TicketsWhereInput[] = [];
    if (actor.tenantId) {
      conditions.push({
        OR: [
          { ticketStatuses: { is: { isPublic: true, name: { not: 'Draft' } } } },
          { creatorId: actor.id },
        ],
      });
    }
    const search = query.searchStr?.trim();
    if (search) {
      const candidateId = /^\d{1,19}$/.test(search) ? BigInt(search) : undefined;
      const byId =
        candidateId !== undefined && candidateId <= 9223372036854775807n
          ? candidateId
          : undefined;
      conditions.push({
        OR: [
          { subject: { contains: search, mode: 'insensitive' } },
          {
            tenantProfiles: {
              is: { shortName: { contains: search, mode: 'insensitive' } },
            },
          },
          ...(byId === undefined ? [] : [{ id: byId }]),
        ],
      });
    }
    if (query.identityUserId) conditions.push({ creatorId: query.identityUserId });
    if (query.responsibleId) conditions.push({ responsibleId: query.responsibleId });
    if (query.ticketStatusId) conditions.push({ ticketStatusId: query.ticketStatusId });
    if (query.managerId) {
      conditions.push({
        tenantProfiles: {
          is: {
            OR: [
              { responsibleManagerId: query.managerId },
              { tenantProfileManagers: { some: { managerId: query.managerId } } },
            ],
          },
        },
      });
    }

    const creatorSearch = query.searchCreatorFullName?.trim();
    if (creatorSearch) {
      const split = creatorSearch.replace(/\./g, '').split(' ').filter(Boolean);
      const firstPart = split[0];
      const lastPart = split.at(-1);
      conditions.push({
        user: {
          is: {
            OR: [
              { surname: { contains: creatorSearch, mode: 'insensitive' } },
              { name: { contains: creatorSearch, mode: 'insensitive' } },
              ...(firstPart && lastPart && split.length > 1
                ? [
                    {
                      AND: [
                        { name: { contains: lastPart, mode: 'insensitive' as const } },
                        {
                          surname: { contains: firstPart, mode: 'insensitive' as const },
                        },
                      ],
                    },
                  ]
                : []),
            ],
          },
        },
      });
    }
    const responsibleSearch = query.searchResponsibleFullName?.trim().replace(/\./g, '');
    if (responsibleSearch) {
      conditions.push({
        employeeProfiles: {
          is: { lastName: { contains: responsibleSearch, mode: 'insensitive' } },
        },
      });
    }

    const searchUuid = (value: string | undefined, field: string) => {
      if (!value?.trim()) return undefined;
      if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) {
        throw new BadRequestException(`${field} должен быть UUID.`);
      }
      return value;
    };
    const searchSubject = query.searchSubject?.trim();
    const searchCustomerLongName = query.searchCustomerLongName?.trim();
    const searchCreationTime = query.searchCreationTime?.trim();
    const searchTicketId = query.searchTicketId?.trim();
    const searchTicketTypeId = searchUuid(query.searchTicketTypeId, 'searchTicketTypeId');
    const searchTagId = searchUuid(query.searchTagId, 'searchTagId');
    const searchTicketSectionId = searchUuid(
      query.searchTicketSectionId,
      'searchTicketSectionId',
    );
    const searchDueDate = query.searchDueDate?.trim();
    const searchStatus = query.searchTicketStatusId?.trim();
    if (!creatorSearch && searchSubject) {
      conditions.push({ subject: { contains: searchSubject, mode: 'insensitive' } });
    } else if (!creatorSearch && searchCustomerLongName) {
      conditions.push({
        tenantProfiles: {
          is: { longName: { contains: searchCustomerLongName, mode: 'insensitive' } },
        },
      });
    } else if (!creatorSearch && searchCreationTime) {
      const parsed = new Date(searchCreationTime);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('Некорректная дата создания заявки.');
      }
      conditions.push({ creationTime: { gte: parsed } });
    } else if (!creatorSearch && searchTicketId) {
      if (
        !/^\d{1,19}$/.test(searchTicketId) ||
        BigInt(searchTicketId) > 9223372036854775807n
      ) {
        throw new BadRequestException('Некорректный номер заявки.');
      }
      conditions.push({ id: BigInt(searchTicketId) });
    } else if (!creatorSearch && searchTicketTypeId) {
      conditions.push({ ticketTypeId: searchTicketTypeId });
    } else if (!creatorSearch && searchTagId) {
      conditions.push({ ticketTags: { some: { tagId: searchTagId } } });
    } else if (!creatorSearch && searchTicketSectionId) {
      conditions.push({ ticketSectionId: searchTicketSectionId });
    } else if (!creatorSearch && searchDueDate) {
      const parsed = new Date(searchDueDate);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('Некорректная дата срока заявки.');
      }
      conditions.push({ dueDate: { gte: parsed } });
    } else if (!creatorSearch && searchStatus) {
      if (searchStatus.toLowerCase() === 'infavorite') {
        const employee = await this.prisma.employeeProfile.findFirst({
          where: { identityUserId: actor.id },
          select: { id: true },
        });
        conditions.push({
          ticketSpecialistFavorites: {
            some: { specialistId: employee?.id ?? actor.id },
          },
        });
      } else {
        const statusId = searchUuid(searchStatus, 'searchTicketStatusId')!;
        const employee = await this.prisma.employeeProfile.findFirst({
          where: { identityUserId: statusId },
          select: { id: true },
        });
        if (employee) conditions.push({ responsibleId: employee.id });
        else conditions.push({ ticketStatusId: statusId });
      }
    }
    if (query.servicePackageId) {
      conditions.push({
        contracts: {
          is: {
            contractServicePackages: {
              some: { servicePackageId: query.servicePackageId },
            },
          },
        },
      });
    }
    const where: Prisma.TicketsWhereInput = {
      tenantId: id,
      isDeleted: false,
      ...(conditions.length ? { AND: conditions } : {}),
    };

    const direction = query.sorting?.trim().split(/\s+/).at(-1)?.toLowerCase();
    if (direction && direction !== 'asc' && direction !== 'desc') {
      throw new BadRequestException('Параметр sorting содержит неизвестное поле.');
    }
    const field = query.sorting?.trim().split(/\s+/)[0];
    const order: Prisma.TicketsOrderByWithRelationInput = !field
      ? { creationTime: 'desc' }
      : (() => {
          const dir = direction as 'asc' | 'desc';
          const fields: Record<string, Prisma.TicketsOrderByWithRelationInput> = {
            id: { id: dir },
            code: { id: dir },
            subject: { subject: dir },
            creationTime: { creationTime: dir },
            lastModificationTime: { lastModificationTime: dir },
            dueDate: { dueDate: dir },
            ticketStatusDisplayName: { ticketStatuses: { name: dir } },
            ticketTypeName: { ticketTypes: { name: dir } },
            ticketSectionName: { ticketSections: { name: dir } },
            customerShortName: { tenantProfiles: { shortName: dir } },
            responsibleFullName: { employeeProfiles: { lastName: dir } },
            responsibleLastName: { employeeProfiles: { lastName: dir } },
            creatorFullName: { user: { surname: dir } },
          };
          const sortable = field[0]?.toLowerCase() + field.slice(1);
          const value = fields[sortable];
          if (!value) {
            throw new BadRequestException('Параметр sorting содержит неизвестное поле.');
          }
          return value;
        })();
    const take = query.maxResultCount === 0 ? 10 : query.maxResultCount;
    const [totalCount, rows] = await this.prisma.$transaction([
      this.prisma.tickets.count({ where }),
      this.prisma.tickets.findMany({
        where,
        orderBy: order,
        skip: query.skipCount,
        take,
        select: {
          id: true,
          subject: true,
          creationTime: true,
          lastModificationTime: true,
          dueDate: true,
          tenantId: true,
          ticketHistory: ticketClosureHistory,
          readByClientDate: true,
          readBySpecialistDate: true,
          servicePackages: true,
          ticketStatuses: { select: { name: true, displayName: true, style: true } },
          ticketTypes: { select: { name: true } },
          ticketSections: { select: { name: true } },
          tenantProfiles: { select: { shortName: true } },
          employeeProfiles: {
            select: { firstName: true, lastName: true, middleName: true },
          },
          user: { select: { name: true, surname: true } },
          ticketTags: {
            orderBy: { tagId: 'asc' },
            take: 1,
            select: { tags: { select: { name: true } } },
          },
          contracts: {
            select: {
              contractServicePackages: {
                select: { servicePackages: { select: { name: true, style: true } } },
              },
            },
          },
        },
      }),
    ]);

    return {
      totalCount,
      items: rows.map((ticket) => {
        const responsible = ticket.employeeProfiles;
        const creator = ticket.user;
        const tagName = ticket.ticketTags[0]?.tags.name ?? '';
        const servicePackage =
          ticket.contracts?.contractServicePackages[0]?.servicePackages;
        const responsibleName = responsible
          ? [responsible.lastName, responsible.firstName, responsible.middleName]
              .filter(Boolean)
              .join(' ')
          : '';
        const creatorName = [creator?.surname, creator?.name].filter(Boolean).join(' ');
        return {
          id: ticket.id.toString(),
          code: `KB-${ticket.id}`,
          subject: ticket.subject,
          statusName: ticket.ticketStatuses.name,
          statusDisplayName: ticket.ticketStatuses.displayName,
          statusStyle: ticket.ticketStatuses.style,
          ticketStatusName: ticket.ticketStatuses.name,
          ticketStatusDisplayName: ticket.ticketStatuses.displayName,
          ticketStatusStyle: ticket.ticketStatuses.style,
          ticketTypeName: ticket.ticketTypes.name,
          ticketSectionName: ticket.ticketSections?.name ?? null,
          creatorFirstName: creator?.name ?? '',
          creatorLastName: creator?.surname ?? '',
          creatorFullName: creatorName,
          responsibleLastName: responsible?.lastName ?? '',
          responsibleFullName: responsibleName,
          customerShortName: ticket.tenantProfiles?.shortName ?? null,
          dueDate: ticket.dueDate,
          closedAt: ticketClosedAt(
            ticket.ticketStatuses.name,
            ticket.ticketHistory ?? [],
          ),
          tenantId: ticket.tenantId,
          readByClientDate: ticket.readByClientDate,
          readBySpecialistDate: ticket.readBySpecialistDate,
          lastTagName: tagName,
          servicePackageName: servicePackage?.name ?? ticket.servicePackages ?? '',
          servicePackageStyle: servicePackage?.style ?? '',
          creationTime: ticket.creationTime,
          lastModificationTime: ticket.lastModificationTime,
        };
      }),
    };
  }

  async events(
    id: string,
    query: CustomerEventsQueryDto,
  ): Promise<CustomerEventsResponse> {
    const where: Prisma.TicketHistoryWhereInput = {
      isDeleted: false,
      creationTime: {
        gt: new Date(query.startPeriod),
        lt: new Date(query.endPeriod),
      },
      tickets: { is: { tenantId: id, isDeleted: false } },
    };
    const take = query.maxResultCount === 0 ? 10 : query.maxResultCount;
    const totalCount = await this.prisma.ticketHistory.count({ where });
    const rows = await this.prisma.ticketHistory.findMany({
      where,
      orderBy: [{ creationTime: 'desc' }, { id: 'asc' }],
      skip: query.skipCount,
      take,
      select: {
        type: true,
        description: true,
        ticketId: true,
        creationTime: true,
        user: { select: { name: true, surname: true } },
        tickets: {
          select: {
            subject: true,
            responsibleId: true,
          },
        },
      },
    });

    const items = rows.map((row) => {
      let action: string;
      if (row.type === 2) {
        action = row.tickets.responsibleId
          ? `Назначает ответственного на заявку № ${row.ticketId}`
          : `Закрывает заявку № ${row.ticketId}`;
      } else if (row.type === 4) {
        action = row.description ?? '';
      } else if (row.type === 5) {
        action = `Отправляет скрытое для клиента сообщение: ${row.description ?? ''} `;
      } else {
        action = `Оставляет комментарий к заявке № ${row.ticketId}`;
      }

      return {
        creatorFirstName: row.user?.name ?? '',
        creatorLastName: row.user?.surname ?? '',
        action,
        subject: row.tickets.subject ? `“${row.tickets.subject}”` : '',
        creationTime: row.creationTime,
        url: `/tickets/details/${row.ticketId}`,
        description: row.description,
      };
    });
    return { totalCount, items };
  }

  async contracts(
    id: string,
    query: CustomerContractsQueryDto,
    actor: Principal,
  ): Promise<CustomerContractsResponse> {
    // The C# method keeps Contract's IMultiTenant filter for tenant actors and
    // disables it only for host actors. It does not load TenantProfile.
    if (actor.tenantId !== null && actor.tenantId !== id)
      return { totalCount: 0, items: [] };

    const contractStartDate = parseContractDate(
      query.searchContractStartDate,
      'searchContractStartDate',
    );
    const contractFinishDate = parseContractDate(
      query.searchContractFinishDate,
      'searchContractFinishDate',
    );
    const searchStatusId = query.searchStatusId?.trim();
    if (
      searchStatusId &&
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(searchStatusId)
    ) {
      return { totalCount: 0, items: [] };
    }
    const where: Prisma.ContractsWhereInput = {
      tenantId: id,
      isDeleted: false,
      ...(query.searchName?.trim()
        ? { name: { contains: query.searchName.trim() } }
        : {}),
      ...(contractStartDate ? { contractStartDate: { gt: contractStartDate } } : {}),
      ...(contractFinishDate ? { contractFinishDate: { lt: contractFinishDate } } : {}),
      ...(searchStatusId ? { statusId: searchStatusId } : {}),
    };

    const take = query.maxResultCount === 0 ? 10 : query.maxResultCount;
    const totalCount = await this.prisma.contracts.count({ where });
    const contracts = await this.prisma.contracts.findMany({
      where,
      orderBy: customerContractOrderBy(query.sorting),
      skip: query.skipCount,
      take,
      select: {
        id: true,
        name: true,
        contractStartDate: true,
        contractFinishDate: true,
        statusId: true,
        tenantId: true,
        servicePackagesData: true,
        contractPayer: true,
        payerOrganization: { select: { id: true, isDeleted: true } },
        creationTime: true,
        creatorId: true,
        lastModificationTime: true,
        lastModifierId: true,
        deletionTime: true,
        deleterId: true,
        isDeleted: true,
        contractStatuses: { select: { id: true, title: true, code: true } },
        tenantProfiles: { select: { shortName: true } },
        contractServicePackages: {
          select: {
            servicePackageId: true,
            servicePackages: { select: { id: true, name: true, style: true } },
          },
        },
      },
    });

    return {
      totalCount,
      items: contracts.map((contract) => ({
        id: contract.id,
        name: contract.name,
        tenantProfileShortName: contract.tenantProfiles?.shortName ?? null,
        contractStartDate: contract.contractStartDate,
        contractFinishDate: contract.contractFinishDate,
        statusId: contract.contractStatuses.id,
        statusTitle: contract.contractStatuses.title,
        statusCode: contract.contractStatuses.code,
        servicePackageName: '',
        servicePackagesData: contract.servicePackagesData,
        contractPayer: contract.contractPayer,
        payerOrganizationId:
          contract.payerOrganization?.isDeleted === false
            ? contract.payerOrganization.id
            : null,
        servicePackages: contract.contractServicePackages.map(({ servicePackages }) => ({
          id: servicePackages.id,
          name: servicePackages.name,
          style: servicePackages.style,
        })),
        constraintTypeContracts: null,
        tenantId: contract.tenantId,
        contractStatistics: null,
        creationTime: contract.creationTime,
        creatorId: contract.creatorId,
        lastModificationTime: contract.lastModificationTime,
        lastModifierId: contract.lastModifierId,
        deletionTime: contract.deletionTime,
        deleterId: contract.deleterId,
        isDeleted: contract.isDeleted,
      })),
    };
  }

  async contractStatuses(id: string, actor: Principal) {
    this.assertCustomerScope(id, actor);
    const customer = await this.prisma.organization.findFirst({
      where: { id, isDeleted: false },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Клиент не найден.');
    return this.prisma.contractStatuses.findMany({
      where: { tenantId: id },
      orderBy: [{ title: 'asc' }, { code: 'asc' }],
      select: { id: true, title: true, code: true, tenantId: true },
    });
  }

  async activeServicePackages(
    id: string,
    actor: Principal,
  ): Promise<CustomerServicePackageResponse[]> {
    // The legacy method disables IMultiTenant and does not check that the
    // TenantProfile exists; it filters contracts only by the supplied ID.
    void actor;
    const now = new Date();
    const contracts = await this.prisma.contracts.findMany({
      where: { tenantId: id, isDeleted: false, contractFinishDate: { gt: now } },
      select: {
        name: true,
        contractFinishDate: true,
        contractServicePackages: {
          select: {
            servicePackages: { select: { id: true, name: true, style: true } },
          },
        },
      },
    });
    return contracts.flatMap((contract) =>
      contract.contractServicePackages.map(({ servicePackages }) => ({
        id: servicePackages.id,
        name: servicePackages.name,
        style: servicePackages.style,
        contractName: contract.name,
        finishDate: contract.contractFinishDate,
      })),
    );
  }

  async activeContractServicePackages(
    customerId: string,
    contractId: string,
    actor: Principal,
  ): Promise<CustomerServicePackageResponse[]> {
    // Legacy GetActiveServicePackagesByContractIdAsync accepts only contractId
    // and globally looks up that contract with IMultiTenant disabled.
    void customerId;
    void actor;
    const now = new Date();
    const contract = await this.prisma.contracts.findFirst({
      where: {
        id: contractId,
        isDeleted: false,
        contractFinishDate: { gt: now },
      },
      select: {
        name: true,
        contractFinishDate: true,
        contractServicePackages: {
          select: {
            servicePackages: { select: { id: true, name: true, style: true } },
          },
        },
      },
    });
    if (!contract) return [];
    return contract.contractServicePackages.map(({ servicePackages }) => ({
      id: servicePackages.id,
      name: servicePackages.name,
      style: servicePackages.style,
      contractName: contract.name,
      finishDate: contract.contractFinishDate,
    }));
  }

  async statistics(
    id: string,
    includeCatalogs = false,
  ): Promise<CustomerMonthlyStatisticsResponse[]> {
    // The legacy statistics method disables IMultiTenant and filters only by
    // the supplied TenantId. It does not check for a TenantProfile row.
    const contracts = { is: { tenantId: id, isDeleted: false } };
    const sectionTotals =
      await this.prisma.contractTicketsByTicketSectionByMonths.groupBy({
        by: ['year', 'month', 'ticketSectionId'],
        where: { contracts },
        _sum: { count: true },
      });
    const typeTotals = await this.prisma.contractTicketsByTicketTypeByMonths.groupBy({
      by: ['year', 'month', 'ticketTypeId'],
      where: { contracts },
      _sum: { count: true },
    });
    const constraintTotals = await this.prisma.contractConstraintsByMonths.findMany({
      where: { contracts },
      select: {
        year: true,
        month: true,
        contractId: true,
        constraintTypeId: true,
        maxCount: true,
        sum: true,
      },
    });
    const sections = await this.prisma.ticketSections.findMany({
      select: { id: true, name: true },
    });
    const ticketTypes = await this.prisma.ticketTypes.findMany({
      select: { id: true, name: true },
    });
    const constraintTypes = await this.prisma.constraintTypes.findMany({
      select: { id: true, name: true },
    });

    const settings = includeCatalogs
      ? await this.prisma.contractSettings.findMany({
          where: {
            contracts: { is: { tenantId: id, isDeleted: false, isDraft: false } },
          },
          select: {
            constraintTypeId: true,
            contractId: true,
            max: true,
            contracts: { select: { contractStartDate: true, contractFinishDate: true } },
          },
        })
      : [];

    const now = new Date();
    const months: Array<{ year: number; month: number }> = [];
    for (
      let year = 2023, month = 1;
      year < now.getFullYear() ||
      (year === now.getFullYear() && month <= now.getMonth() + 1);
    ) {
      months.push({ year, month });
      month += 1;
      if (month === 13) {
        year += 1;
        month = 1;
      }
    }

    return months
      .map(({ year, month }) => {
        const sectionRows = sectionTotals
          .filter((item) => item.year === year && item.month === month)
          .map((item) => ({
            count: item._sum.count ?? 0,
            name:
              sections.find((section) => section.id === item.ticketSectionId)?.name ??
              null,
          }));
        const typeRows = typeTotals
          .filter((item) => item.year === year && item.month === month)
          .map((item) => ({
            count: item._sum.count ?? 0,
            name: ticketTypes.find((type) => type.id === item.ticketTypeId)?.name ?? '',
          }));
        if (includeCatalogs) {
          for (const section of sections) {
            if (!sectionRows.some((row) => row.name === section.name)) {
              sectionRows.push({ name: section.name, count: 0 });
            }
          }
          for (const type of ticketTypes) {
            if (!typeRows.some((row) => row.name === type.name)) {
              typeRows.push({ name: type.name, count: 0 });
            }
          }
        }
        const monthlyTotals = constraintTotals.filter(
          (item) => item.year === year && item.month === month,
        );
        const start = Date.UTC(year, month - 1, 1);
        const end = Date.UTC(year, month, 1);
        // Keep historical limits. Only fill missing contract/month pairs from settings.
        for (const setting of settings) {
          const { contractStartDate, contractFinishDate } = setting.contracts;
          if (
            contractStartDate.getTime() >= end ||
            contractFinishDate.getTime() < start
          ) {
            continue;
          }
          const { contractId, constraintTypeId } = setting;
          const recorded = monthlyTotals.some(
            (item) =>
              item.contractId === contractId &&
              item.constraintTypeId === constraintTypeId,
          );
          if (!recorded) {
            monthlyTotals.push({
              year,
              month,
              contractId,
              constraintTypeId,
              maxCount: setting.max,
              sum: 0,
            });
          }
        }
        const totalsByName = new Map<
          string | null,
          { name: string | null; sum: number; maxCount: number }
        >();
        for (const item of monthlyTotals) {
          const name =
            constraintTypes.find((type) => type.id === item.constraintTypeId)?.name ??
            null;
          const total = totalsByName.get(name) ?? { name, sum: 0, maxCount: 0 };
          total.sum += item.sum;
          total.maxCount += item.maxCount;
          totalsByName.set(name, total);
        }
        for (const { name } of constraintTypes) {
          if (!totalsByName.has(name)) {
            totalsByName.set(name, { name, maxCount: 0, sum: 0 });
          }
        }
        return {
          year,
          month,
          constraintsByMonths: Array.from(totalsByName.values()),
          ticketSectionsByMonths: sectionRows,
          ticketTypesByMonths: typeRows,
        };
      })
      .sort((left, right) => right.year - left.year || right.month - left.month);
  }

  async contractConstraintStatistics(
    contractId: string,
  ): Promise<CustomerContractStatisticsResponse[]> {
    // GetStatisticsConstraintByContractIdAsync accepts only contractId,
    // applies no tenant/company/contract-status filter, and returns [] when
    // the aggregate repository has no matching rows.
    const totals = await this.prisma.contractConstraintsByMonths.groupBy({
      by: ['year', 'month', 'constraintTypeId', 'maxCount'],
      where: { contractId },
      _sum: { sum: true },
    });
    const types = await this.prisma.constraintTypes.findMany({
      select: { id: true, name: true },
    });
    const months = new Map<number, CustomerContractStatisticsResponse>();
    for (const total of totals) {
      const monthKey = total.year * 100 + total.month;
      let item = months.get(monthKey);
      if (!item) {
        item = { year: total.year, month: total.month, constraintsByMonths: [] };
        months.set(monthKey, item);
      }
      item.constraintsByMonths.push({
        maxCount: total.maxCount,
        sum: total._sum.sum ?? 0,
        name: types.find((type) => type.id === total.constraintTypeId)?.name ?? null,
      });
    }
    return [...months.values()].sort(
      (left, right) => right.year - left.year || right.month - left.month,
    );
  }

  async update(
    id: string,
    input: UpdateCustomerDto,
    actor: Principal,
  ): Promise<CustomerResponse> {
    // TenantProfile does not implement IMultiTenant; legacy UpdateAsync uses
    // the repository's global ID lookup and relies on CustomerManagement.Edit.
    return this.prisma.transaction(async (transaction) => {
      const current = await transaction.organization.findFirst({
        where: { id, isDeleted: false },
        select: { id: true },
      });
      if (!current) {
        throw new NotFoundException('Клиент не найден.');
      }

      if (input.regionId) {
        const region = await transaction.regions.findUnique({
          where: { id: input.regionId },
          select: { id: true },
        });
        if (!region) {
          throw new BadRequestException('Регион не найден.');
        }
      }
      if (input.responsibleManagerId) {
        const manager = await transaction.employeeProfile.findUnique({
          where: { id: input.responsibleManagerId },
          select: { id: true },
        });
        if (!manager) {
          throw new BadRequestException('Ответственный сотрудник не найден.');
        }
      }

      const data: Prisma.OrganizationUpdateInput = {
        shortName: input.shortName,
        longName: input.longName,
        address: input.address ?? null,
        displayName: input.displayName ?? null,
        siteUrl: input.siteUrl ?? null,
        description: input.description ?? null,
        innNumber: input.innNumber ?? null,
        kppNumber: input.kppNumber ?? null,
        commentNotes: input.commentNotes ?? null,
        email: input.email ?? null,
        phoneNumber: input.phoneNumber ?? null,
        regions: input.regionId
          ? { connect: { id: input.regionId } }
          : { disconnect: true },
        employeeProfiles: input.responsibleManagerId
          ? { connect: { id: input.responsibleManagerId } }
          : { disconnect: true },
        isActive: input.isActive ?? false,
        concurrencyStamp: randomUUID(),
        lastModificationTime: new Date(),
        lastModifierId: actor.id,
      };

      const updated = await transaction.organization.update({
        where: { id },
        data,
        select: customerSelect,
      });
      return customerResponse(updated);
    });
  }

  async editor(id: string, actor: Principal) {
    this.assertCustomerScope(id, actor);
    const customer = await this.prisma.organization.findFirst({
      where: { id, isDeleted: false },
      select: {
        shortName: true,
        longName: true,
        displayName: true,
        innNumber: true,
        kppNumber: true,
        description: true,
        phoneNumber: true,
        email: true,
        siteUrl: true,
        regionId: true,
        address: true,
        commentNotes: true,
        responsibleManagerId: true,
        extraProperties: true,
        contactProfile: {
          select: {
            firstName: true,
            lastName: true,
            middleName: true,
            jobPost: true,
            email: true,
            dateOfBirthDay: true,
            user: { select: { userName: true, phoneNumber: true, isDeleted: true } },
          },
        },
      },
    });
    if (!customer) throw new NotFoundException('Клиент не найден.');

    const meta = customerUiMeta(customer.extraProperties);
    const subordinateIds = Array.isArray(meta.subordinateIds)
      ? meta.subordinateIds.filter((id): id is string => typeof id === 'string')
      : [];
    const subordinateOptions = subordinateIds.length
      ? await this.prisma.organization.findMany({
          where: { id: { in: subordinateIds }, isDeleted: false },
          select: { id: true, shortName: true, longName: true },
        })
      : [];
    const contact =
      customer.contactProfile && !customer.contactProfile.user.isDeleted
        ? customer.contactProfile
        : null;

    return {
      company: {
        LongName: customer.longName ?? '',
        ShortName: customer.shortName ?? '',
        DisplayName: customer.displayName ?? customer.shortName ?? '',
        INNNumber: customer.innNumber ?? '',
        KPPNumber: customer.kppNumber ?? '',
        Description: customer.description ?? '',
        PhoneNumber: customer.phoneNumber ?? '',
        Email: customer.email ?? '',
        SiteUrl: customer.siteUrl ?? '',
        RegionId: customer.regionId,
        Address: customer.address ?? '',
        CommentNotes: customer.commentNotes ?? '',
      },
      responsibleManagerId: customer.responsibleManagerId,
      meta: {
        organizationType: meta.organizationType ?? 'administration',
        networkEdition: meta.networkEdition ?? '',
        subordinateIds: Array.isArray(meta.subordinateIds) ? meta.subordinateIds : [],
        bitrixUrl: meta.bitrixUrl ?? '',
      },
      subordinateOptions,
      contact: contact
        ? {
            fullName: [contact.lastName, contact.firstName, contact.middleName]
              .filter(Boolean)
              .join(' '),
            jobPost: contact.jobPost ?? '',
            email: contact.email ?? '',
            phone: contact.user.phoneNumber ?? '',
            birthday: contact.dateOfBirthDay?.toISOString().slice(0, 10) ?? null,
            userName: contact.user.userName,
            password: '',
          }
        : null,
    };
  }

  async saveEditor(
    id: string | undefined,
    input: CustomerEditorDto,
    actor: Principal,
    culture: RequestCulture = 'ru',
  ) {
    if (id) this.assertCustomerScope(id, actor);
    else if (actor.tenantId !== null) throw new ForbiddenException();
    else {
      const contact = input.contact;
      if (!contact) {
        throw new BadRequestException('Для создания клиента необходимо контактное лицо.');
      }
      if (
        !contact.fullName.trim() ||
        !contact.jobPost.trim() ||
        !contact.userName.trim()
      ) {
        throw new BadRequestException(
          'Заполните ФИО, должность и логин контактного лица.',
        );
      }
      if (contact.email === contact.password) {
        throw new BadRequestException('E-mail и пароль не должны совпадать.');
      }
      if (contact.password.length > 128) {
        throw new BadRequestException(
          'Пароль контактного лица не должен превышать 128 символов.',
        );
      }
    }

    return this.prisma.transaction(async (transaction) => {
      const now = new Date();
      let customerId = id;
      let currentExtra: string | null = null;
      let currentContactId: string | null = null;
      let currentResponsibleManagerId: string | null = null;

      if (id) {
        const current = await transaction.organization.findFirst({
          where: { id, isDeleted: false },
          select: {
            id: true,
            extraProperties: true,
            contactUserProfileId: true,
            responsibleManagerId: true,
          },
        });
        if (!current) throw new NotFoundException('Клиент не найден.');
        currentExtra = current.extraProperties;
        currentContactId = current.contactUserProfileId;
        currentResponsibleManagerId = current.responsibleManagerId;
      } else {
        if (input.contact && !actor.permissions.includes('UserManagement.Create')) {
          throw new ForbiddenException(
            'Недостаточно прав для создания контактного пользователя.',
          );
        }
        if (input.contact && input.contact.password.length < 8) {
          throw new BadRequestException(
            'Для нового контактного лица укажите пароль от 8 символов.',
          );
        }
        const company = input.company;
        const innNumber = company.INNNumber?.trim();
        const kppNumber = company.KPPNumber?.trim() || null;
        if (innNumber) {
          await lockResource(transaction, `customer:${innNumber}:${kppNumber ?? ''}`);
          const duplicate = await transaction.organization.findFirst({
            where: { innNumber, kppNumber, isDeleted: false },
            select: { id: true },
          });
          if (duplicate) {
            throw new BadRequestException(
              'Клиент с таким ИНН и КПП уже зарегистрирован.',
            );
          }
        }
        const regionId = company.RegionId || null;
        if (
          regionId &&
          !(await transaction.regions.findUnique({
            where: { id: regionId },
            select: { id: true },
          }))
        ) {
          throw new BadRequestException('Регион не найден.');
        }
        if (
          input.responsibleManagerId &&
          !(await transaction.employeeProfile.findFirst({
            where: {
              id: input.responsibleManagerId,
              user: { isActive: true, isDeleted: false },
            },
            select: { id: true },
          }))
        )
          throw new BadRequestException('Ответственный сотрудник не найден.');

        const tenantId = randomUUID();
        const tenantName = randomUUID();
        customerId = tenantId;
        await transaction.tenant.create({
          data: {
            id: tenantId,
            name: tenantName,
            creationTime: now,
            creatorId: actor.id,
            extraProperties: '{}',
            concurrencyStamp: randomUUID(),
            isDeleted: false,
          },
        });
        await transaction.organization.create({
          data: {
            id: tenantId,
            shortName: company.ShortName,
            longName: company.LongName,
            address: company.Address ?? '',
            displayName: company.DisplayName?.trim()
              ? company.DisplayName
              : company.ShortName,
            siteUrl: company.SiteUrl || null,
            description: company.Description || null,
            innNumber: innNumber || null,
            kppNumber,
            commentNotes: company.CommentNotes || null,
            email: company.Email || null,
            phoneNumber: company.PhoneNumber || null,
            isActive: true,
            regionId,
            responsibleManagerId: input.responsibleManagerId || null,
            extraProperties: JSON.stringify({ NextCustomerUi: input.meta }),
            concurrencyStamp: randomUUID(),
            creationTime: now,
            creatorId: actor.id,
            isDeleted: false,
          },
        });
        for (const status of contractStatusTitles(culture)) {
          await transaction.contractStatuses.create({
            data: { id: randomUUID(), tenantId, code: status.code, title: status.title },
          });
        }
        if (!input.contact) await this.auth.ensureClientRole(transaction, tenantId);
        await transaction.$executeRaw`
          INSERT INTO public."NextJobs" ("Id", "Kind", "Payload", "DedupeKey")
          VALUES (${randomUUID()}::uuid, 'tenant.created', ${JSON.stringify({ id: tenantId, name: tenantName })}::jsonb, ${`tenant.created:${tenantId}`})
          ON CONFLICT ("DedupeKey") DO NOTHING
        `;
      }

      const tenantId = customerId!;
      const company = input.company;
      if (
        company.RegionId &&
        !(await transaction.regions.findUnique({
          where: { id: company.RegionId },
          select: { id: true },
        }))
      ) {
        throw new BadRequestException('Регион не найден.');
      }
      if (
        input.responsibleManagerId &&
        !(await transaction.employeeProfile.findFirst({
          where: {
            id: input.responsibleManagerId,
            user: { isActive: true, isDeleted: false },
          },
          select: { id: true },
        }))
      )
        throw new BadRequestException('Ответственный сотрудник не найден.');
      if (input.meta.subordinateIds.includes(tenantId)) {
        throw new BadRequestException(
          'Организация не может быть подведомственной самой себе.',
        );
      }
      if (input.meta.subordinateIds.length) {
        const subordinates = await transaction.organization.findMany({
          where: { id: { in: input.meta.subordinateIds }, isDeleted: false },
          select: { id: true },
        });
        if (subordinates.length !== new Set(input.meta.subordinateIds).size) {
          throw new BadRequestException('Проверьте подведомственные организации.');
        }
      }

      let contactId = currentContactId;
      if (!input.contact) {
        contactId = null;
      } else {
        const contact = input.contact;
        const { lastName, firstName, middleName } = splitFullName(contact.fullName);
        const profile = currentContactId
          ? await transaction.customerProfile.findFirst({
              where: { id: currentContactId, tenantId },
              select: { id: true, identityUserId: true },
            })
          : null;

        const contactPermission = profile
          ? 'UserManagement.Edit'
          : 'UserManagement.Create';
        if (!actor.permissions.includes(contactPermission)) {
          throw new ForbiddenException(
            'Недостаточно прав для изменения контактного пользователя.',
          );
        }

        if (profile) {
          const user = await transaction.user.findFirst({
            where: { id: profile.identityUserId, tenantId, isDeleted: false },
            select: { id: true, userName: true },
          });
          if (!user) throw new NotFoundException('Контактное лицо не найдено.');
          if (user.userName !== contact.userName) {
            await lockResource(
              transaction,
              `identity:${tenantId}:${contact.userName.toUpperCase()}`,
            );
            const duplicate = await transaction.user.findFirst({
              where: {
                tenantId,
                normalizedUserName: contact.userName.toUpperCase(),
                id: { not: user.id },
                isDeleted: false,
              },
              select: { id: true },
            });
            if (duplicate) throw new ConflictException('Логин уже используется.');
          }
          const userData: Prisma.UserUpdateInput = {
            userName: contact.userName,
            normalizedUserName: contact.userName.toUpperCase(),
            email: contact.email,
            normalizedEmail: contact.email.toUpperCase(),
            name: firstName,
            surname: lastName,
            phoneNumber: contact.phone || null,
            securityStamp: user.userName === contact.userName ? undefined : randomUUID(),
            concurrencyStamp: randomUUID(),
            lastModificationTime: now,
            lastModifierId: actor.id,
            entityVersion: { increment: 1 },
          };
          if (contact.password) {
            await this.identitySettings.validatePassword(
              contact.password,
              tenantId,
              transaction,
            );
            userData.passwordHash = await hashPassword(contact.password);
            userData.securityStamp = randomUUID();
            userData.lastPasswordChangeTime = now;
          }
          await transaction.user.update({ where: { id: user.id }, data: userData });
          await transaction.customerProfile.update({
            where: { id: profile.id },
            data: {
              firstName,
              lastName,
              middleName,
              jobPost: contact.jobPost,
              email: contact.email,
              dateOfBirthDay: contact.birthday
                ? new Date(`${contact.birthday}T12:00:00Z`)
                : null,
              lastModificationTime: now,
              lastModifierId: actor.id,
              concurrencyStamp: randomUUID(),
            },
          });
          if (contact.password || user.userName !== contact.userName) {
            await transaction.authSession.updateMany({
              where: { userId: user.id, revokedAt: null },
              data: { revokedAt: now },
            });
            await transaction.$executeRaw`DELETE FROM public."NextSessions" WHERE "UserId" = ${user.id}::uuid`;
          }
          contactId = profile.id;
        } else {
          if (contact.password.length < 8) {
            throw new BadRequestException(
              'Для нового контактного лица укажите пароль от 8 символов.',
            );
          }
          const created = await this.auth.registerInTransaction(
            transaction,
            Object.assign(new RegisterDto(), {
              tenantId,
              login: contact.userName,
              password: contact.password,
              email: contact.email,
              firstName,
              lastName,
              middleName,
              phoneNumber: contact.phone || undefined,
              jobPost: contact.jobPost,
              dateOfBirthDay: contact.birthday || undefined,
            }),
            actor,
          );
          await transaction.user.update({
            where: { id: created.id },
            data: { email: contact.email, normalizedEmail: contact.email.toUpperCase() },
          });
          contactId = created.id;
        }
      }

      const oldExtra = (() => {
        try {
          const parsed: unknown = JSON.parse(currentExtra || '{}');
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : {};
        } catch {
          return {};
        }
      })();
      if (id) {
        const managerRole = await transaction.role.findFirst({
          where: { name: 'Ответственный менеджер', tenantId: null },
          select: { id: true },
        });
        if (input.responsibleManagerId && !managerRole) {
          throw new ConflictException('Не найдена роль «Ответственный менеджер».');
        }

        if (currentResponsibleManagerId && managerRole) {
          const previousManager = await transaction.employeeProfile.findUnique({
            where: { id: currentResponsibleManagerId },
            select: { identityUserId: true },
          });
          const assignedCompanyCount = await transaction.organization.count({
            where: {
              responsibleManagerId: currentResponsibleManagerId,
              isDeleted: false,
            },
          });

          if (previousManager && assignedCompanyCount <= 1) {
            await transaction.userRole.deleteMany({
              where: {
                userId: previousManager.identityUserId,
                roleId: managerRole.id,
              },
            });
          }
        }

        if (input.responsibleManagerId && managerRole) {
          const nextManager = await transaction.employeeProfile.findUnique({
            where: { id: input.responsibleManagerId },
            select: { identityUserId: true },
          });
          if (nextManager) {
            await transaction.userRole.createMany({
              data: [
                {
                  userId: nextManager.identityUserId,
                  roleId: managerRole.id,
                  tenantId: null,
                },
              ],
              skipDuplicates: true,
            });
          }
        }
      }

      await transaction.organization.update({
        where: { id: tenantId },
        data: {
          shortName: company.ShortName,
          longName: company.LongName,
          address: company.Address ?? '',
          ...(company.DisplayName === undefined
            ? {}
            : { displayName: company.DisplayName }),
          siteUrl: company.SiteUrl || null,
          ...(company.Description === undefined
            ? {}
            : { description: company.Description || null }),
          innNumber: company.INNNumber || null,
          kppNumber: company.KPPNumber || null,
          commentNotes: company.CommentNotes || null,
          email: company.Email || null,
          phoneNumber: company.PhoneNumber || null,
          regionId: company.RegionId || null,
          responsibleManagerId: input.responsibleManagerId || null,
          contactUserProfileId: contactId,
          extraProperties: JSON.stringify({ ...oldExtra, NextCustomerUi: input.meta }),
          concurrencyStamp: randomUUID(),
          lastModificationTime: now,
          lastModifierId: actor.id,
        },
      });
      await this.auth.securityLog(
        transaction,
        id ? 'CustomerUpdated' : 'CustomerCreated',
        undefined,
        actor,
        { targetId: tenantId },
      );
      return { id: tenantId };
    });
  }

  async setContact(
    id: string,
    input: SetCustomerContactDto,
    actor: Principal,
  ): Promise<void> {
    // UpdateContactUserProfileAsync disables IMultiTenant for both the
    // TenantProfile and CustomerUserProfile repositories. The supplied profile
    // may belong to another tenant; an unknown ID is treated as null.
    return this.prisma.transaction(async (transaction) => {
      const customer = await transaction.organization.findFirst({
        where: { id, isDeleted: false },
        select: { id: true },
      });
      if (!customer) return;

      const profileId = input.customerUserProfileId ?? null;
      const profile = profileId
        ? await transaction.customerProfile.findUnique({
            where: { id: profileId },
            select: { id: true },
          })
        : null;

      await transaction.organization.update({
        where: { id },
        data: {
          contactUserProfileId: profile?.id ?? null,
          concurrencyStamp: randomUUID(),
          lastModificationTime: new Date(),
          lastModifierId: actor.id,
        },
      });
    });
  }

  async setResponsibleManager(
    id: string,
    input: SetCustomerResponsibleManagerDto,
    actor: Principal,
  ): Promise<void> {
    // UpdateResponsibleManagerByTenantIdAsync disables IMultiTenant and does
    // a global TenantProfile ID lookup. A missing/deleted profile is a no-op.
    const customer = await this.prisma.organization.findFirst({
      where: { id, isDeleted: false },
      select: { id: true },
    });
    if (!customer) return;

    await this.prisma.organization.update({
      where: { id },
      data: {
        responsibleManagerId: input.responsibleManagerId ?? null,
        concurrencyStamp: randomUUID(),
        lastModificationTime: new Date(),
        lastModifierId: actor.id,
      },
    });
  }

  async create(
    input: CreateCustomerDto,
    actor: Principal,
    culture: RequestCulture = 'ru',
  ): Promise<CustomerCreatedResponse> {
    if (input.adminEmail.toLowerCase() === input.adminPassword.toLowerCase()) {
      throw new BadRequestException('Email и пароль не должны совпадать.');
    }

    const tenantId = randomUUID();
    const now = new Date();
    const { lastName, firstName, middleName } = splitFullName(input.adminFullName);

    try {
      return await this.prisma.transaction(async (transaction) => {
        await lockResource(transaction, `identity:${tenantId}`);

        if (input.regionId) {
          const region = await transaction.regions.findUnique({
            where: { id: input.regionId },
            select: { id: true },
          });
          if (!region) {
            throw new BadRequestException('Регион не найден.');
          }
        }

        if (input.responsibleManagerId) {
          const manager = await transaction.employeeProfile.findUnique({
            where: { id: input.responsibleManagerId },
            select: { id: true },
          });
          if (!manager) {
            throw new BadRequestException('Ответственный сотрудник не найден.');
          }
        }

        await transaction.tenant.create({
          data: {
            id: tenantId,
            name: tenantId,
            creationTime: now,
            creatorId: actor.id,
            extraProperties: '{}',
            concurrencyStamp: randomUUID(),
            isDeleted: false,
          },
        });

        await transaction.organization.create({
          data: {
            id: tenantId,
            shortName: input.shortName,
            longName: input.longName,
            address: input.address,
            displayName: input.displayName,
            siteUrl: input.siteUrl ?? null,
            description: input.description ?? null,
            innNumber: input.innNumber ?? null,
            kppNumber: input.kppNumber ?? null,
            commentNotes: input.commentNotes ?? null,
            email: input.email ?? null,
            phoneNumber: input.phoneNumber ?? null,
            isActive: true,
            regionId: input.regionId ?? null,
            responsibleManagerId: input.responsibleManagerId ?? null,
            concurrencyStamp: randomUUID(),
            creationTime: now,
            creatorId: actor.id,
            extraProperties: '{}',
            isDeleted: false,
          },
        });

        for (const status of contractStatusTitles(culture)) {
          await transaction.contractStatuses.create({
            data: {
              id: randomUUID(),
              tenantId,
              code: status.code,
              title: status.title,
            },
          });
        }

        const accountInput = Object.assign(new RegisterDto(), {
          tenantId,
          login: input.adminLogin,
          password: input.adminPassword,
          email: input.adminEmail,
          firstName,
          lastName,
          middleName,
          phoneNumber: input.adminPhoneNumber,
          jobPost: input.adminJobPost,
          dateOfBirthDay: input.adminDateOfBirthDay,
        });
        const adminUser = await this.auth.registerInTransaction(
          transaction,
          accountInput,
          actor,
        );

        await transaction.organization.update({
          where: { id: tenantId },
          data: {
            contactUserProfileId: adminUser.id,
            lastModificationTime: new Date(),
            lastModifierId: actor.id,
          },
        });
        await this.auth.securityLog(transaction, 'CustomerCreated', undefined, actor, {
          targetId: tenantId,
        });

        return {
          id: tenantId,
          tenantId,
          shortName: input.shortName,
          longName: input.longName,
          address: input.address,
          displayName: input.displayName,
          isActive: true,
          adminUser,
        };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Не удалось создать клиента из-за конфликта данных.');
      }
      throw error;
    }
  }

  async createCompactModal(
    input: CreateCustomerCompactModalDto,
    actor: Principal,
    culture: RequestCulture = 'ru',
  ): Promise<void> {
    if (input.adminEmailAddress === input.adminPassword) {
      throw new BadRequestException('Email and Password can not be the same!');
    }

    const tenantId = randomUUID();
    const tenantName = randomUUID();
    const now = new Date();
    try {
      await this.prisma.transaction(async (transaction) => {
        await lockResource(transaction, `identity:${tenantId}`);
        await transaction.tenant.create({
          data: {
            id: tenantId,
            name: tenantName,
            creationTime: now,
            creatorId: actor.id,
            extraProperties: '{}',
            concurrencyStamp: randomUUID(),
            isDeleted: false,
          },
        });
        await transaction.organization.create({
          data: {
            id: tenantId,
            shortName: input.shortName,
            longName: input.longName,
            address: input.address,
            displayName: input.displayName,
            siteUrl: input.siteUrl ?? null,
            description: input.description ?? null,
            innNumber: input.innNumber ?? null,
            kppNumber: input.kppNumber ?? null,
            commentNotes: input.commentNotes ?? null,
            email: input.contractEmail ?? null,
            phoneNumber: input.contractPhoneNumber ?? null,
            isActive: true,
            concurrencyStamp: randomUUID(),
            creationTime: now,
            creatorId: actor.id,
            extraProperties: '{}',
            isDeleted: false,
          },
        });
        for (const status of contractStatusTitles(culture)) {
          await transaction.contractStatuses.create({
            data: {
              id: randomUUID(),
              tenantId,
              code: status.code,
              title: status.title,
            },
          });
        }

        const account = await this.auth.registerInTransaction(
          transaction,
          Object.assign(new RegisterDto(), {
            tenantId,
            login: input.adminEmailAddress,
            password: input.adminPassword,
            email: input.adminEmailAddress,
            firstName: '',
            lastName: '',
            middleName: '',
          }),
          actor,
        );
        await transaction.user.update({
          where: { id: account.id },
          data: { name: null, surname: null },
        });
        const encryptedPassword = encryptLegacyPassword(input.adminPassword);
        if (encryptedPassword) {
          await transaction.customerProfile.update({
            where: { id: account.id },
            data: {
              extraProperties: JSON.stringify({ EncryptedPassword: encryptedPassword }),
            },
          });
        }
        await transaction.$executeRaw`
          INSERT INTO public."NextJobs" ("Id", "Kind", "Payload", "DedupeKey")
          VALUES (${randomUUID()}::uuid, 'tenant.created', ${JSON.stringify({ id: tenantId, name: tenantName })}::jsonb, ${`tenant.created:${tenantId}`})
          ON CONFLICT ("DedupeKey") DO NOTHING
        `;
        await this.auth.securityLog(transaction, 'CustomerCreated', undefined, actor, {
          targetId: tenantId,
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Не удалось создать клиента из-за конфликта данных.');
      }
      throw error;
    }
  }

  async delete(id: string, actor: Principal): Promise<{ success: boolean }> {
    this.assertCustomerScope(id, actor);
    await this.prisma.transaction(async (transaction) => {
      await transaction.$queryRaw`
        SELECT tenant."Id"
        FROM public."AbpTenants" AS tenant
        JOIN public."TenantProfiles" AS profile ON profile."Id" = tenant."Id"
        WHERE tenant."Id" = ${id}::uuid
          AND NOT tenant."IsDeleted"
          AND NOT profile."IsDeleted"
        FOR UPDATE OF tenant, profile
      `;
      const customer = await transaction.organization.findFirst({
        where: { id, isDeleted: false },
        select: { id: true },
      });
      if (!customer) {
        throw new NotFoundException('Клиент не найден.');
      }

      const now = new Date();
      await transaction.tickets.updateMany({
        where: { tenantId: id, isDeleted: false },
        data: { isDeleted: true, deletionTime: now, deleterId: actor.id },
      });
      await transaction.contracts.updateMany({
        where: { tenantId: id, isDeleted: false },
        data: { isDeleted: true, deletionTime: now, deleterId: actor.id },
      });

      // The legacy delete physically removes customer profiles. Clear the
      // restrictive historical references first; dependent favorites, messages,
      // and manager links retain their configured database cascade behavior.
      const profiles = await transaction.customerProfile.findMany({
        where: { tenantId: id },
        select: { id: true },
      });
      const profileIds = profiles.map((profile) => profile.id);
      if (profileIds.length) {
        await transaction.organization.updateMany({
          where: { contactUserProfileId: { in: profileIds } },
          data: { contactUserProfileId: null },
        });
        await transaction.tickets.updateMany({
          where: { customerUserProfileId: { in: profileIds } },
          data: { customerUserProfileId: null },
        });
        await transaction.ticketSpecialistFavorites.updateMany({
          where: { customerUserProfileId: { in: profileIds } },
          data: { customerUserProfileId: null },
        });
      }
      await transaction.customerProfile.deleteMany({ where: { tenantId: id } });

      const users = await transaction.user.findMany({
        where: { tenantId: id },
        select: { id: true },
      });
      for (const user of users) {
        await transaction.user.update({
          where: { id: user.id },
          data: {
            isActive: false,
            securityStamp: randomUUID(),
            concurrencyStamp: randomUUID(),
            entityVersion: { increment: 1 },
          },
        });
      }

      await transaction.$executeRaw`
        DELETE FROM public."NextSessions" WHERE "TenantId" = ${id}::uuid
      `;

      await transaction.tenant.update({
        where: { id },
        data: {
          isDeleted: true,
          deletionTime: now,
          deleterId: actor.id,
          concurrencyStamp: randomUUID(),
        },
      });
      await transaction.organization.update({
        where: { id },
        data: {
          isActive: false,
          isDeleted: true,
          deletionTime: now,
          deleterId: actor.id,
          lastModificationTime: now,
          lastModifierId: actor.id,
          concurrencyStamp: randomUUID(),
        },
      });
      await this.auth.securityLog(transaction, 'CustomerDeleted', undefined, actor, {
        targetId: id,
      });
      await transaction.$executeRaw`
        INSERT INTO public."NextJobs" ("Id", "Kind", "Payload", "DedupeKey")
        VALUES (${randomUUID()}::uuid, 'tenant.deleted', ${JSON.stringify({ id })}::jsonb, ${`tenant.deleted:${id}`})
        ON CONFLICT ("DedupeKey") DO NOTHING
      `;
    });
    return { success: true };
  }
}

import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import ExcelJS from 'exceljs';
import { Principal } from '../auth/auth.types';
import { CustomersService } from '../customers/customers.service';
import { CustomerListQueryDto } from '../customers/customers.dto';
import { ContractsService } from '../contracts/contracts.service';
import { ContractListQueryDto } from '../contracts/contracts.dto';
import { TicketsService } from '../tickets/tickets.service';
import { TicketListQueryDto } from '../tickets/tickets.dto';
import { UsersService } from '../users/users.service';
import { UserDirectoryQueryDto } from '../users/users.dto';
import { EmployeesService } from '../employees/employees.service';
import { EmployeeDirectoryQueryDto } from '../employees/employees.dto';
import { PrismaService } from '../database/prisma.service';

type Query = Record<string, string | undefined>;
type Page<T> = { totalCount: number; items: T[] };
type Row = Record<string, unknown>;
type ReportDefinition = {
  sheet: string;
  fileTitle: string;
  columns: [string, string][];
  widths: number[];
};

const source = (query: Query, ...keys: string[]) => {
  for (const key of keys) if (query[key] !== undefined) return query[key];
  return undefined;
};

const reportPageValue = (
  raw: string | undefined,
  fallback: number,
  maximum: number,
  name: string,
) => {
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0 || value > maximum)
    throw new BadRequestException(`Некорректный параметр ${name}.`);
  return value;
};

const moscowParts = (date: Date) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Moscow',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

const part = (parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes) =>
  parts.find((value) => value.type === type)?.value ?? '00';

const moscowDate = (date: Date) => {
  const parts = moscowParts(date);
  return `${part(parts, 'day')}.${part(parts, 'month')}.${part(parts, 'year')}`;
};

const moscowTimestamp = (date: Date) => {
  const parts = moscowParts(date);
  return `${moscowDate(date)} ${part(parts, 'hour')}_${part(parts, 'minute')} ${part(parts, 'second')}`;
};

const formatMoscowDate = (value: unknown) => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat('ru-RU', {
        timeZone: 'Europe/Moscow',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(date);
};

const formatLegacyReportDate = (value: unknown) => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  const parts = moscowParts(date);
  return `${part(parts, 'day')}.${part(parts, 'month')}.${part(parts, 'year').padStart(4, '0')}`;
};

@Injectable()
export class ReportsService {
  constructor(
    private readonly tickets: TicketsService,
    private readonly contracts: ContractsService,
    private readonly customers: CustomersService,
    private readonly users: UsersService,
    private readonly employees: EmployeesService,
    private readonly prisma: PrismaService,
  ) {}

  async generate(kind: string, query: Query, actor: Principal) {
    const definitions: Record<string, ReportDefinition> = {
      tickets: {
        sheet: 'Заявки',
        fileTitle: 'заявкам',
        columns: [
          ['Id', 'Номер заявки'],
          ['CustomerShortName', 'Наименование клиента'],
          ['LastTagName', 'Тэг'],
          ['TicketTypeName', 'Тип'],
          ['TicketSectionName', 'Раздел'],
          ['ResponsibleLastName', 'Специалист'],
          ['CreationTime', 'Дата создания'],
        ],
        widths: [15, 80, 15, 15, 15, 25, 20],
      },
      contracts: {
        sheet: 'Контракты',
        fileTitle: 'контрактам',
        columns: [
          ['tenantProfileShortName', 'Название клиента'],
          ['name', 'Номер договора'],
          ['packageNames', 'Пакет услуг'],
          ['contractStartDate', 'Дата начала'],
          ['contractFinishDate', 'Дата окончания'],
        ],
        widths: [80, 15, 25, 20, 20],
      },
      customers: {
        sheet: 'Клиенты',
        fileTitle: 'клиентам',
        columns: [
          ['shortName', 'Короткое Название'],
          ['longName', 'Полное Название'],
          ['address', 'Адрес'],
        ],
        widths: [70, 70, 60],
      },
      users: {
        sheet: 'Пользователи',
        fileTitle: 'пользователям',
        columns: [
          ['fullName', 'ФИО'],
          ['jobPost', 'Должность'],
          ['direction', 'Направление деятельности'],
          ['tenantShortName', 'Наименование клиента'],
          ['actualizationTime', 'Актуализация'],
        ],
        widths: [25, 30, 25, 65, 15],
      },
      employees: {
        sheet: 'Сотрудники',
        fileTitle: 'сотрудникам',
        columns: [
          ['fullName', 'ФИО сотрудника'],
          ['jobPost', 'Подпись'],
          ['department', 'Отдел'],
          ['phone', 'Телефон'],
          ['birthday', 'Дата рождения'],
          ['isActive', 'Статус'],
        ],
        widths: [40, 35, 20, 20, 20, 15],
      },
      'customer-users': {
        sheet: 'Пользователи клиента',
        fileTitle: 'пользователям',
        columns: [
          ['fullName', 'ФИО'],
          ['jobPost', 'Должность'],
          ['customerName', 'Наименование клиента'],
        ],
        widths: [25, 30, 65],
      },
      statistics: {
        sheet: 'Статистика',
        fileTitle: 'статистике',
        columns: [
          ['section', 'Раздел Название'],
          ['sectionCount', 'Раздел количество'],
          ['type', 'Тип Название'],
          ['typeCount', 'Тип Количество'],
          ['constraint', 'Ограничение Название'],
          ['spent', 'Ограничение Количество'],
          ['period', 'Дата'],
        ],
        widths: [20, 25, 25, 25, 25, 25, 25],
      },
    };
    const definition = definitions[kind];
    if (!definition) throw new BadRequestException('Неизвестный вид отчёта.');
    const rows = await this.rows(kind, query, actor);
    const workbook = new ExcelJS.Workbook();
    let sheetName = definition.sheet;
    if (kind === 'customers') sheetName = `Клиенты ${moscowTimestamp(new Date())}`;
    if (kind === 'contracts') sheetName = `Контракты ${moscowTimestamp(new Date())}`;
    if (kind === 'statistics') sheetName = `Статистика ${moscowTimestamp(new Date())}`;
    if (kind === 'users')
      sheetName = `Пользователи ${moscowTimestamp(new Date())}`.slice(0, 31);
    if (kind === 'customer-users') {
      const now = new Date();
      const parts = moscowParts(now);
      sheetName = `Пользователи ${moscowDate(now)} ${part(parts, 'hour')}_${part(parts, 'minute')}`;
    }
    const sheet = workbook.addWorksheet(sheetName);
    sheet.addRow(definition.columns.map(([, title]) => title));
    const legacyPlainLayout = [
      'tickets',
      'contracts',
      'customers',
      'users',
      'statistics',
      'customer-users',
    ].includes(kind);
    if (!legacyPlainLayout) {
      sheet.getRow(1).font = { bold: true };
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
    }
    for (const row of rows) {
      const added = sheet.addRow(
        definition.columns.map(([key]) => {
          const value =
            kind === 'users' && key === 'actualizationTime'
              ? formatLegacyReportDate(row[key])
              : row[key];
          if (typeof value === 'boolean') return value ? 'Да' : 'Нет';
          return value ?? '';
        }),
      );
      definition.columns.forEach(([key], index) => {
        if (
          row[key] instanceof Date &&
          !(kind === 'users' && key === 'actualizationTime')
        )
          added.getCell(index + 1).numFmt = 'dd.mm.yyyy hh:mm';
      });
    }
    sheet.columns.forEach((column, index) => {
      column.width = definition.widths[index] ?? 24;
    });
    const bytes = await workbook.xlsx.writeBuffer();
    const day = moscowDate(new Date());
    return {
      fileName: `Отчёт по ${definition.fileTitle} от ${day}.xlsx`,
      bytes: Buffer.from(bytes),
    };
  }

  private async rows(kind: string, query: Query, actor: Principal): Promise<Row[]> {
    if (kind === 'statistics') return this.statistics(query, actor);
    if (kind === 'customer-users') return this.customerUsers(query);
    if (kind === 'customers') {
      const input: CustomerListQueryDto = {
        skipCount: 0,
        maxResultCount: 100,
        searchStr: source(query, 'searchStr', 'SearchStr', 'Search.SearchStr'),
        searchAddress: source(query, 'searchAddress', 'SearchAddress', 'Search.Address'),
        searchRegion: source(query, 'searchRegion', 'SearchRegion', 'Search.Region'),
        searchLongName: source(
          query,
          'searchLongName',
          'SearchLongName',
          'Search.LongName',
        ),
        searchShortName: source(
          query,
          'searchShortName',
          'SearchShortName',
          'Search.ShortName',
        ),
        searchServicePackageId: source(
          query,
          'searchServicePackageId',
          'SearchServicePackageId',
          'Search.ServicePackage',
        ),
        searchOrganizationType: source(query, 'searchOrganizationType', 'Search.OrganizationType'),
        requireContractForActive: source(query, 'requireContractForActive'),
        searchByActive: source(
          query,
          'searchByActive',
          'SearchByActive',
          'Search.SearchByActive',
        ),
        searchResponsibleManager: source(
          query,
          'searchResponsibleManager',
          'SearchResponsibleManager',
          'Search.ResponsibleManager',
        ),
        searchResponsibleManagerId: source(
          query,
          'searchResponsibleManagerId',
          'SearchResponsibleManagerId',
          'Search.ResponsibleManagerId',
        ),
        managerId: source(query, 'managerId', 'ManagerId', 'Search.ManagerId'),
      };
      const page = await this.customers.list(input, actor, { customerCrudSearch: true });
      return page.items.map((item) => ({ ...item }) as unknown as Row);
    }
    const singlePage = kind === 'tickets' || kind === 'users';
    const initialSkip =
      kind === 'users'
        ? 0
        : singlePage
          ? reportPageValue(
              source(query, 'skipCount', 'SkipCount', 'skip'),
              0,
              2_147_483_647,
              'SkipCount',
            )
          : 0;
    const pageSize =
      kind === 'users'
        ? 100
        : singlePage
          ? reportPageValue(
              source(query, 'maxResultCount', 'MaxResultCount', 'take'),
              10,
              1000,
              'MaxResultCount',
            ) || 10
          : 200;
    return this.collect<Row>(
      async (skipCount, maxResultCount) => {
        if (kind === 'tickets') {
          const input: TicketListQueryDto = {
            skip: skipCount,
            skipCount,
            take: maxResultCount,
            maxResultCount,
            search: source(query, 'search', 'SearchStr'),
            searchStr: source(query, 'searchStr', 'SearchStr', 'search'),
            status: source(query, 'status', 'TicketStatusId'),
            statusId: source(query, 'statusId', 'StatusId'),
            ticketStatusId: source(query, 'ticketStatusId', 'TicketStatusId'),
            servicePackageId: source(query, 'servicePackageId', 'ServicePackageId'),
            searchServicePackageId: source(
              query,
              'searchServicePackageId',
              'SearchServicePackageId',
            ),
            managerId: source(query, 'managerId', 'ManagerId'),
            identityUserId: source(query, 'identityUserId', 'IdentityUserId'),
            responsibleId: source(query, 'responsibleId', 'ResponsibleId'),
            tenantId: source(query, 'tenantId', 'TenantId'),
            searchTicketId: source(query, 'searchTicketId', 'SearchTicketId'),
            searchSubject: source(query, 'searchSubject', 'SearchSubject'),
            searchTicketStatusId: source(
              query,
              'searchTicketStatusId',
              'SearchTicketStatusId',
            ),
            searchTicketTypeId: source(query, 'searchTicketTypeId', 'SearchTicketTypeId'),
            searchTagId: source(query, 'searchTagId', 'SearchTagId'),
            searchTicketSectionId: source(
              query,
              'searchTicketSectionId',
              'SearchTicketSectionId',
            ),
            searchCreatorFullName: source(
              query,
              'searchCreatorFullName',
              'SearchCreatorFullName',
            ),
            searchResponsibleFullName: source(
              query,
              'searchResponsibleFullName',
              'SearchResponsibleFullName',
            ),
            searchCustomerShortName: source(
              query,
              'searchCustomerShortName',
              'SearchCustomerShortName',
            ),
            searchCustomerLongName: source(
              query,
              'searchCustomerLongName',
              'SearchCustomerLongName',
            ),
            searchCreationTime: source(query, 'searchCreationTime', 'SearchCreationTime'),
            searchDueDate: source(query, 'searchDueDate', 'SearchDueDate'),
            favoritesOnly: source(query, 'favoritesOnly', 'FavoritesOnly') as
              'true' | 'false' | undefined,
            ticketId: source(query, 'ticketId', 'TicketId'),
            typeId: source(query, 'typeId', 'TypeId'),
            sectionId: source(query, 'sectionId', 'SectionId'),
          };
          const page = await this.tickets.list(input, actor);
          const tagRows = page.items.length
            ? await this.prisma.ticketTags.findMany({
                where: { ticketId: { in: page.items.map((item) => BigInt(item.Id)) } },
                select: { ticketId: true, tags: { select: { name: true } } },
              })
            : [];
          const tagsByTicket = new Map<string, string[]>();
          for (const row of tagRows) {
            const key = String(row.ticketId);
            const names = tagsByTicket.get(key) ?? [];
            if (row.tags.name) names.push(row.tags.name);
            tagsByTicket.set(key, names);
          }
          return {
            totalCount: page.totalCount,
            items: page.items.map(
              (item) =>
                ({
                  ...item,
                  LastTagName: (tagsByTicket.get(item.Id) ?? [])
                    .sort((left, right) => left.localeCompare(right, 'ru'))
                    .join(', '),
                }) as unknown as Row,
            ),
          };
        }
        if (kind === 'contracts') {
          const input: ContractListQueryDto = {
            skipCount,
            maxResultCount,
            tenantId: source(query, 'tenantId', 'TenantId'),
            managerId: source(query, 'managerId', 'ManagerId'),
            searchName: source(query, 'searchName', 'SearchName'),
            searchContractStartDate: source(
              query,
              'searchContractStartDate',
              'SearchContractStartDate',
            ),
            searchContractFinishDate: source(
              query,
              'searchContractFinishDate',
              'SearchContractFinishDate',
            ),
            searchStatusId: source(query, 'searchStatusId', 'SearchStatusId'),
            searchServicePackageId: source(
              query,
              'searchServicePackageId',
              'SearchServicePackageId',
            ),
            searchTenantProfileShortName: source(
              query,
              'searchTenantProfileShortName',
              'SearchTenantProfileShortName',
            ),
            searchByActive: source(query, 'searchByActive', 'SearchByActive'),
            sorting: source(query, 'sorting', 'Sorting'),
          };
          const page = await this.contracts.list(input, actor);
          return {
            totalCount: page.totalCount,
            items: page.items.map(
              (item) =>
                ({
                  ...item,
                  packageNames:
                    item.servicePackages
                      .map((pack) => pack.name)
                      .filter((name): name is string => Boolean(name))
                      .join(' ,') || 'Отсутствует',
                  contractStartDate: formatMoscowDate(item.contractStartDate),
                  contractFinishDate: formatMoscowDate(item.contractFinishDate),
                }) as unknown as Row,
            ),
          };
        }
        if (kind === 'users') {
          const input: UserDirectoryQueryDto = {
            skipCount,
            maxResultCount,
            search: source(query, 'search', 'SearchStr'),
            searchStr: source(query, 'searchStr', 'SearchStr'),
            searchFullName: source(query, 'searchFullName', 'SearchFullName'),
            searchJobPost: source(query, 'searchJobPost', 'SearchJobPost'),
            searchDirection: source(query, 'searchDirection', 'SearchDirection'),
            searchTenantShortName: source(
              query,
              'searchTenantShortName',
              'SearchTenantShortName',
            ),
            searchResponsibleManagerId: source(
              query,
              'searchResponsibleManagerId',
              'SearchResponsibleManagerId',
            ),
            searchActualizationTime: source(
              query,
              'searchActualizationTime',
              'SearchActualizationTime',
            ),
            searchByActive: source(query, 'searchByActive', 'SearchByActive'),
          };
          const page = await this.users.list(input);
          return {
            totalCount: page.totalCount,
            items: page.items.map((item) => ({ ...item }) as unknown as Row),
          };
        }
        const input: EmployeeDirectoryQueryDto = {
          skipCount,
          maxResultCount,
          search: source(query, 'search', 'SearchStr'),
          searchFirstName: source(query, 'searchFirstName', 'SearchFirstName'),
          searchLastName: source(query, 'searchLastName', 'SearchLastName'),
          searchMiddleName: source(query, 'searchMiddleName', 'SearchMiddleName'),
          searchDateOfBirthDay: source(
            query,
            'searchDateOfBirthDay',
            'SearchDateOfBirthDay',
          ),
          searchJobPost: source(query, 'searchJobPost', 'SearchJobPost'),
          searchByActive: source(query, 'searchByActive', 'SearchByActive') as
            'active' | 'inactive' | undefined,
          sorting: source(query, 'sorting', 'Sorting'),
        };
        const page = await this.employees.list(input, actor);
        return {
          totalCount: page.totalCount,
          items: page.items.map(
            (item) =>
              ({
                ...item,
                fullName: [item.lastName, item.firstName, item.middleName]
                  .filter(Boolean)
                  .join(' '),
                department: item.department,
              }) as unknown as Row,
          ),
        };
      },
      { initialSkip, pageSize, singlePage },
    );
  }

  private async customerUsers(query: Query): Promise<Row[]> {
    const id =
      source(query, 'customerId', 'CustomerId') ?? '00000000-0000-0000-0000-000000000000';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
      throw new BadRequestException('Некорректный идентификатор клиента.');
    const customer = await this.prisma.organization.findFirst({
      where: { id, isDeleted: false },
      select: { displayName: true },
    });
    if (!customer) throw new NotFoundException('Клиент не найден.');

    const where = { tenantId: id };
    const totalCount = await this.prisma.customerProfile.count({ where });
    const rows: Row[] = [];
    for (let skipCount = 0; skipCount < totalCount; skipCount += 1000) {
      const profiles = await this.prisma.customerProfile.findMany({
        where,
        skip: skipCount,
        take: 1000,
        select: {
          lastName: true,
          firstName: true,
          middleName: true,
          jobPost: true,
        },
      });
      rows.push(
        ...profiles.map((profile) => ({
          fullName: `${profile.lastName ?? ''} ${profile.firstName ?? ''} ${profile.middleName ?? ''}`,
          jobPost: profile.jobPost,
          customerName: customer.displayName,
        })),
      );
    }
    return rows;
  }

  private async statistics(query: Query, actor: Principal): Promise<Row[]> {
    const id =
      source(query, 'customerId', 'CustomerId', 'tenantId', 'TenantId') ??
      actor.tenantId ??
      '';
    if (!id) throw new BadRequestException('Для отчёта укажите идентификатор клиента.');
    const statistics = await this.customers.statistics(id);
    const monthNames = [
      'Январь',
      'Февраль',
      'Март',
      'Апрель',
      'Май',
      'Июнь',
      'Июль',
      'Август',
      'Сентябрь',
      'Октябрь',
      'Ноябрь',
      'Декабрь',
    ];
    // The legacy ExcelTableAppService accepted these date fields but
    // GetStatisticsAsync resets the range to January 2023 through now.
    return statistics.flatMap((month) =>
      Array.from(
        {
          length: Math.max(
            month.ticketSectionsByMonths.length,
            month.ticketTypesByMonths.length,
            month.constraintsByMonths.length,
          ),
        },
        (_, index) => ({
          section: month.ticketSectionsByMonths[index]?.name ?? '',
          sectionCount: month.ticketSectionsByMonths[index]?.count ?? '',
          type: month.ticketTypesByMonths[index]?.name ?? '',
          typeCount: month.ticketTypesByMonths[index]?.count ?? '',
          constraint: month.constraintsByMonths[index]?.name ?? '',
          spent: month.constraintsByMonths[index]?.sum ?? '',
          period: `${monthNames[month.month - 1]?.toLowerCase() ?? ''} месяц ${month.year} год`,
        }),
      ),
    );
  }

  private async collect<T>(
    fetch: (skipCount: number, maxResultCount: number) => Promise<Page<T>>,
    options: { initialSkip?: number; pageSize?: number; singlePage?: boolean } = {},
  ): Promise<Row[]> {
    const result: Row[] = [];
    const pageSize = options.pageSize ?? 200;
    for (let skipCount = options.initialSkip ?? 0; ; skipCount += pageSize) {
      const page = await fetch(skipCount, pageSize);
      result.push(...page.items.map((item) => item as Row));
      if (result.length >= 100_000 && skipCount + page.items.length < page.totalCount)
        throw new PayloadTooLargeException(
          'Отчёт слишком большой для синхронной выгрузки.',
        );
      if (
        options.singlePage ||
        !page.items.length ||
        skipCount + page.items.length >= page.totalCount
      )
        break;
    }
    return result;
  }
}

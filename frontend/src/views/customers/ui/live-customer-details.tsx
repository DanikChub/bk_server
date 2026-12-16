"use client";

import Link from 'next/link';
import { useState } from 'react';
import { nestBackend, useApi } from '@/views/backend/ui/live-staff';
import { customerEventTicketHref } from '../model/event-ticket-url';
import { ticketStatusIconFile } from '@/widgets/tickets-list/model/query';
import { PageHeading } from '@/shared/ui/page-heading/page-heading';
import './customer-profile.css';
import { CustomerStatistics, type MonthlyStatistics } from './customer-statistics';
import { CustomerUserStatus } from './customer-user-status';
import { NewDesignIcon } from '@/shared/ui/design-icon/new-design-icon';
import { formatTicketNumber } from '@/shared/lib/format-ticket-number';
import { legacyContractStatusIcon } from '../model/contract-status-icon';
import { customerContractListQuery } from '../model/customer-contract-query';
import { canOpenAddCustomerManager } from '../model/customer-manager-permissions';
import {
  customerEventDayHeading,
  customerEventTime,
  groupCustomerEvents,
} from '../model/customer-events';

type Row = Record<string, unknown>;
type Page = { items: Row[]; totalCount: number };
type ServicePackage = {
  id: string;
  name: string | null;
  style: string | null;
  contractName: string | null;
  finishDate: string;
};
type Editor = {
  company: Row;
  contact: { fullName: string; jobPost: string } | null;
  meta: { networkEdition: string; subordinateIds: string[]; bitrixUrl: string };
};

const text = (value: unknown) => String(value ?? '');
const date = (value: unknown) =>
  value
    ? new Date(text(value)).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' })
    : '—';
function safeUrl(value: unknown) {
  try {
    const url = new URL(String(value));
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
function CustomerEventAction({ row }: { row: Row }) {
  const action = text(row.action).trimEnd();
  const ticketNumber = /заявк[а-яё]*\s+№\s*\d+/i.exec(action);
  const ticketHref = customerEventTicketHref(text(row.url));
  const subject = text(row.subject);
  return (
    <>
      {ticketNumber && ticketHref ? (
        <>
          {action.slice(0, ticketNumber.index)}
          <Link href={ticketHref}>
            {ticketNumber[0]}
          </Link>
          {action.slice(ticketNumber.index + ticketNumber[0].length)}
        </>
      ) : action}
      {subject && <> {subject}</>}
    </>
  );
}

function CustomerEventsFeed({
  events,
  total,
  page,
  take,
  onPageChange,
}: {
  events: Row[];
  total: number;
  page: number;
  take: number;
  onPageChange: (page: number) => void;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const groups = groupCustomerEvents(events as Array<Row & { creationTime: string }>);
  return (
    <section className="customer-event-feed" aria-label="Журнал событий">
      {groups.map((group) => {
        const isCollapsed = Boolean(collapsed[group.day]);
        return (
          <section className="customer-event-day" key={group.day || 'undated'}>
            <button
              className="customer-event-day-toggle"
              type="button"
              aria-expanded={!isCollapsed}
              onClick={() =>
                setCollapsed((value) => ({ ...value, [group.day]: !value[group.day] }))
              }
            >
              <span>{customerEventDayHeading(group.day)}</span>
              <span className={`customer-event-chevron${isCollapsed ? ' is-collapsed' : ''}`} aria-hidden="true" />
            </button>
            {!isCollapsed && (
              <div className="customer-event-day-rows" role="list">
                {group.events.map((row, index) => {
                  const name = [text(row.creatorLastName), text(row.creatorFirstName)]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <div className="customer-event-row" role="listitem" key={`${text(row.creationTime)}-${index}`}>
                      <time dateTime={text(row.creationTime)}>{customerEventTime(text(row.creationTime))}</time>
                      <p>
                        {name && <span className="customer-event-creator">{name} </span>}
                        <CustomerEventAction row={row} />
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
      {!groups.length && <p className="customer-event-empty">Записей пока нет.</p>}
      {total > take && (
        <footer className="customer-event-pagination" aria-label="Страницы журнала событий">
          <span>{page * take + 1}–{Math.min((page + 1) * take, total)} из {total}</span>
          <div>
            <button type="button" disabled={page === 0} onClick={() => onPageChange(page - 1)}>Назад</button>
            <button type="button" disabled={(page + 1) * take >= total} onClick={() => onPageChange(page + 1)}>Дальше</button>
          </div>
        </footer>
      )}
    </section>
  );
}

export function LiveCustomerDetails({ id, initialTab = 'tickets' }: { id: string; initialTab?: string }) {
  const { data: customerData, error } = useApi<Row>('customers/' + id, 'nest');
  const editor = useApi<Editor>(`customers/${id}/edit-form`);
  const packages = useApi<ServicePackage[]>(`customers/${id}/service-packages`, 'nest');
  const auth = useApi<{ permissions: string[] }>('auth/me', 'nest');
  const allowedTabs = ['tickets', 'users', 'statistics', 'contracts', 'events', 'managers'];
  const tab = allowedTabs.includes(initialTab) ? initialTab : 'tickets';
  const [summaryExpanded, setSummaryExpanded] = useState(true);
  const customer = customerData ? {
    ShortName: customerData.shortName,
    LongName: customerData.longName,
    IsActive: Boolean(customerData.isActive) && customerData.hasContracts !== false,
    CreationTime: customerData.creationTime,
    SiteUrl: customerData.siteUrl,
    INNNumber: customerData.innNumber,
    KPPNumber: customerData.kppNumber,
    Address: customerData.address,
    PhoneNumber: customerData.phoneNumber,
    Email: customerData.email,
    CommentNotes: customerData.commentNotes,
    ResponsibleManager: customerData.responsibleManager,
  } : null;

  if (error) return <section className="panel" role="alert">{error}</section>;
  if (!customer) return <section className="panel" role="status">Загрузка клиента…</section>;

  const meta = editor.data?.meta;
  const edit = '/customers/' + id + '/edit';
  const bitrixUrl = safeUrl(meta?.bitrixUrl);
  const siteUrl = safeUrl(customer.SiteUrl);
  const tabs: [string, string][] = [
    ['tickets', 'Заявки клиента'],
    ['users', 'Пользователи'],
    ['statistics', 'Статистика'],
    ['contracts', 'Договоры'],
    ['events', 'Журнал событий'],
  ];
  if (auth.data?.permissions.includes('ManagerManagement.Get')) {
    tabs.push(['managers', 'Менеджеры']);
  }
  const customerName = text(customer.LongName || customer.ShortName);
  const tabTitle = tabs.find(([key]) => key === tab)?.[1];

  return (
    <div className="customer-profile">
      <PageHeading
        title="Профиль клиента"
        breadcrumbs={[
          { label: 'Клиенты', href: '/customers' },
          { label: customerName, href: tab === 'tickets' ? undefined : `/customers/${encodeURIComponent(id)}` },
          ...(tab !== 'tickets' && tabTitle ? [{ label: tabTitle }] : []),
        ]}
      />
      <div className="customer-profile-layout">
        <div>
          <header className="customer-profile-heading">
            <h2>{customerName}</h2>
            {tab === 'tickets' && <button
              type="button"
              className="customer-profile-summary-toggle"
              aria-expanded={summaryExpanded}
              aria-controls="customer-profile-summary"
              aria-label={summaryExpanded ? 'Свернуть сведения о клиенте' : 'Развернуть сведения о клиенте'}
              onClick={() => setSummaryExpanded((expanded) => !expanded)}
            ><NewDesignIcon file="642cb.svg" /></button>}
          </header>
          {tab === 'tickets' && <div id="customer-profile-summary" className="customer-profile-summary" hidden={!summaryExpanded}>
            <dl>
              <div>
                <dt>Статус:</dt>
                <dd>
                  <span
                    className={customer.IsActive ? 'customer-state customer-state--active' : 'customer-state'}
                    aria-label={customer.IsActive ? 'Активный клиент' : 'Неактивный клиент'}
                  >
                    {customer.IsActive ? '✓' : '×'}
                  </span>
                </dd>
              </div>
              <div><dt>Время:</dt><dd>—</dd></div>
            </dl>
            <dl>
              <div><dt>Дата создания:</dt><dd>{date(customer.CreationTime)}</dd></div>
              <div>
                <dt>Ссылка на Битрикс:</dt>
                <dd>
                  {bitrixUrl ? (
                    <a className="customer-text-link" target="_blank" rel="noreferrer" href={bitrixUrl}>
                      {meta?.bitrixUrl}
                    </a>
                  ) : <Link href={edit}>Добавить ссылку</Link>}
                </dd>
              </div>
            </dl>
            <dl>
              <div>
                <dt>Контактное лицо:</dt>
                <dd>
                  {editor.data?.contact?.fullName || 'Не указано'}
                  {editor.data?.contact?.jobPost && <small>{editor.data.contact.jobPost}</small>}
                </dd>
                <Link href={edit} aria-label="Изменить контактное лицо">
                  <NewDesignIcon file="13589.svg" />
                </Link>
              </div>
              <div>
                <dt>Ответственный:</dt>
                <dd>{text(customer.ResponsibleManager) || 'Не назначен'}</dd>
                <Link href={edit} aria-label="Изменить ответственного">
                  <NewDesignIcon file="13589.svg" />
                </Link>
              </div>
            </dl>
          </div>}
          <section className={`panel customer-profile-content customer-profile-content--${tab}`}>
            <nav className="customer-profile-tabs" aria-label="Разделы клиента">
              {tabs.map(([key, title]) => (
                <Link
                  key={key}
                  aria-current={tab === key ? 'page' : undefined}
                  href={key === 'tickets' ? `/customers/${encodeURIComponent(id)}` : `/customers/${encodeURIComponent(id)}?tab=${key}`}
                  scroll={false}
                >
                  {title}
                </Link>
              ))}
            </nav>
            <CustomerTab key={id + tab} id={id} tab={tab} />
          </section>
        </div>
        <aside className="customer-profile-sidebar">
          <p>ИНН / КПП: {text(customer.INNNumber) || '—'} / {text(customer.KPPNumber) || '—'}</p>
          <p>Адрес: {text(customer.Address) || 'Не указан'}</p>
          <p>Телефон: {text(customer.PhoneNumber) || 'Не указан'}</p>
          <p>
            Email: {customer.Email ? <a href={'mailto:' + text(customer.Email)}>{text(customer.Email)}</a> : 'Не указан'}
          </p>
          <p>
            Сайт: {siteUrl ? <a target="_blank" rel="noreferrer" href={siteUrl}>{text(customer.SiteUrl)}</a> : 'Не указан'}
          </p>
          <p>СИ: {meta?.networkEdition || 'Не указано'}</p>
          <p>Примечание: {text(customer.CommentNotes) || 'Не указано'}</p>
          <div className="customer-profile-packages">
            Пакеты услуг: {packages.data?.map((item) => (
              <span key={item.id} title={`${item.contractName ?? ''} · ${date(item.finishDate)}`}>
                {item.name ?? 'Без названия'}
              </span>
            ))}
            {packages.error && <small role="status">Не удалось загрузить пакеты услуг.</small>}
          </div>
          <p>Подведы:</p>
          {meta?.subordinateIds.length ? (
            <Subordinates ids={meta.subordinateIds} />
          ) : <span>Не указаны</span>}
          <Link href={edit} className="secondary-button customer-profile-edit">Редактировать клиента</Link>
        </aside>
      </div>
    </div>
  );
}

function Subordinates({ ids }: { ids: string[] }) {
  const { data } = useApi<Page>('customers?maxResultCount=200', 'nest');
  return (
    <ul>
      {ids.map((id) => (
        <li key={id}>
          <Link href={'/customers/' + id}>
            {text(data?.items.find((customer) => customer.id === id)?.shortName) || 'Открыть организацию'}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function CustomerTab({ id, tab }: { id: string; tab: string }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [take, setTake] = useState(10);
  const [contractStatusId, setContractStatusId] = useState('');
  const [contractStartDate, setContractStartDate] = useState('');
  const [contractFinishDate, setContractFinishDate] = useState('');
  const [contractStatusDraft, setContractStatusDraft] = useState('');
  const [contractStartDraft, setContractStartDraft] = useState('');
  const [contractFinishDraft, setContractFinishDraft] = useState('');
  const [contractFiltersOpen, setContractFiltersOpen] = useState(false);
  const [eventEndPeriod] = useState(() => new Date(Date.now() + 86400_000).toISOString());
  const [notice, setNotice] = useState('');
  const [selectedManager, setSelectedManager] = useState('');

  const ticketQuery = new URLSearchParams({
    skipCount: String(page * take),
    maxResultCount: String(take),
  });
  if (query.trim()) ticketQuery.set('searchStr', query.trim());
  const contractQuery = customerContractListQuery(page, take, {
    name: query,
    statusId: contractStatusId,
    startDate: contractStartDate,
    finishDate: contractFinishDate,
  });
  const userQuery = new URLSearchParams({
    skipCount: String(page * take),
    maxResultCount: String(take),
  });
  if (query.trim()) userQuery.set('searchStr', query.trim());
  const eventQuery = new URLSearchParams({
    startPeriod: '2023-01-01T00:00:00.000Z',
    endPeriod: eventEndPeriod,
    skipCount: String(page * take),
    maxResultCount: String(take),
  });
  const managerQuery = new URLSearchParams({
    skipCount: String(page * take),
    maxResultCount: String(take),
  });

  const usesNest = ['tickets', 'users', 'contracts', 'statistics', 'events', 'managers'].includes(tab);
  const path =
    tab === 'tickets' ? `customers/${id}/tickets?${ticketQuery.toString()}`
      : tab === 'contracts' ? `customers/${id}/contracts?${contractQuery}`
        : tab === 'users' ? `customers/${id}/users?${userQuery.toString()}`
          : tab === 'statistics' ? `customers/${id}/statistics`
              : tab === 'managers' ? `customers/${id}/managers?${managerQuery.toString()}`
                : `customers/${id}/events?${eventQuery.toString()}`;
  const { data, error, reload } = useApi<Page | Row[] | MonthlyStatistics[]>(path, usesNest ? 'nest' : 'legacy');
  const auth = useApi<{ permissions: string[] }>('auth/me', 'nest');
  const contractStatuses = useApi<Row[]>(`customers/${id}/contracts/statuses`, 'nest', tab === 'contracts');
  const canCreateUser = auth.data?.permissions.includes('EmployeeManagement.Create') ?? false;
  const canCreateManager = canOpenAddCustomerManager(auth.data?.permissions ?? []);
  const canDeleteManager = auth.data?.permissions.includes('ManagerManagement.Delete') ?? false;
  const managerOptions = useApi<Row[]>(
    'users/customer-profiles',
    'nest',
    tab === 'managers' && canCreateManager,
  );

  async function addManager(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedManager || !canCreateManager) return;
    try {
      await nestBackend(`customers/${id}/managers`, 'POST', { managerId: selectedManager });
      setSelectedManager('');
      setNotice('Менеджер добавлен.');
      reload();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Не удалось добавить менеджера.');
    }
  }

  async function deleteManager(managerId: string, fullName: string) {
    if (!canDeleteManager || !window.confirm(`Удалить менеджера «${fullName}» у клиента?`)) return;
    try {
      await nestBackend(`customers/${id}/managers/${managerId}`, 'DELETE');
      setNotice('Менеджер удалён.');
      reload();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Не удалось удалить менеджера.');
    }
  }

  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Загрузка…</p>;
  if (tab === 'statistics') {
    return <CustomerStatistics id={id} data={data as MonthlyStatistics[]} />;
  }

  const isList = Array.isArray(data);
  const list: Row[] = isList ? data as Row[] : (data as Page).items;
  const total = isList ? list.length : (data as Page).totalCount;
  const lastPage = Math.max(0, Math.ceil(total / take) - 1);
  const firstVisiblePage = Math.max(0, Math.min(page, lastPage - 1));
  const visiblePages = [firstVisiblePage, firstVisiblePage + 1].filter((value) => value <= lastPage);
  const filtered = tab === 'events' && query.trim()
    ? list.filter((row) => Object.values(row).join(' ').toLowerCase().includes(query.toLowerCase()))
    : list;
  const columns: Record<string, [string, string][]> = {
    tickets: [
      ['statusDisplayName', 'Статус'], ['id', 'Номер заявки'], ['subject', 'Тема'], ['lastTagName', 'Метка'],
      ['creationTime', 'Дата создания'], ['closedAt', 'Дата закрытия'],
    ],
    users: [
      ['isActive', 'Статус'], ['fullName', 'ФИО'], ['jobPost', 'Должность'],
      ['activityTheme', 'Направление деятельности'], ['lastModificationTime', 'Актуализация'],
      ['averageRating', 'Рейтинг'],
    ],
    contracts: [
      ['contractStatus', 'Статус'], ['name', 'Номер договора'],
      ['servicePackages', 'Пакет услуг'], ['contractStartDate', 'Дата начала'],
      ['contractFinishDate', 'Дата окончания'], ['contractPayer', 'Договор заключен на'],
    ],
    events: [
      ['creatorLastName', 'Сотрудник'], ['action', 'Действие'], ['creationTime', 'Дата'],
    ],
    managers: [
      ['lastName', 'Фамилия'], ['firstName', 'Имя'], ['middleName', 'Отчество'],
      ['jobPost', 'Должность'], ['dateOfBirthDay', 'Дата рождения'],
    ],
  };
  const tableColumns = columns[tab];
  const title = tab === 'tickets' ? 'Все заявки'
    : tab === 'users' ? 'Пользователи'
      : tab === 'contracts' ? 'Договоры' : tab === 'managers' ? 'Менеджеры' : 'Журнал событий';
  const availableManagers = (managerOptions.data ?? [])
    .filter((manager) =>
      Boolean(text(manager.lastName ?? manager.LastName).trim()) &&
      (manager.tenantId ?? manager.TenantId) === null &&
      !list.some((item) => text(item.id ?? item.Id) === text(manager.id ?? manager.Id)),
    )
    .sort((left, right) =>
      text(left.lastName ?? left.LastName).localeCompare(
        text(right.lastName ?? right.LastName),
        'ru',
      ),
    );

  if (tab === 'events') {
    return (
      <CustomerEventsFeed
        events={list}
        total={total}
        page={page}
        take={take}
        onPageChange={setPage}
      />
    );
  }

  return (
    <>
      <div className="customer-profile-tabheading">
        <h3 className={tab === 'users' || tab === 'contracts' ? 'sr-only' : undefined}>{title} ({total})</h3>
        {tab === 'users' && canCreateUser && <Link href={`/customers/${id}/users/new`} className="primary-button customer-profile-add">Добавить пользователя</Link>}
        {tab === 'contracts' && <Link href={`/customers/${encodeURIComponent(id)}/contracts/new`} className="primary-button customer-profile-add">Добавить договор</Link>}
        {tab === 'users' && <a className="secondary-button" download href={`/api/v1/reports/customer-users?customerId=${encodeURIComponent(id)}`}>Открыть в Excel</a>}
        {tab === 'contracts' && <a className="secondary-button" download href={`/api/v1/reports/contracts?tenantId=${encodeURIComponent(id)}`}>Открыть в Excel</a>}
        {tab === 'contracts' && <button type="button" className="secondary-button" aria-expanded={contractFiltersOpen} onClick={() => setContractFiltersOpen((open) => !open)}>Фильтры{Number(Boolean(contractStatusId)) + Number(Boolean(contractStartDate)) + Number(Boolean(contractFinishDate)) ? ` (${Number(Boolean(contractStatusId)) + Number(Boolean(contractStartDate)) + Number(Boolean(contractFinishDate))})` : ''}</button>}
        <form className="inline-search" onSubmit={(event) => { event.preventDefault(); setQuery(search); setPage(0); }}>
          <input
            aria-label="Поиск в кабинете клиента"
            placeholder="⌕ Поиск"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <button className="primary-button">Найти</button>
        </form>
      </div>
      {tab === 'contracts' && contractFiltersOpen && <form className="customer-contract-filters" aria-label="Фильтры договоров клиента" onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const statusId = String(form.get('statusId') ?? '');
        const startDate = String(form.get('startDate') ?? '');
        const finishDate = String(form.get('finishDate') ?? '');
        setContractStatusId(statusId);
        setContractStartDate(startDate);
        setContractFinishDate(finishDate);
        setContractStatusDraft(statusId);
        setContractStartDraft(startDate);
        setContractFinishDraft(finishDate);
        setPage(0);
      }}>
        <label>Статус<select name="statusId" value={contractStatusDraft} onChange={(event) => setContractStatusDraft(event.target.value)}><option value="">Все статусы</option>{contractStatuses.data?.map((status) => <option key={text(status.id)} value={text(status.id)}>{text(status.title)}</option>)}</select></label>
        <label>Дата начала<input name="startDate" type="date" value={contractStartDraft} onChange={(event) => setContractStartDraft(event.target.value)}/></label>
        <label>Дата окончания<input name="finishDate" type="date" value={contractFinishDraft} onChange={(event) => setContractFinishDraft(event.target.value)}/></label>
        {contractStatuses.error && <p role="alert">Не удалось загрузить статусы договоров.</p>}
        <div><button className="primary-button" type="submit">Применить</button><button className="secondary-button" type="button" onClick={() => {setContractStatusId('');setContractStartDate('');setContractFinishDate('');setContractStatusDraft('');setContractStartDraft('');setContractFinishDraft('');setQuery('');setSearch('');setPage(0);}}>Очистить фильтры</button></div>
      </form>}
      {tab === 'managers' && canCreateManager && <form className="toolbar" onSubmit={(event) => void addManager(event)}>
        <label>Добавить менеджера
          <select aria-label="Менеджер клиента" value={selectedManager} onChange={(event) => setSelectedManager(event.target.value)} required>
            <option value="">Выберите сотрудника</option>
            {availableManagers.map((manager) => {
              const managerId = manager.id ?? manager.Id;
              const managerName = [
                manager.lastName ?? manager.LastName,
                manager.firstName ?? manager.FirstName,
                manager.middleName ?? manager.MiddleName,
              ].map(text).filter(Boolean).join(' ');
              const userName = manager.userName ?? manager.UserName;
              return <option key={text(managerId)} value={text(managerId)}>{managerName}{userName ? ` (${text(userName)})` : ''}</option>;
            })}
          </select>
        </label>
        <button className="primary-button" disabled={!selectedManager}>Добавить</button>
        {managerOptions.error && <small role="alert">Не удалось загрузить список менеджеров.</small>}
      </form>}
      <div className="table-scroll">
        <table className={`data-table${tab === 'contracts' ? ' customer-contracts-table' : ''}${tab === 'users' ? ' customer-user-table' : ''}${tab === 'tickets' ? ' customer-profile-tickets-table' : ''}`}>
          <thead><tr>{tableColumns.map(([key, label]) => <th key={key}>{label}</th>)}{tab === 'managers' && canDeleteManager && <th>Действия</th>}</tr></thead>
          <tbody>
            {filtered.map((row, index) => {
              const rowId = row.id ?? row.Id;
              const key = text(rowId ?? row.ticketId ?? row.TicketId ?? `${row.creationTime}-${index}`);
              return (
                <tr key={key}>
                  {tableColumns.map(([field]) => {
                    const value = row[field];
                    const isDate = field === 'closedAt' || /time|date/i.test(field);
                    if (tab === 'tickets' && field === 'statusDisplayName') {
                      const status = text(value || row.ticketStatusName);
                      return <td key={field}>{status ? <span className="ticket-list-status" title={status}><NewDesignIcon file={ticketStatusIconFile(text(row.ticketStatusName))} /><span className="sr-only">{status}</span></span> : '—'}</td>;
                    }
                    if (tab === 'tickets' && field === 'id') {
                      const ticketId = text(row.id);
                      return <td key={field}><Link href={'/tickets/' + encodeURIComponent(ticketId)}>{formatTicketNumber(ticketId)}</Link></td>;
                    }
                    if (tab === 'contracts' && field === 'name') {
                      return <td key={field}><Link href={'/contracts/' + text(rowId)}>{text(value)}</Link></td>;
                    }
                    if (tab === 'contracts' && field === 'contractPayer') {
                      const payer = text(value);
                      const payerId = text(row.payerOrganizationId);
                      return <td key={field} className="customer-contract-payer" title={payer || undefined}>
                        {payerId ? <Link href={`/customers/${encodeURIComponent(payerId)}`}>{payer || 'Плательщик'}</Link> : payer || '—'}
                      </td>;
                    }
                    if (tab === 'contracts' && field === 'contractStatus') {
                      return <td key={field}><span className="customer-contract-status" role="img" aria-label={text(row.statusTitle) || 'Статус договора'} title={text(row.statusTitle)}><span className="customer-contract-status-icon" style={{ backgroundImage: `url("${legacyContractStatusIcon(row.statusCode)}")` }}/></span></td>;
                    }
                    if (tab === 'contracts' && field === 'servicePackages') {
                      const servicePackages = Array.isArray(row.servicePackages) ? row.servicePackages as Row[] : [];
                      return <td key={field}><div className="customer-contract-packages">{servicePackages.length ? servicePackages.map((item, packageIndex) => {
                        const packageColor = text(item.style).match(/#[\da-f]{3,8}\b/i)?.[0];
                        return <span key={`${text(item.id)}-${packageIndex}`} title={text(item.name)} style={packageColor ? { backgroundColor: packageColor } : undefined}>{text(item.name)}</span>;
                      }) : 'Отсутствует'}</div></td>;
                    }
                    if (tab === 'events' && field === 'action' && row.url) {
                      return <td key={field}><Link href={customerEventTicketHref(row.url)}>{text(value)}</Link></td>;
                    }
                    if (tab === 'users' && field === 'isActive') {
                      return <td key={field}><CustomerUserStatus active={value} userName={row.userName} /></td>;
                    }
                    if (tab === 'users' && field === 'fullName') {
                      const fullName = [row.lastName, row.firstName, row.middleName].map(text).filter(Boolean).join(' ');
                      return <td key={field} title={fullName || undefined}><Link href={`/customers/${id}/users/${text(rowId)}`}>{fullName || 'Профиль пользователя'}</Link></td>;
                    }
                    if (tab === 'users' && field === 'jobPost') {
                      const jobPost = text(value);
                      return <td key={field} className="customer-user-job-post" title={jobPost || undefined}>{jobPost || '—'}</td>;
                    }
                    if (tab === 'users' && field === 'activityTheme') {
                      const theme = text(value);
                      return <td key={field} title={theme || undefined}>{theme || '—'}</td>;
                    }
                    if (tab === 'users' && field === 'lastModificationTime') {
                      const timestamp = text(value || row.creationTime);
                      const updated = new Date(timestamp);
                      return <td key={field}>{Number.isNaN(updated.getTime()) ? '—' : <time dateTime={timestamp}>{date(updated.toISOString())} {customerEventTime(updated)}</time>}</td>;
                    }
                    if (tab === 'users' && field === 'averageRating') {
                      const average = typeof value === 'number' ? value : null;
                      const label = average === null ? 'Оценок пока нет' : `Средняя оценка: ${average.toFixed(1)} из 5`;
                      return <td key={field}><span className="customer-user-list-rating" role="img" aria-label={label}>{[1, 2, 3, 4, 5].map((star) => <span key={star} className={average !== null && star <= Math.round(average) ? 'is-filled' : ''}>★</span>)}</span></td>;
                    }
                    return <td key={field}>{isDate ? date(value) : text(value) || '—'}</td>;
                  })}
                  {tab === 'managers' && canDeleteManager && <td><button className="secondary-button" onClick={() => void deleteManager(text(rowId), [row.lastName, row.firstName].map(text).filter(Boolean).join(' '))}>Удалить</button></td>}
                </tr>
              );
            })}
            {!filtered.length && <tr><td colSpan={tableColumns.length + (tab === 'managers' && canDeleteManager ? 1 : 0)}>Записи не найдены</td></tr>}
          </tbody>
        </table>
      </div>
      {(tab === 'users' || tab === 'managers' || tab === 'contracts') && <p role="status">{notice}</p>}
      <footer className="customer-profile-pagination">
        <label>
          Показать{' '}
          <select value={take} onChange={(event) => { setTake(Number(event.target.value)); setPage(0); }}>
            {[10, 25, 50, 75, 100].map((size) => <option key={size}>{size}</option>)}
          </select>{' '}записей
        </label>
        <nav className="customer-pagination" aria-label="Страницы записей">
          <button type="button" disabled={!page} aria-label="Первая страница" onClick={() => setPage(0)}>«</button>
          <button type="button" disabled={!page} aria-label="Предыдущая страница" onClick={() => setPage((value) => value - 1)}>‹</button>
          {visiblePages.map((value) => (
            <button type="button" key={value} className={value === page ? 'active' : undefined} aria-current={value === page ? 'page' : undefined} onClick={() => setPage(value)}>{value + 1}</button>
          ))}
          <button type="button" disabled={page >= lastPage} aria-label="Следующая страница" onClick={() => setPage((value) => value + 1)}>›</button>
          <button type="button" disabled={page >= lastPage} aria-label="Последняя страница" onClick={() => setPage(lastPage)}>»</button>
        </nav>
      </footer>
    </>
  );
}

"use client";

import "@/widgets/tickets-list/ui/tickets-list.css";
import { useState } from "react";
import { Download, Filter, Search, SlidersHorizontal } from "lucide-react";
import { useDemoTicketStore } from "@/entities/ticket/model/use-demo-ticket-store";
import { initialFavoriteTicketIds, specialists } from "@/entities/ticket/model/mock";
import { useDemoTicketSession } from "@/shared/lib/access/demo-ticket-session";
import { personalTicketKey, ticketAccess } from "@/shared/lib/access/ticket-access";
import { useStoredValue } from "@/shared/lib/use-stored-value";
import { PageHeading } from "@/shared/ui/page-heading/page-heading";
import { Pagination } from "@/shared/ui/pagination/pagination";
import { defaultTicketColumnIds, emptyFilters, employeeTicketModelTab, employeeTicketTabs, favoriteTicketColumnIds, favoriteTicketColumns, initialQuery, paginateTickets, parseTicketDate, selectTickets, specialistWorkload, ticketColumns, ticketColumnsForView, ticketTabs, type TicketColumn, type TicketQuery } from "@/widgets/tickets-list/model/query";
import { downloadTickets } from "@/widgets/tickets-list/model/export";
import { ColumnSettings } from "@/widgets/tickets-list/ui/column-settings";
import { SpecialistsList } from "@/widgets/tickets-list/ui/specialists-list";
import { TicketFiltersPanel } from "@/widgets/tickets-list/ui/ticket-filters";
import { TicketsTable } from "@/widgets/tickets-list/ui/tickets-table";
import { LiveTicketsPage } from '@/views/backend/ui/live-staff';

const allColumns = ticketColumns.map(column => column.id);
function validColumns(value: unknown): value is TicketColumn[] {
  return Array.isArray(value) && value.includes("id") && new Set(value).size === value.length && value.every(id => allColumns.includes(id));
}
function validFavorites(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(id => Number.isSafeInteger(id) && id > 0);
}

export function TicketsPage({ employeeView = false }: { employeeView?: boolean }) {
  return process.env.NEXT_PUBLIC_DATA_MODE==='demo'?<DemoTicketsPage employeeView={employeeView}/>:<LiveTicketsPage employeeView={employeeView}/>;
}
export function DemoTicketsPage({ employeeView = false }: { employeeView?: boolean }) {
  const { session, employee, ticketsHref } = useDemoTicketSession();
  const access = ticketAccess(session);
  const initialFavorites = employee ? [] : initialFavoriteTicketIds;
  const { rows: tickets } = useDemoTicketStore();
  const [query, setQuery] = useState(initialQuery);
  const [searchInput, setSearchInput] = useState("");
  const [panel, setPanel] = useState<"filters" | "columns" | null>(null);
  const [favoriteFallback, setFavoriteFallback] = useState(initialFavorites);
  const [columnFallback, setColumnFallback] = useState(defaultTicketColumnIds);
  const [storageWarning, setStorageWarning] = useState(false);
  const [referenceTime] = useState(() => Math.max(...tickets.map(ticket => parseTicketDate(ticket.createdAt))) + 86400000);
  const [favoriteIds, saveFavorites] = useStoredValue(personalTicketKey(session, "favorites"), favoriteFallback, validFavorites);
  const favoriteView = query.tab === "favorites";
  const [visibleColumns, saveColumns] = useStoredValue(personalTicketKey(session, favoriteView ? "favorite-columns" : "columns"), favoriteView ? favoriteTicketColumnIds : columnFallback, validColumns);
  const displayColumns = ticketColumnsForView(favoriteView, visibleColumns);
  const rows = selectTickets(tickets, query, session.specialistId, favoriteIds)
    .filter(ticket => !(employeeView && query.tab === "mine" && ticket.status === "Закрыта"));
  const pagination = paginateTickets(rows, query.page, query.pageSize);
  const workload = specialistWorkload(tickets, specialists, referenceTime);
  const activeTab = ticketTabs.find(tab => tab.id === query.tab)!;
  const employeeTab = employeeTicketTabs.find(tab => employeeTicketModelTab(tab.value) === query.tab)!;
  const activeTabLabel = employeeView ? employeeTab.label : activeTab.label;
  const tabsToRender = employeeView
    ? employeeTicketTabs.map(tab => ({ id: employeeTicketModelTab(tab.value), label: tab.label }))
    : ticketTabs;
  const activeFilters = Object.values(query.filters).filter(value => value.trim()).length;
  const hasSearch = Boolean(query.search || activeFilters || query.specialistId);

  function updateQuery(patch: Partial<TicketQuery>) {
    setQuery(current => ({ ...current, ...patch, page: 1 }));
  }
  function changeColumns(columns: TicketColumn[]) {
    setColumnFallback(columns);
    if (!saveColumns(columns)) setStorageWarning(true);
  }
  function toggleFavorite(id: number) {
    const next = favoriteIds.includes(id) ? favoriteIds.filter(value => value !== id) : [...favoriteIds, id];
    setFavoriteFallback(next);
    if (!saveFavorites(next)) setStorageWarning(true);
  }
  function resetSearch() {
    setSearchInput("");updateQuery({ search: "", filters: emptyFilters, specialistId: "" });
  }
  function sort(column: TicketColumn) {
    updateQuery({ sortBy: column, direction: query.sortBy === column && query.direction === "asc" ? "desc" : "asc" });
  }

  if (!access.read) return <section className="panel"><h1>Нет доступа к заявкам</h1></section>;
  return <div>
    <PageHeading title={`${activeTabLabel} (${rows.length})`} breadcrumbs={employeeView ? [{ label: "Заявки" }, { label: activeTabLabel }] : [{ label: "Заявки", href: ticketsHref }, { label: activeTab.label }]} />
    <div className={`manager-tickets-layout ${employeeView || employee ? "employee-tickets-layout" : ""}`}>
      <section className="panel manager-tickets-panel" aria-label="Список заявок">
        <div className="manager-ticket-toolbar">
          <div className="toolbar-group">
            <button className="secondary-button" onClick={() => downloadTickets(rows, visibleColumns)} title="Скачать все найденные заявки в CSV для Excel" disabled={rows.length === 0}><Download size={14} />Открыть в Excel</button>
            <button className="secondary-button" onClick={() => setPanel(panel === "columns" ? null : "columns")} aria-expanded={panel === "columns"} aria-controls="ticket-column-settings"><SlidersHorizontal size={14} />Настройка колонок</button>
          </div>
          <form className="manager-ticket-search" onSubmit={event => { event.preventDefault();updateQuery({ search: searchInput.trim() }); }}>
            <button className={`icon-button ${activeFilters ? "has-active-filters" : ""}`} type="button" aria-label={`Фильтры${activeFilters ? `: активно ${activeFilters}` : ""}`} aria-expanded={panel === "filters"} aria-controls="ticket-filters" onClick={() => setPanel(panel === "filters" ? null : "filters")}><Filter size={14} /></button>
            <div className="ticket-search-input"><Search size={14} aria-hidden="true" /><input aria-label="Поиск по номеру заявки или названию клиента" placeholder="Поиск" value={searchInput} onChange={event => setSearchInput(event.target.value)} /><button type="submit">Найти</button></div>
          </form>
        </div>
        {panel === "columns" && <ColumnSettings visible={visibleColumns} onChange={changeColumns} availableColumns={favoriteView ? favoriteTicketColumns : ticketColumns} />}
        {panel === "filters" && <TicketFiltersPanel tickets={tickets} filters={query.filters} onChange={filters => updateQuery({ filters })} />}
        <nav className="manager-ticket-tabs" aria-label="Категории заявок">{tabsToRender.map(tab => <button key={tab.id} aria-pressed={query.tab === tab.id} onClick={() => updateQuery({ tab: tab.id })}>{tab.label}</button>)}</nav>
        {hasSearch && <div className="ticket-active-search"><span>Найдено: {rows.length}{query.search && ` · Поиск: «${query.search}»`}{query.specialistId && ` · ${specialists.find(item => item.id === query.specialistId)?.name}`}{activeFilters > 0 && ` · Фильтров: ${activeFilters}`}</span><button onClick={resetSearch}>Сбросить поиск и фильтры</button></div>}
        {storageWarning && <p className="ticket-storage-warning" role="status">Браузер не разрешает сохранять настройки. Изменения действуют до обновления страницы.</p>}
        <TicketsTable rows={pagination.rows} query={query} visibleColumns={displayColumns.map(column => column.id)} favoriteIds={favoriteIds} onFavorite={toggleFavorite} onSort={sort} referenceTime={referenceTime} ticketsHref={ticketsHref} />
        <Pagination page={pagination.currentPage} pageCount={pagination.pageCount} pageSize={query.pageSize} total={rows.length} onPageChange={page => setQuery(current => ({ ...current, page }))} onPageSizeChange={pageSize => updateQuery({ pageSize })} />
      </section>
      {!employeeView && !employee && <SpecialistsList specialists={workload} selectedId={query.specialistId} onSelect={specialistId => updateQuery({ specialistId, tab: specialistId ? "all" : query.tab })} />}
    </div>
    <p className="tickets-demo-note">Демонстрационный режим · избранное и настройки колонок сохраняются в этом браузере.</p>
  </div>;
}

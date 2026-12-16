"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  PortalState,
  usePortal,
} from "@/entities/client-portal/model/portal-provider";
import { portalTicketCounts } from "@/entities/client-portal/model/ticket-counts";
import {
  defaultPortalTicketSort,
  formatPortalTicketCreationDate,
  portalTicketSortOptions,
  sortPortalTickets,
  type PortalTicketSortId,
} from "@/entities/client-portal/model/ticket-sorting";
import { matchesTicketServicePackage } from "@/entities/client-portal/model/ticket-package-filter";
import {
  legacyTicketQueryFromSearchParams,
  matchesLegacyTicketStatus,
} from "@/entities/client-portal/model/legacy-ticket-query";
import { Pagination } from "@/shared/ui/pagination/pagination";
import { PortalLink, usePortalDesign } from "@/shared/lib/client-design";
import {
  PortalBadge,
  PortalIcon,
  PortalTicketLayout,
  PortalTitle,
} from "./portal-common";

export function ClientTicketsPage() {
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();
  return <ClientTicketList key={searchKey} searchKey={searchKey} />;
}

function ClientTicketList({ searchKey }: { searchKey: string }) {
  const design = usePortalDesign();
  const { data, reload } = usePortal();
  const legacyQuery = legacyTicketQueryFromSearchParams(
    new URLSearchParams(searchKey),
  );
  const tab = legacyQuery.tab;
  const [search, setSearch] = useState(legacyQuery.search);
  const [query, setQuery] = useState(legacyQuery.search);
  const [sortId, setSortId] = useState<PortalTicketSortId>(
    defaultPortalTicketSort,
  );
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [packageFilter, setPackageFilter] = useState(legacyQuery.packageId);
  const [page, setPage] = useState(legacyQuery.page);
  const [pageSize, setPageSize] = useState(10);

  const tickets = data?.tickets ?? [];
  const packageOptions = data?.servicePackages ?? [];
  const rows = sortPortalTickets(
    tickets.filter((ticket) => {
      const matchesTab =
        legacyQuery.ticketStatusId || legacyQuery.ticketStatusName
          ? true
          : tab === "drafts"
          ? ticket.status === "Черновик"
          : tab === "work"
            ? ticket.status === "В работе"
            : tab === "clarification"
              ? ticket.status === "Требует уточнения"
              : tab === "closed"
                ? ticket.status === "Закрыта"
                : tab === "favorites"
                  ? ticket.favorite
                  : ticket.status !== "Черновик";
      const searchText = `${ticket.subject} ${ticket.id}`.toLocaleLowerCase("ru");
      const matchesPackage = matchesTicketServicePackage(ticket, packageFilter);
      return (
        matchesTab &&
        matchesLegacyTicketStatus(ticket, legacyQuery) &&
        matchesPackage &&
        searchText.includes(query.toLocaleLowerCase("ru"))
      );
    }),
    sortId,
  );

  const counts = portalTicketCounts(tickets);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = rows.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  const title =
    tab === "drafts"
      ? `Черновик (${counts.drafts})`
      : tab === "favorites"
        ? `Избранное (${counts.favorites})`
        : tab === "work"
          ? `В работе (${counts.work})`
          : tab === "clarification"
            ? `Требуют уточнения (${counts.clarification})`
            : tab === "closed"
              ? `Закрытые (${counts.closed})`
              : `Мои заявки (${counts.all})`;

  return (
    <PortalState>
      {design === "new" && (
        <div className="portal-ticket-heading-new">
          <PortalTitle>{title}</PortalTitle>
          <nav aria-label="Навигационная цепочка" className="portal-ticket-breadcrumb">
            <PortalLink href="/client">Главная</PortalLink>
            <span aria-hidden="true">/</span>
            <span aria-current="page">
              {tab === "work"
                ? "В работе"
                : tab === "clarification"
                  ? "Требуют уточнения"
                  : tab === "favorites"
                    ? "Избранное"
                    : tab === "drafts"
                      ? "Черновик"
                      : tab === "closed"
                        ? "Закрытые"
                        : "Мои заявки"}
            </span>
          </nav>
        </div>
      )}
      <PortalTicketLayout
        className={design === "new" ? "portal-ticket-layout--new" : undefined}
      >
        <section className="portal-ticket-list">
          {design !== "new" && <PortalTitle>{title}</PortalTitle>}

          <div className="portal-list-tools">
            <button
              className="secondary-button"
              onClick={() => void reload()}
              type="button"
            >
              <PortalIcon file="c5638.svg" />
              Обновить
            </button>
            <div className="portal-sort-control">
              <button
                aria-expanded={sortMenuOpen}
                className="secondary-button"
                onClick={() => {
                  setSortMenuOpen((value) => !value);
                  setFilterOpen(false);
                }}
                type="button"
              >
                <PortalIcon file="09e15.svg" />
                Сортировать
              </button>
              {sortMenuOpen && (
                <div className="portal-sort-menu" role="menu">
                  {portalTicketSortOptions.map((option) => (
                    <button
                      aria-checked={sortId === option.id}
                      className="portal-sort-option"
                      key={option.id}
                      onClick={() => {
                        setSortId(option.id);
                        setPage(1);
                        setSortMenuOpen(false);
                      }}
                      role="menuitemradio"
                      type="button"
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              aria-expanded={filterOpen}
              aria-controls="portal-ticket-list-filters"
              aria-label="Фильтры заявок"
              className="secondary-button portal-filter-button"
              onClick={() => {
                setFilterOpen((value) => !value);
                setSortMenuOpen(false);
              }}
              type="button"
            >
              <PortalIcon file="bcba8.svg" />
            </button>
            <form
              className="portal-search"
              onSubmit={(event) => {
                event.preventDefault();
                setQuery(search.trim());
                setPage(1);
              }}
            >
              <input
                aria-label="Поиск по заявкам"
                placeholder="Поиск"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <button className="primary-button">Найти</button>
            </form>
          </div>

          {filterOpen && (
            <div id="portal-ticket-list-filters" className="portal-ticket-filters">
              <label>
                Пакет услуг
                <select
                  value={packageFilter}
                  onChange={(event) => {
                    setPackageFilter(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Все пакеты</option>
                  {packageOptions.map((servicePackage) => (
                    <option key={servicePackage.id} value={servicePackage.id}>
                      {servicePackage.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="secondary-button"
                disabled={!packageFilter}
                onClick={() => {
                  setPackageFilter("");
                  setPage(1);
                }}
                type="button"
              >
                Сбросить
              </button>
            </div>
          )}

          <div className="table-scroll">
            <table className="portal-table">
              <thead>
                <tr>
                  <th>Статус</th>
                  <th>Тема</th>
                  <th>Пакет услуг</th>
                  <th>Номер заявки</th>
                  <th>Дата создания</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((ticket) => (
                  <tr key={ticket.id} className={design === "new" && ticket.readByClient === false ? "portal-ticket-row-unread" : undefined}>
                    <td>
                      <PortalBadge status={ticket.status} />
                    </td>
                    <td>
                      <PortalLink
                        href={`/client/${ticket.status === "Черновик" ? "question" : "ticket"}?id=${encodeURIComponent(ticket.id)}`}
                      >
                        {ticket.subject}
                      </PortalLink>
                    </td>
                    <td>
                      <span className="portal-package-badge" title={ticket.packages?.join(", ")}>
                        {ticket.packages?.join(", ") || "—"}
                      </span>
                    </td>
                    <td>
                      {ticket.id.length > 10
                        ? "Новая"
                        : Number(ticket.id).toLocaleString("ru-RU")}
                    </td>
                    <td>{formatPortalTicketCreationDate(ticket.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {!rows.length && (
              <p className="portal-empty">
                {query
                  ? "По вашему запросу ничего не найдено."
                  : "В этом разделе пока нет заявок."}
              </p>
            )}
          </div>

          <Pagination
            page={currentPage}
            pageCount={pageCount}
            pageSize={pageSize}
            total={rows.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            navigationLabel="Страницы моих заявок"
          />
        </section>
      </PortalTicketLayout>
    </PortalState>
  );
}

"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { customers } from "@/entities/customer/model/mock";
import { LiveCustomers } from '@/views/backend/ui/live-directories';
import { PageHeading } from "@/shared/ui/page-heading/page-heading";

type DemoCustomer = (typeof customers)[number] & {
  region: string;
  address: string;
  packages: string[];
};

const demoOnlyCustomers = [
  { id: "demo-6", name: "ООО «Новая линия»", inn: "0000000000", contact: "Александр Иванов", responsible: "Иван Морозов", createdAt: "18.08.2026", active: true },
  { id: "demo-7", name: "АО «Городской проект»", inn: "0000000000", contact: "Мария Петрова", responsible: "Анна Кузнецова", createdAt: "12.08.2026", active: true },
  { id: "demo-8", name: "ООО «Техно-Профи»", inn: "0000000000", contact: "Дмитрий Соколов", responsible: "Михаил Орлов", createdAt: "07.08.2026", active: false },
  { id: "demo-9", name: "ООО «Вертикаль»", inn: "0000000000", contact: "Ольга Волкова", responsible: "Екатерина Смирнова", createdAt: "01.08.2026", active: true },
  { id: "demo-10", name: "АО «Региональный центр»", inn: "0000000000", contact: "Артём Козлов", responsible: "Иван Морозов", createdAt: "27.07.2026", active: true },
  { id: "demo-11", name: "ООО «Деловая инициатива»", inn: "0000000000", contact: "Елена Новикова", responsible: "Анна Кузнецова", createdAt: "22.07.2026", active: true },
];

const demoRows: DemoCustomer[] = [...customers, ...demoOnlyCustomers].map((customer, index) => ({
  ...customer,
  region: ["Воронежская область", "Волгоградская область", "Татарстан", "Москва", "Самарская область"][index % 5],
  address: ["г. Воронеж", "г. Волгоград", "г. Казань", "г. Москва", "г. Самара"][index % 5],
  packages: index === 3 ? [] : [["НПА", "Закупки"], ["Бухучёт"], ["Претензии", "Торги"], [], ["НПА"]][index % 5],
}));

const emptyFilters = { longName: "", shortName: "", address: "", region: "", servicePackage: "", responsible: "" };

export function CustomersPage() {
  return process.env.NEXT_PUBLIC_DATA_MODE === 'demo' ? <DemoCustomersPage /> : <LiveCustomers />;
}

function DemoCustomersPage() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [myClients, setMyClients] = useState(false);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [filterValues, setFilterValues] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);

  const filtered = useMemo(() => demoRows.filter((customer) => {
    const text = [customer.name, customer.inn, customer.contact, customer.responsible, customer.region].join(" ").toLocaleLowerCase("ru-RU");
    return (!query || text.includes(query.toLocaleLowerCase("ru-RU")))
      && (!filters.longName || customer.name.toLocaleLowerCase("ru-RU").includes(filters.longName.toLocaleLowerCase("ru-RU")))
      && (!filters.shortName || customer.name.toLocaleLowerCase("ru-RU").includes(filters.shortName.toLocaleLowerCase("ru-RU")))
      && (!filters.address || customer.address.toLocaleLowerCase("ru-RU").includes(filters.address.toLocaleLowerCase("ru-RU")))
      && (!filters.region || customer.region.toLocaleLowerCase("ru-RU").includes(filters.region.toLocaleLowerCase("ru-RU")))
      && (!filters.servicePackage || customer.packages.includes(filters.servicePackage))
      && (!filters.responsible || customer.responsible.toLocaleLowerCase("ru-RU").includes(filters.responsible.toLocaleLowerCase("ru-RU")))
      && (!myClients || customer.responsible === "Екатерина Смирнова");
  }), [filters, myClients, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visibleRows = filtered.slice(page * pageSize, (page + 1) * pageSize);
  const csv = useMemo(() => {
    const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
    return [
      ["Статус", "Название клиента", "Регион", "Пакет услуг", "Ответственный"],
      ...filtered.map((customer) => [customer.active ? "Активен" : "Неактивен", customer.name, customer.region, customer.packages.join(", ") || "Отсутствует", customer.responsible]),
    ].map((row) => row.map(quote).join(";")).join("\r\n");
  }, [filtered]);

  return <div>
    <PageHeading title={`Клиенты (${filtered.length})`} breadcrumbs={[{ label: "Клиенты" }]} />
    <section className="panel customer-directory customer-list-screen">
      <div className="customer-directory-toolbar">
        <div className="customer-directory-actions">
          <a className="secondary-button customer-excel-button" download="clients.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}><span className="customer-directory-asset customer-excel-asset" aria-hidden="true" />Открыть в Excel</a>
          <Link className="primary-button customer-create-button" href="/customers/new">Добавить нового клиента</Link>
        </div>
        <div className="customer-directory-search-actions">
          <button type="button" className="icon-button customer-filter-button" aria-label="Фильтры" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((value) => !value)}><span className="customer-directory-asset customer-filter-asset" aria-hidden="true" /></button>
          <form className="customer-search-box" onSubmit={(event) => { event.preventDefault(); setQuery(search.trim()); setPage(0); }}>
            <label className="customer-search-input"><span className="customer-directory-asset customer-search-asset" aria-hidden="true" /><input aria-label="Поиск клиентов" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Поиск" /></label>
            <button type="submit">Найти</button>
          </form>
        </div>
      </div>
      {filtersOpen && <form className="customer-filter-panel" onSubmit={(event) => { event.preventDefault(); setFilters(filterValues); setPage(0); }}>
        <label>Полное название<input value={filterValues.longName} onChange={(event) => setFilterValues((value) => ({ ...value, longName: event.target.value }))} /></label>
        <label>Короткое название<input value={filterValues.shortName} onChange={(event) => setFilterValues((value) => ({ ...value, shortName: event.target.value }))} /></label>
        <label>Адрес<input value={filterValues.address} onChange={(event) => setFilterValues((value) => ({ ...value, address: event.target.value }))} /></label>
        <label>Регион<input value={filterValues.region} onChange={(event) => setFilterValues((value) => ({ ...value, region: event.target.value }))} /></label>
        <label>Пакет услуг<select value={filterValues.servicePackage} onChange={(event) => setFilterValues((value) => ({ ...value, servicePackage: event.target.value }))}><option value="">Любой пакет</option>{[...new Set(demoRows.flatMap((customer) => customer.packages))].map((name) => <option key={name}>{name}</option>)}</select></label>
        <label>Ответственный<input value={filterValues.responsible} onChange={(event) => setFilterValues((value) => ({ ...value, responsible: event.target.value }))} /></label>
        <label className="customer-my-clients-filter"><input type="checkbox" checked={myClients} onChange={(event) => { setMyClients(event.target.checked); setPage(0); }} />Мои клиенты</label>
        <button className="primary-button">Применить фильтры</button>
        <button type="button" className="secondary-button" onClick={() => { setFilterValues(emptyFilters); setFilters(emptyFilters); setMyClients(false); setSearch(""); setQuery(""); setPage(0); }}>Сбросить</button>
      </form>}
      <div className="table-scroll"><table className="data-table customer-directory-table"><thead><tr><th className="customer-status-column">Статус</th><th className="customer-name-column">Название клиента</th><th className="customer-region-column">Регион</th><th className="customer-packages-column">Пакет услуг</th><th className="customer-manager-column">Ответственный</th></tr></thead><tbody>{visibleRows.map((customer) => <tr key={customer.id}>
        <td className="customer-status-column"><span className="customer-status" role="img" aria-label={customer.active ? "Активен" : "Неактивен"}>{customer.active ? <span className="customer-directory-asset customer-status-active" aria-hidden="true" /> : <span className="customer-status-disabled" aria-hidden="true" />}</span></td>
        <td className="customer-name-column"><Link className="customer-name" href={`/customers/${customer.id}`}>{customer.name}</Link></td>
        <td className="customer-region-column">{customer.region}</td>
        <td className="customer-packages-column"><div className="customer-package-list">{customer.packages.length ? customer.packages.map((name) => <span key={name} className="customer-package-badge">{name}</span>) : "Отсутствует"}</div></td>
        <td className="customer-manager-column">{customer.responsible}</td>
      </tr>)}</tbody></table>{!visibleRows.length && <p>Записи не найдены.</p>}</div>
      <div className="table-footer customer-directory-footer"><div className="customer-page-size"><span>Показать</span><select aria-label="Строк на странице" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(0); }}>{[10, 25, 50, 75, 100].map((size) => <option key={size} value={size}>{size}</option>)}</select><span>записей</span></div><nav className="customer-pagination" aria-label="Страницы клиентов"><button aria-label="Первая страница" disabled={!page} onClick={() => setPage(0)}>«</button><button aria-label="Предыдущая страница" disabled={!page} onClick={() => setPage((value) => Math.max(0, value - 1))}>‹</button>{Array.from({ length: pageCount }, (_, index) => index).filter((value) => value === 0 || value === page || value === pageCount - 1).map((pageNumber) => <button key={pageNumber} className={pageNumber === page ? "active" : ""} aria-current={pageNumber === page ? "page" : undefined} onClick={() => setPage(pageNumber)}>{pageNumber + 1}</button>)}<button aria-label="Следующая страница" disabled={page >= pageCount - 1} onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}>›</button><button aria-label="Последняя страница" disabled={page >= pageCount - 1} onClick={() => setPage(pageCount - 1)}>»</button></nav></div>
    </section>
  </div>;
}

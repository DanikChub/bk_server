"use client";
import "@/widgets/notifications/ui/notifications.css";
import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { CheckCheck, Search } from "lucide-react";
import { initialNotificationQuery, notificationCategoryColor, selectNotifications, type NotificationCategory, type NotificationInitialState, type NotificationQuery, type NotificationStatus, type UserNotification } from "@/entities/notification/model/notifications";
import { notificationCategories } from "@/entities/notification/model/mock";
import { useDemoNotifications } from "@/entities/notification/model/use-demo-notifications";
import { useDemoTicketSession } from "@/shared/lib/access/demo-ticket-session";
import { PageHeading } from "@/shared/ui/page-heading/page-heading";
import { Pagination } from "@/shared/ui/pagination/pagination";
import { paginateRows } from "@/shared/lib/pagination";
import { NotificationFilters, notificationStatusTabs } from "@/widgets/notifications/ui/notification-filters";
import { NotificationFeed } from "@/widgets/notifications/ui/notification-feed";
import { NotificationsTable } from "@/widgets/notifications/ui/notifications-table";
import { backend } from "@/entities/client-portal/api/http-repository";
import { PortalState, usePortal } from "@/entities/client-portal/model/portal-provider";
export function NotificationsPage({ initialState }: { initialState?: NotificationInitialState } = {}) {
  return process.env.NEXT_PUBLIC_DATA_MODE==='demo'?<DemoNotificationsPage initialState={initialState}/>:<LiveNotificationsPage initialState={initialState}/>;
}

export function ClientNotificationsPage({ initialState }: { initialState?: NotificationInitialState } = {}) {
  return <PortalState><ClientNotificationsContent initialState={initialState}/></PortalState>;
}

function ClientNotificationsContent({ initialState }: { initialState?: NotificationInitialState }) {
  const { data } = usePortal();
  if (!data) return null;
  const ticketIds = data.tickets.map(ticket => Number(ticket.id)).filter(id => Number.isSafeInteger(id) && id > 0);
  return process.env.NEXT_PUBLIC_DATA_MODE === "demo"
    ? <DemoClientNotificationsPage identityUserId={data.profile.id} ticketIds={ticketIds} initialState={initialState} />
    : <LiveNotificationsPage clientTicketIds={ticketIds} redirectThroughInbox initialState={initialState} />;
}

type ApiNotification = { Id: string; Title: string | null; Url: string | null; NotificationCategoryId: string | null; CategoryName?: string | null; CreatorFirstName?: string | null; CreatorLastName?: string | null; CreationTime: string; Seen: string | null; Rating?: number | null; Comment?: string | null };
type ApiCategory = { Id: string; Name: string | null; Style: string | null };
type ApiStatus = { Id: string; Status: number; Count: number };
type NotificationPage = { totalCount: number; items: ApiNotification[] };
type NotificationPageProps = { initialState?: NotificationInitialState };

function LiveNotificationsPage({ clientTicketIds, redirectThroughInbox = false, initialState }: { clientTicketIds?: number[]; redirectThroughInbox?: boolean } & NotificationPageProps = {}) {
  const pathname = usePathname();
  const employee = pathname.startsWith("/employee/");
  const client = pathname.startsWith("/client/");
  const [query, setQuery] = useState<NotificationQuery>(() => ({ ...initialNotificationQuery, status: initialState?.status ?? (client ? "unread" : "all"), statusId: initialState?.statusId, categoryId: initialState?.categoryId ?? "", title: initialState?.title ?? "" }));
  const [search, setSearch] = useState(initialState?.title ?? "");
  const [page, setPage] = useState(initialState?.page ?? 1);
  const [pageSize, setPageSize] = useState(10);
  const [selected, setSelected] = useState<string[]>([]);
  const [rows, setRows] = useState<UserNotification[]>([]);
  const [total, setTotal] = useState(0);
  const [categories, setCategories] = useState<NotificationCategory[]>([]);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [counts, setCounts] = useState<Record<NotificationStatus, number>>({ unread: 0, read: 0, all: 0 });
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [settledRequest, setSettledRequest] = useState("");
  const listPath = useMemo(() => {
    const params = query.statusId
      ? new URLSearchParams({ statusId: query.statusId, skip: String((page - 1) * pageSize), take: String(pageSize) })
      : new URLSearchParams({ read: query.status === "unread" ? "false" : query.status === "read" ? "true" : "all", skip: String((page - 1) * pageSize), take: String(pageSize) });
    if (query.categoryId) params.set("categoryId", query.categoryId);
    if (query.title) params.set("search", query.title);
    return `notifications?${params}`;
  }, [page, pageSize, query]);
  const request = `${revision}:${listPath}`;
  const loading = settledRequest !== request;

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      backend<ApiCategory[]>("notifications/categories", "GET", undefined, controller.signal),
      backend<ApiStatus[]>("notifications/statuses", "GET", undefined, controller.signal),
      backend<NotificationPage>(listPath, "GET", undefined, controller.signal),
    ]).then(async ([categoryRows, statusRows, result]) => {
      const mappedCategories = categoryRows.map(category => ({ id: category.Id, name: category.Name ?? "Без категории", color: notificationCategoryColor(category.Style) }));
      setCategories(mappedCategories);
      const categoryCountEntries = await Promise.all(mappedCategories.map(async category => {
        const params = new URLSearchParams({ read: "false", categoryId: category.id });
        const count = await backend<{ totalCount: number }>(`notifications/count?${params}`, "GET", undefined, controller.signal);
        return [category.id, count.totalCount] as const;
      }));
      if (controller.signal.aborted) return;
      setCategoryCounts(Object.fromEntries(categoryCountEntries));
      setCounts({
        unread: statusRows.find(status => status.Status === 0)?.Count ?? 0,
        read: statusRows.find(status => status.Status === 1)?.Count ?? 0,
        all: statusRows.find(status => status.Status === 2)?.Count ?? statusRows.reduce((sum, status) => sum + (status.Status < 2 ? status.Count : 0), 0),
      });
      if (query.statusId) {
        const status = statusRows.find(item => item.Id === query.statusId)?.Status;
        if (status !== undefined) setQuery(current => current.statusId === query.statusId ? { ...current, status: status === 1 ? "read" : status === 2 ? "all" : "unread", statusId: undefined } : current);
      }
      setRows(result.items.map(item => ({ id: item.Id, identityUserId: "", title: item.Title ?? "", url: item.Url, categoryId: item.NotificationCategoryId, categoryName: item.CategoryName ?? null, creatorName: [item.CreatorFirstName, item.CreatorLastName].filter(Boolean).join(" ") || null, createdAt: item.CreationTime, seen: item.Seen, rating: item.Rating ?? null, ratingComment: item.Comment ?? null })));
      setTotal(result.totalCount);
      setError("");
      setSettledRequest(request);
    }).catch(reason => {
      if (!controller.signal.aborted) {
        setError(reason instanceof Error ? reason.message : "Не удалось загрузить уведомления.");
        setSettledRequest(request);
      }
    });
    return () => controller.abort();
  }, [listPath, query.statusId, request]);

  const selectable = (loading ? [] : rows).filter(row => row.seen === null).map(row => row.id);
  const currentSelected = selected.filter(id => selectable.includes(id));
  const title = notificationStatusTabs.find(tab => tab.id === query.status)!.label;
  const loadError = error && <div role="alert">
    <p>{error}</p>
    <button type="button" className="secondary-button" onClick={() => setRevision(value => value + 1)}>Повторить загрузку</button>
  </div>;
  function update(patch: Partial<NotificationQuery>) { setQuery(current => ({ ...current, ...patch })); setPage(1); setSelected([]); }
  async function markRead(ids: string[]) {
    try {
      await Promise.all(ids.map(id => backend(`notifications/${id}/read`, "POST", {})));
      setSelected(current => current.filter(id => !ids.includes(id)));
      setNotice("Уведомления отмечены прочитанными.");
      setRevision(value => value + 1);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "Не удалось отметить уведомления прочитанными.");
    }
  }

  return <div><PageHeading title={client ? "Мои уведомления" : `Уведомления (${counts.unread})`} breadcrumbs={[{ label: "Уведомления" }]} />
    {!client ? <>
      {!loading && error ? loadError : <NotificationFeed loading={loading} rows={rows} categories={categories} categoryCounts={categoryCounts} unreadCount={counts.unread} activeCategoryId={query.categoryId} search={search} redirectThroughInbox ticketsHref={employee ? "/employee/tickets" : "/tickets"} onCategory={categoryId => update({ categoryId })} onSearchChange={setSearch} onSearch={() => update({ title: search })} onOpen={() => {}} />}
      <Pagination page={page} pageCount={Math.max(1, Math.ceil(total / pageSize))} pageSize={pageSize} total={total} navigationLabel="Страницы уведомлений" onPageChange={value => { setPage(value);setSelected([]); }} onPageSizeChange={value => { setPageSize(value);setPage(1);setSelected([]); }} />
      <p className="notifications-notice" role="status">{notice}</p>
    </> : <>
      <div className="notifications-layout"><NotificationFilters query={query} counts={counts} categories={categories} onStatus={status => update({ status })} onCategory={categoryId => update({ categoryId })} />
        <section className="panel notifications-panel" aria-label="Список уведомлений"><div className="notifications-toolbar"><h2>{title} ({total})</h2>
          <form className="notification-search" onSubmit={event => { event.preventDefault(); update({ title: search }); }}><Search size={15} aria-hidden="true" /><input aria-label="Поиск по заголовку уведомления" placeholder="Поиск по уведомлениям" value={search} onChange={event => setSearch(event.target.value)} /><button className="primary-button">Найти</button></form>
        </div><div className="notification-bulk-actions"><label><input type="checkbox" aria-label="Выбрать непрочитанные уведомления на этой странице" disabled={selectable.length === 0} checked={selectable.length > 0 && currentSelected.length === selectable.length} onChange={() => setSelected(currentSelected.length === selectable.length ? [] : selectable)} />Выбрать на странице</label><button className="secondary-button" disabled={currentSelected.length === 0} onClick={() => void markRead(currentSelected)}><CheckCheck size={14} />Отметить выбранные прочитанными</button>{(query.title || query.categoryId) && <button className="notification-reset" onClick={() => { setSearch("");update({ title: "", categoryId: "" }); }}>Сбросить поиск и категорию</button>}</div>
          {loading ? <p role="status">Загружаем уведомления…</p> : error ? loadError : <NotificationsTable rows={rows} categories={categories} selected={currentSelected} ticketsHref={client ? "/client/tickets" : employee ? "/employee/tickets" : "/tickets"} ticketIds={client ? clientTicketIds : undefined} redirectThroughInbox={redirectThroughInbox} onSelect={id => setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])} onRead={ids => void markRead(ids)} />}
          <Pagination page={page} pageCount={Math.max(1, Math.ceil(total / pageSize))} pageSize={pageSize} total={total} navigationLabel="Страницы уведомлений" onPageChange={value => { setPage(value);setSelected([]); }} onPageSizeChange={value => { setPageSize(value);setPage(1);setSelected([]); }} />
        </section>
      </div>
      <p className="notifications-notice" role="status">{notice}</p>
    </>}
  </div>;
}
function DemoNotificationsPage({ initialState }: NotificationPageProps) {
  const { session, employee } = useDemoTicketSession();
  const { rows, counts, markRead } = useDemoNotifications(session.userId);
  const [query, setQuery] = useState<NotificationQuery>(() => ({ ...initialNotificationQuery, status: initialState?.status ?? "all", statusId: initialState?.statusId, categoryId: initialState?.categoryId ?? "", title: initialState?.title ?? "" }));
  const [search, setSearch] = useState(initialState?.title ?? "");
  const [page, setPage] = useState(initialState?.page ?? 1);
  const [pageSize, setPageSize] = useState(10);
  const [notice, setNotice] = useState("");
  const matching = selectNotifications(rows, session.userId, query);
  const pagination = paginateRows(matching, page, pageSize);
  const categoryCounts = Object.fromEntries(notificationCategories.map(category => [category.id, rows.filter(row => row.categoryId === category.id && row.seen === null).length]));
  function update(patch: Partial<NotificationQuery>) { setQuery(current => ({ ...current, ...patch }));setPage(1); }
  function read(ids: string[]) {
    const stored = markRead(ids);
    setNotice(stored ? "Уведомления отмечены прочитанными." : "Прочтение отмечено до обновления страницы: браузер не разрешает сохранять данные.");
  }
  return <div><PageHeading title={`Уведомления (${counts.unread})`} breadcrumbs={[{ label: "Уведомления" }]} />
    <NotificationFeed rows={pagination.rows} categories={notificationCategories} categoryCounts={categoryCounts} unreadCount={counts.unread} activeCategoryId={query.categoryId} search={search} ticketsHref={employee ? "/employee/tickets" : "/tickets"} onCategory={categoryId => update({ categoryId })} onSearchChange={setSearch} onSearch={() => update({ title: search })} onOpen={row => { if (row.seen === null) read([row.id]); }} />
    <Pagination page={pagination.currentPage} pageCount={pagination.pageCount} pageSize={pageSize} total={matching.length} navigationLabel="Страницы уведомлений" onPageChange={setPage} onPageSizeChange={value => { setPageSize(value);setPage(1); }} />
    <p className="notifications-notice" role="status">{notice || "Демонстрационный режим · прочтение сохраняется отдельно для текущего пользователя в этом браузере."}</p>
    </div>;
}

function DemoClientNotificationsPage({ identityUserId, ticketIds, initialState }: { identityUserId: string; ticketIds: number[] } & NotificationPageProps) {
  const { rows, counts, markRead } = useDemoNotifications(identityUserId);
  const [query, setQuery] = useState<NotificationQuery>(() => ({ ...initialNotificationQuery, status: initialState?.status ?? "unread", categoryId: initialState?.categoryId ?? "", title: initialState?.title ?? "" }));
  const [search, setSearch] = useState(initialState?.title ?? "");
  const [page, setPage] = useState(initialState?.page ?? 1);
  const [pageSize, setPageSize] = useState(10);
  const [selected, setSelected] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const matching = selectNotifications(rows, identityUserId, query);
  const pagination = paginateRows(matching, page, pageSize);
  const selectable = pagination.rows.filter(row => row.seen === null).map(row => row.id);
  const currentSelected = selected.filter(id => selectable.includes(id));
  const title = notificationStatusTabs.find(tab => tab.id === query.status)!.label;
  function update(patch: Partial<NotificationQuery>) { setQuery(current => ({ ...current, ...patch })); setPage(1); setSelected([]); }
  function read(ids: string[]) {
    const stored = markRead(ids);
    setSelected(current => current.filter(id => !ids.includes(id)));
    setNotice(stored ? "Уведомления отмечены прочитанными." : "Прочтение отмечено до обновления страницы: браузер не разрешает сохранять данные.");
  }
  return <div><PageHeading title="Мои уведомления" breadcrumbs={[{ label: "Уведомления" }]} />
    <div className="notifications-layout"><NotificationFilters query={query} counts={counts} categories={notificationCategories} onStatus={status => update({ status })} onCategory={categoryId => update({ categoryId })} />
      <section className="panel notifications-panel" aria-label="Список уведомлений"><div className="notifications-toolbar"><h2>{title} ({matching.length})</h2>
        <form className="notification-search" onSubmit={event => { event.preventDefault(); update({ title: search }); }}><Search size={15} aria-hidden="true" /><input aria-label="Поиск по заголовку уведомления" placeholder="Поиск по уведомлениям" value={search} onChange={event => setSearch(event.target.value)} /><button className="primary-button">Найти</button></form>
      </div><div className="notification-bulk-actions"><label><input type="checkbox" aria-label="Выбрать непрочитанные уведомления на этой странице" disabled={selectable.length === 0} checked={selectable.length > 0 && currentSelected.length === selectable.length} onChange={() => setSelected(currentSelected.length === selectable.length ? [] : selectable)} />Выбрать на странице</label><button className="secondary-button" disabled={currentSelected.length === 0} onClick={() => read(currentSelected)}><CheckCheck size={14} />Отметить выбранные прочитанными</button>{(query.title || query.categoryId) && <button className="notification-reset" onClick={() => { setSearch("");update({ title: "", categoryId: "" }); }}>Сбросить поиск и категорию</button>}</div>
        <NotificationsTable rows={pagination.rows} categories={notificationCategories} selected={currentSelected} ticketsHref="/client/tickets" ticketIds={ticketIds} onSelect={id => setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])} onRead={read} />
        <Pagination page={pagination.currentPage} pageCount={pagination.pageCount} pageSize={pageSize} total={matching.length} navigationLabel="Страницы уведомлений" onPageChange={value => { setPage(value);setSelected([]); }} onPageSizeChange={value => { setPageSize(value);setPage(1);setSelected([]); }} />
      </section></div><p className="notifications-notice" role="status">{notice}</p>
    </div>;
}

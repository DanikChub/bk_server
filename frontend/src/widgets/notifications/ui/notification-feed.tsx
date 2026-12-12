import Link from "next/link";
import { Bell, Contact, MessageSquare, Search, Star, UserRound } from "lucide-react";
import { groupNotificationsByDate, notificationTicketHref, type NotificationCategory, type UserNotification } from "@/entities/notification/model/notifications";

type Props = {
  rows: UserNotification[];
  categories: NotificationCategory[];
  categoryCounts: Record<string, number>;
  unreadCount: number;
  activeCategoryId: string;
  search: string;
  loading?: boolean;
  redirectThroughInbox?: boolean;
  ticketsHref?: "/tickets" | "/employee/tickets";
  onCategory: (id: string) => void;
  onSearchChange: (value: string) => void;
  onSearch: () => void;
  onOpen: (row: UserNotification) => void;
};

function categoryIcon(name: string) {
  if (/оценк/i.test(name)) return Star;
  if (/клиент/i.test(name)) return Contact;
  if (/сотрудник/i.test(name)) return UserRound;
  if (/сообщен/i.test(name)) return MessageSquare;
  return Bell;
}

function initials(name: string | null | undefined) {
  const parts = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  return parts.slice(0, 2).map(part => part[0]?.toLocaleUpperCase("ru-RU")).join("") || "";
}

function time(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit" }).format(date) : "";
}

export function NotificationFeed({ rows, categories, categoryCounts, unreadCount, activeCategoryId, search, loading = false, redirectThroughInbox = false, ticketsHref = "/tickets", onCategory, onSearchChange, onSearch, onOpen }: Props) {
  const groups = groupNotificationsByDate(rows);
  const visibleCategories = categories.filter(category => category.name.trim());
  return <section className="notification-feed" aria-label="Лента уведомлений">
    <form className="notification-feed-search" onSubmit={event => { event.preventDefault(); onSearch(); }}>
      <label htmlFor="notification-feed-search">
        <Search size={14} aria-hidden="true" />
        <span className="sr-only">Поиск по заголовку уведомления</span>
        <input id="notification-feed-search" placeholder="Поиск" value={search} onChange={event => onSearchChange(event.target.value)} />
      </label>
      <button type="submit" className="primary-button">Найти</button>
    </form>
    <aside className="notification-feed-nav" aria-label="Категории уведомлений">
      <button className={`notification-feed-category ${activeCategoryId ? "" : "is-active"}`} aria-pressed={!activeCategoryId} onClick={() => onCategory("") }>
        <Bell size={14} aria-hidden="true" /><span>Все уведомления</span>{unreadCount > 0 && <strong>{unreadCount}</strong>}
      </button>
      {visibleCategories.map(category => {
        const Icon = categoryIcon(category.name);
        return <button key={category.id} className={`notification-feed-category ${activeCategoryId === category.id ? "is-active" : ""}`} aria-pressed={activeCategoryId === category.id} onClick={() => onCategory(category.id)}>
          <Icon size={14} aria-hidden="true" /><span>{category.name}</span>{(categoryCounts[category.id] ?? 0) > 0 && <strong>{categoryCounts[category.id]}</strong>}
        </button>;
      })}
    </aside>
    <div className="notification-feed-main">
      <div className="notification-feed-timeline" role="region" aria-label="Уведомления по датам" tabIndex={0}>
        {loading ? <p className="notification-feed-empty" role="status">Загружаем уведомления…</p> : groups.length ? groups.map(group => <section key={group.key} className="notification-feed-day" aria-label={group.label}>
          <h2>{group.label}</h2>
          <div className="notification-feed-items">
            {group.rows.map(row => {
              const category = visibleCategories.find(item => item.id === row.categoryId);
              const Icon = categoryIcon(category?.name ?? "");
              const href = redirectThroughInbox
                ? `/Inbox?handler=Redirect&id=${encodeURIComponent(row.id)}`
                : notificationTicketHref(row.url, ticketsHref);
              return <article className={`notification-feed-item ${row.seen === null ? "is-unread" : ""}`} key={row.id}>
                <div className="notification-feed-item-kind"><Icon size={13} aria-hidden="true" />{category?.name ?? "Уведомление"}</div>
                <div className="notification-feed-card">
                  <span className="notification-feed-avatar" aria-hidden="true">{initials(row.creatorName)}</span>
                  <div className="notification-feed-copy">
                    <p className={`notification-feed-message${typeof row.rating === "number" && Number.isFinite(row.rating) ? " has-rating" : ""}`}>
                      <span className="notification-feed-message-text">{row.seen === null && <span className="sr-only">Непрочитанное уведомление. </span>}{row.creatorName && <strong>{row.creatorName} </strong>}{href ? <Link href={href} onClick={redirectThroughInbox ? undefined : () => onOpen(row)}>{row.title || "Открыть заявку"}</Link> : row.title}</span>
                      {typeof row.rating === "number" && Number.isFinite(row.rating) && <span className="notification-rating-stars" role="img" aria-label={`Оценка ${row.rating} из 5`}>
                        {[1, 2, 3, 4, 5].map(star => <span className={row.rating! >= star ? "is-filled" : row.rating! >= star - 0.5 ? "is-half" : ""} key={star}>★</span>)}
                      </span>}
                    </p>
                    {row.ratingComment && <p className="notification-rating-comment">{row.ratingComment}</p>}
                  </div>
                  <time dateTime={row.createdAt}>{time(row.createdAt)}</time>
                </div>
              </article>;
            })}
          </div>
        </section>) : <p className="notification-feed-empty">Уведомлений нет.</p>}
      </div>
    </div>
  </section>;
}

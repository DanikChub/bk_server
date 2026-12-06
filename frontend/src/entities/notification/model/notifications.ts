export type NotificationStatus = "unread" | "read" | "all";
export type NotificationCategory = { id: string; name: string; color: string };
export type UserNotification = {
  id: string;
  identityUserId: string;
  title: string;
  url: string | null;
  categoryId: string | null;
  categoryName?: string | null;
  creatorName?: string | null;
  rating?: number | null;
  ratingComment?: string | null;
  createdAt: string;
  seen: string | null;
};
export type NotificationQuery = { status: NotificationStatus; statusId?: string; categoryId: string; title: string };
export type NotificationInitialState = Pick<NotificationQuery, "status" | "categoryId" | "title"> & { statusId?: string; page: number };
export type NotificationReadState = Record<string, string>;
export const initialNotificationQuery: NotificationQuery = { status: "unread", categoryId: "", title: "" };

export function notificationInitialStateFromSearchParams(searchParams: Record<string, string | string[] | undefined>): NotificationInitialState | undefined {
  const first = (...keys: string[]) => {
    for (const key of keys) {
      const value = searchParams[key];
      if (typeof value === "string") return value;
      if (Array.isArray(value) && value.length) return value[0] ?? "";
    }
    return "";
  };
  if (!["status", "statusId", "NotificationStatusId", "categoryId", "category", "NotificationCategoryId", "title", "search", "Title", "page", "skipPage"].some(key => searchParams[key] !== undefined)) return undefined;
  const requestedStatus = first("status");
  const status: NotificationStatus = requestedStatus === "read" || requestedStatus === "all" ? requestedStatus : "unread";
  const pageValue = first("page");
  const skipPageValue = first("skipPage");
  const requestedPage = Number(pageValue);
  const legacyPage = Number(skipPageValue);
  const page = Number.isSafeInteger(requestedPage) && requestedPage >= 1
    ? requestedPage
    : Number.isSafeInteger(legacyPage) && legacyPage >= 0 ? legacyPage + 1 : 1;
  const statusId = first("statusId", "NotificationStatusId");
  return {
    status,
    ...(statusId ? { statusId } : {}),
    categoryId: first("categoryId", "category", "NotificationCategoryId"),
    title: first("search", "title", "Title"),
    page,
  };
}

export function groupNotificationsByDate(rows: UserNotification[], locale = "ru-RU", timeZone = "Europe/Moscow") {
  const groups = new Map<string, { key: string; label: string; rows: UserNotification[] }>();
  const dateFormatter = new Intl.DateTimeFormat(locale, { timeZone, day: "numeric", month: "long", year: "numeric" });
  for (const row of rows) {
    const date = new Date(row.createdAt);
    if (!Number.isFinite(date.getTime())) continue;
    const key = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
    let group = groups.get(key);
    if (!group) {
      group = { key, label: dateFormatter.format(date), rows: [] };
      groups.set(key, group);
    }
    group.rows.push(row);
  }
  return [...groups.values()];
}

const notificationColors: Record<string, string> = {
  info: "#dbeafe",
  warning: "#fef3c7",
  success: "#dcfce7",
  danger: "#fee2e2",
  muted: "#e5e7eb",
};
const namedNotificationColors = new Set([
  "aqua", "black", "blue", "fuchsia", "gray", "green", "lime", "maroon",
  "navy", "olive", "orange", "purple", "red", "silver", "teal", "white", "yellow",
]);

export function notificationCategoryColor(style: string | null): string {
  if (!style?.trim()) return "#e8eaf0";
  const value = style.trim();
  const token = notificationColors[value.toLowerCase()];
  if (token) return token;

  // The legacy Razor view constructs `background-${Style}`. Its stored value
  // is commonly the suffix `color: ...`; also accept a full declaration or a
  // direct color for records created outside that convention.
  const declaration = /^(?:color|background(?:-color)?)\s*:\s*([^;]+)\s*;?$/i.exec(value);
  const color = (declaration?.[1] ?? value).trim().toLowerCase();
  if (
    /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(color) ||
    /^rgba?\(\s*[\d.%]+(?:\s*,\s*[\d.%]+){2,3}\s*\)$/i.test(color) ||
    /^hsla?\(\s*[\d.]+(?:deg|rad|turn)?\s*,\s*[\d.]+%\s*,\s*[\d.]+%(?:\s*,\s*[\d.]+%?)?\s*\)$/i.test(color) ||
    namedNotificationColors.has(color)
  ) return color;

  return "#e8eaf0";
}

export function isNotificationReadState(value: unknown): value is NotificationReadState {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && Object.entries(value).every(([id, date]) => id.length > 0 && typeof date === "string" && Number.isFinite(Date.parse(date)));
}

export function notificationsForUser(rows: UserNotification[], identityUserId: string, seen: NotificationReadState = {}): UserNotification[] {
  if (!identityUserId) return [];
  return rows.filter(row => row.identityUserId === identityUserId).map(row => ({ ...row, seen: seen[row.id] ?? row.seen }));
}

export function selectNotifications(rows: UserNotification[], identityUserId: string, query: NotificationQuery): UserNotification[] {
  const title = query.title.trim().toLocaleLowerCase("ru-RU");
  return notificationsForUser(rows, identityUserId).filter(row =>
    (query.status === "all" || (query.status === "read" ? row.seen !== null : row.seen === null))
    && (!query.categoryId || row.categoryId === query.categoryId)
    && (!title || row.title.toLocaleLowerCase("ru-RU").includes(title))
  ).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id));
}

export function notificationCounts(rows: UserNotification[], identityUserId: string) {
  const own = notificationsForUser(rows, identityUserId);
  const unread = own.filter(row => row.seen === null).length;
  return { all: own.length, unread, read: own.length - unread };
}

export function markNotificationsRead(rows: UserNotification[], identityUserId: string, state: NotificationReadState, ids: readonly string[], now: string): NotificationReadState {
  if (!Number.isFinite(Date.parse(now))) throw new Error("Некорректная дата прочтения.");
  const selected = new Set(ids);
  const next = { ...state };
  for (const row of notificationsForUser(rows, identityUserId, state)) {
    if (selected.has(row.id) && row.seen === null) next[row.id] = now;
  }
  return next;
}

// Map legacy redirects to existing card routes, without accepting arbitrary URLs.
export function notificationTicketHref(url: string | null, ticketsHref: "/tickets" | "/employee/tickets" | "/client/tickets", ticketIds?: readonly number[]): string | null {
  if (!url || /[\\\u0000-\u001f]/.test(url)) return null;
  if (ticketsHref === "/client/tickets") {
    const query = /^\/client\/ticket\?([^#]+)(#messages)?$/i.exec(url);
    if (!query) return null;
    const params = new URLSearchParams(query[1]);
    const ids = params.getAll("id");
    const id = ids[0];
    const numericId = Number(id);
    return ids.length === 1 && id && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(numericId) && (!ticketIds || ticketIds.includes(numericId))
      ? `/client/ticket?id=${id}${query[2] ?? ""}`
      : null;
  }
  const match = /^\/(?:employee\/)?tickets\/(?:details\/|detailsMessage\/)?([1-9]\d*)(?:\?[^#]*)?(#messages)?$/i.exec(url);
  if (!match) return null;
  const id = Number(match[1]);
  const messageAnchor = match[2] || /\/detailsMessage\//i.test(url) ? "#messages" : "";
  return Number.isSafeInteger(id) && (!ticketIds || ticketIds.includes(id)) ? `${ticketsHref}/${id}${messageAnchor}` : null;
}

export function notificationRedirectDestination(url: string | null, client: boolean): string {
  const fallback = client ? "/client/notifications" : "/notifications";
  if (!url || /[\\\u0000-\u001f]/.test(url) || url.startsWith("//")) return fallback;
  if (client) return notificationTicketHref(url, "/client/tickets") ?? fallback;
  const destination = notificationTicketHref(url, url.startsWith("/employee/") ? "/employee/tickets" : "/tickets");
  return destination ?? fallback;
}

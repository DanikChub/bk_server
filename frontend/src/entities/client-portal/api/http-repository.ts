import type {
  CreatePortalEvent,
  PortalCalendarData,
  PortalEvent,
  PortalRepository,
  PortalSnapshot,
  PortalTicket,
  PortalTicketConversation,
  SaveQuestion,
} from "../model/types";

export async function backend<T>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch("/api/v1/" + path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    signal,
    headers:
      body instanceof FormData
        ? undefined
        : body === undefined
          ? undefined
          : { "Content-Type": "application/json" },
    body:
      body instanceof FormData
        ? body
        : body === undefined
          ? undefined
          : JSON.stringify(body),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error?.message ?? "Сервер недоступен");
  }
  return response.json();
}
export async function nestBackend<T>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch("/api/nest/" + path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    signal,
    headers:
      body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(
      result?.message ?? result?.error?.message ?? "Сервер недоступен",
    );
  return result as T;
}
let snapshot: PortalSnapshot | null = null;
function localDate(value: unknown): string {
  const date = new Date(String(value));
  if (!Number.isFinite(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function calendarMonthRange(month: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) throw new Error("Некорректный месяц календаря.");
  const year = Number(match[1]),
    monthNumber = Number(match[2]);
  if (monthNumber < 1 || monthNumber > 12)
    throw new Error("Некорректный месяц календаря.");
  const start = new Date(year, monthNumber - 1, 1),
    eventStart = new Date(start.getTime() - 1),
    eventEnd = new Date(year, monthNumber, 1),
    summaryEnd = new Date(year, monthNumber, 0, 23, 59, 59, 999);
  return { start, eventStart, eventEnd, summaryEnd };
}
function mapCalendarEvent(row: Record<string, unknown>): PortalEvent {
  let extra: Record<string, unknown> = {};
  try {
    const source = row.ExtraProperties;
    extra =
      typeof source === "string"
        ? JSON.parse(source)
        : source && typeof source === "object"
          ? (source as Record<string, unknown>)
          : {};
  } catch {
    /* Keep legacy malformed metadata empty. */
  }
  return {
    id: String(row.Id ?? ""),
    date: localDate(row.EventDate),
    title: String(row.Title ?? ""),
    ...(row.TicketId == null ? {} : { ticketId: String(row.TicketId) }),
    completed: Boolean(extra.completed),
    important: Number(row.EventType) === 1,
  };
}
const materialCache = new Map<
  string,
  {
    expires: number;
    value: Promise<
      PromiseSettledResult<{ items: Record<string, unknown>[] }>[]
    >;
  }
>();
async function load(
  signal?: AbortSignal,
  options?: { includeContent?: boolean },
) {
  const value = await nestBackend<PortalSnapshot>(
    "portal",
    "GET",
    undefined,
    signal,
  );
  if (options?.includeContent === false) {
    snapshot = value;
    return value;
  }
  let cached = materialCache.get(value.profile.id);
  if (!cached || cached.expires < Date.now()) {
    const timeout = AbortSignal.timeout(5000);
    const refreshed = {
      expires: Date.now() + 300_000,
      value: Promise.allSettled(
        ["articles", "news"].map((kind) =>
          nestBackend<{ items: Record<string, unknown>[] }>(
            `content/${kind}?page=0&take=5`,
            "GET",
            undefined,
            timeout,
          ),
        ),
      ),
    };
    materialCache.set(value.profile.id, refreshed);
    if (materialCache.size > 10)
      materialCache.delete(materialCache.keys().next().value!);
    cached = refreshed;
  }
  const results = await cached.value;
  if (signal?.aborted) throw signal.reason;
  if (results.some((r) => r.status === "rejected"))
    cached.expires = Math.min(cached.expires, Date.now() + 30_000);
  const contentRows = (index: number) => {
    const result = results[index];
    return result.status === "fulfilled" && Array.isArray(result.value.items)
      ? result.value.items
      : [];
  };
  const map = (item: Record<string, unknown>, kind: string) => {
    const attrs = (item.attributes ?? item) as Record<string, unknown>;
    const slug = attrs.slug ?? attrs.Slug;
    const path =
      typeof slug === "string" && slug
        ? `${kind === "news" ? "news" : "posts"}/${slug.split("/").map(encodeURIComponent).join("/")}`
        : undefined;
    return {
      id: kind + "-" + String(item.id ?? item.Id),
      title: String(attrs.title ?? attrs.Title ?? ""),
      body: String(attrs.text ?? attrs.Text ?? attrs.body ?? ""),
      icon: "a9517.png",
      url: path ? `https://bk.kv34.ru/${path}` : undefined,
    };
  };
  value.content = {
    articles: contentRows(0).map((item) => map(item, "article")),
    news: contentRows(1).map((item) => map(item, "news")),
  };
  const [articles, news] = results;
  value.contentErrors = {
    articles: articles.status === "rejected" ? "Материалы библиотеки временно недоступны." : undefined,
    news: news.status === "rejected" ? "Новости временно недоступны." : undefined,
  };
  snapshot = value;
  return value;
}
async function ticket(id: string): Promise<PortalTicket> {
  const value = (await load(undefined, { includeContent: false })).tickets.find(
    (t) => t.id === id,
  );
  if (!value) throw new Error("Заявка не найдена");
  return value;
}
async function nestCommand<T>(
  path: string,
  data: unknown,
  files: File[],
): Promise<T> {
  if (!files.length) return nestBackend<T>(path, "POST", data);
  const body: BodyInit = files.length
    ? (() => {
        const form = new FormData();
        form.set("data", JSON.stringify(data));
        for (const file of files) form.append("files", file);
        return form;
      })()
    : JSON.stringify(data);
  const response = await fetch("/api/nest/" + path, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: files.length ? undefined : { "Content-Type": "application/json" },
    body,
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.message ?? "Сервер недоступен");
  }
  return response.json();
}
async function question(input: SaveQuestion) {
  if (!input.ticketTypeId) throw new Error("Выберите тип заявки.");
  if (!input.contractId && !input.id)
    throw new Error("Нет действующего договора.");
  const body = {
    subject: input.subject,
    description: input.description,
    ticketTypeId: input.ticketTypeId,
    ticketSectionId: input.ticketSectionId,
    contractId: input.contractId,
    draft: input.draft,
  };
  const result = await nestCommand<{ Id: string }>(
    input.id ? `tickets/${input.id}/draft` : "tickets",
    body,
    input.files,
  );
  return ticket(String(result.Id));
}
export const httpPortalRepository: PortalRepository = {
  load,
  saveQuestion: question,
  loadTicketConversation(ticketId, signal) {
    return nestBackend<PortalTicketConversation>(
      `portal/tickets/${encodeURIComponent(ticketId)}/conversation`,
      "GET",
      undefined,
      signal,
    );
  },
  async loadCalendar(month, signal) {
    const { start, eventStart, eventEnd, summaryEnd } = calendarMonthRange(month);
    const query = (from: Date, to: Date) =>
      `start=${encodeURIComponent(from.toISOString())}&end=${encodeURIComponent(to.toISOString())}`;
    const countsQuery = `startDate=${encodeURIComponent(start.toISOString())}&endDate=${encodeURIComponent(summaryEnd.toISOString())}`;
    const [events, summary] = await Promise.all([
      nestBackend<Record<string, unknown>[]>(
        `events?${query(eventStart, eventEnd)}`,
        "GET",
        undefined,
        signal,
      ),
      nestBackend<PortalCalendarData["summary"]>(
        `calendars/count-days?${countsQuery}`,
        "GET",
        undefined,
        signal,
      ),
    ]);
    return { events: events.map(mapCalendarEvent), summary };
  },
  async reply(id, text, files) {
    await nestCommand(`tickets/${id}/reply`, { description: text }, files);
    return ticket(id);
  },
  async setFavorite(id, favorite) {
    await nestBackend(`tickets/${id}/favorite`, "POST", { favorite });
    return ticket(id);
  },
  async rate(id, rating, comment) {
    await nestBackend(`tickets/${id}/rating`, "POST", { rating, comment });
    return ticket(id);
  },
  async updateProfile(input) {
    return nestBackend("portal/profile", "PATCH", input);
  },
  async updateAvatar(file) {
    const form = new FormData();
    form.set("file", file);
    const response = await fetch("/api/nest/portal/avatar", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      body: form,
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new Error(result?.message ?? "Не удалось обновить изображение");
    }
    return (await load()).profile;
  },
  async createEvent(input: CreatePortalEvent) {
    const event = await nestBackend<Record<string, unknown>>(
      "portal/events",
      "POST",
      input,
    );
    return mapCalendarEvent(event);
  },
  async setEventCompleted(id, completed) {
    return nestBackend(`portal/events/${id}`, "POST", { completed });
  },
  async requestRenewal(contractId, description, files) {
    await nestCommand("portal/renewals", { contractId, description }, files);
    await load();
  },
  async downloadAttachment(id) {
    const data = snapshot ?? (await load());
    const owner = data.tickets.find(
      (t) =>
        t.attachments.some((f) => f.id === id) ||
        t.messages.some((m) => m.attachments.some((f) => f.id === id)),
    );
    if (!owner) throw new Error("Файл недоступен");
    const response = await fetch(`/api/nest/tickets/${owner.id}/files/${id}`, {
      credentials: "same-origin",
    });
    if (!response.ok) throw new Error("Не удалось скачать файл");
    return response.blob();
  },
};

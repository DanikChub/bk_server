import type { Specialist, Ticket } from "@/entities/ticket/model/types";

export const ticketTabs = [
  { id: "mine", label: "Мои заявки" },
  { id: "new", label: "Новые" },
  { id: "active", label: "В работе" },
  { id: "reopened", label: "Возобновленные" },
  { id: "closed", label: "Закрытые" },
  { id: "all", label: "Все" },
  { id: "favorites", label: "Избранное" },
] as const;
export type TicketTab = typeof ticketTabs[number]["id"];
export function ticketPageHeading(label: string, count: number | undefined) {
  return `${label} (${count ?? "…"})`;
}
export function formatTicketCreationDate(value: string) {
  return new Date(value).toLocaleDateString("ru-RU");
}
export function isStaffTicketOverdue(status: string, dueDate: string, now: number) {
  const deadline = Date.parse(dueDate);
  return Boolean(status) && !["answered", "draft"].includes(status.toLowerCase()) &&
    Number.isFinite(deadline) && deadline < now;
}
export function ticketStatusIconFile(statusName: string | null | undefined) {
  if (statusName === "New") return "8156e.svg";
  if (statusName === "Answered") return "8c52e.svg";
  if (statusName === "Renewed" || statusName === "MoreDetails") return "26ca3.svg";
  return "c56eb.svg";
}
export type TicketColumn = "status" | "id" | "customer" | "subject" | "tag" | "type" | "section" | "createdAt" | "responsible";
export const ticketColumns: { id: TicketColumn; label: string }[] = [
  { id: "status", label: "Статус" }, { id: "id", label: "Номер заявки" },
  { id: "customer", label: "Название клиента" }, { id: "subject", label: "Название" }, { id: "tag", label: "Метка" },
  { id: "type", label: "Тип" }, { id: "section", label: "Раздел" },
  { id: "createdAt", label: "Дата создания" }, { id: "responsible", label: "Ответственный" },
];
export const defaultTicketColumnIds: TicketColumn[] = ticketColumns.map(column => column.id).filter(id => id !== "subject");
export const favoriteTicketColumnIds: TicketColumn[] = ["status", "id", "customer", "subject", "section", "createdAt", "responsible"];
export const favoriteTicketColumns = ticketColumns.filter(column => favoriteTicketColumnIds.includes(column.id));
export function ticketColumnsForView(favorites: boolean, configured: TicketColumn[]) {
  const allowed = favorites ? favoriteTicketColumnIds : ticketColumns.map(column => column.id);
  return ticketColumns.filter(column => allowed.includes(column.id) && configured.includes(column.id));
}
export type TicketFilters = { number: string; customer: string; tag: string; type: string; section: string; responsible: string; createdAt: string };
export const emptyFilters: TicketFilters = { number: "", customer: "", tag: "", type: "", section: "", responsible: "", createdAt: "" };
export type TicketQuery = { tab: TicketTab; search: string; filters: TicketFilters; specialistId: string; sortBy: TicketColumn; direction: "asc" | "desc"; page: number; pageSize: number };
export const employeeTicketTabs = [
  { value: "mine-active", label: "Мои активные" },
  { value: "closed", label: "Закрытые" },
  { value: "favorites", label: "Избранное" },
  { value: "", label: "Все" },
] as const;
export function employeeTicketTabQuery(tab: string, specialistId: string) {
  if (tab === "mine-active") return { responsibleId: specialistId, statusGroup: "active" };
  if (tab === "closed") return { statusGroup: "closed" };
  if (tab === "favorites") return { favoritesOnly: "true" };
  return {};
}
export function employeeTicketModelTab(tab: string): TicketTab {
  if (tab === "mine-active") return "mine";
  if (!tab) return "all";
  return tab as TicketTab;
}
export const initialQuery: TicketQuery = { tab: "mine", search: "", filters: emptyFilters, specialistId: "", sortBy: "id", direction: "desc", page: 1, pageSize: 10 };

const normalize = (value: string) => value.trim().toLocaleLowerCase("ru").replaceAll("ё", "е");
const contains = (value: string, query: string) => normalize(value).includes(normalize(query));
export function parseTicketDate(value: string): number {
  const [day, month, year] = value.split(" ")[0].split(".").map(Number);
  return Date.UTC(year, month - 1, day);
}
export function isOverdue(ticket: Ticket, now = Date.now()): boolean {
  return ticket.status !== "Закрыта" && parseTicketDate(ticket.deadline) + 86400000 <= now;
}
export function selectTickets(tickets: Ticket[], query: TicketQuery, currentSpecialistId: string, favoriteIds: number[]): Ticket[] {
  const f = query.filters;
  return tickets.filter(ticket => {
    const tabMatch = query.tab === "mine" ? ticket.responsibleId === currentSpecialistId
      : query.tab === "favorites" ? favoriteIds.includes(ticket.id)
      : query.tab === "new" ? ticket.status === "Новая"
      : query.tab === "active" ? ticket.status === "В работе"
      : query.tab === "reopened" ? ticket.status === "Возобновлённая"
      : query.tab === "closed" ? ticket.status === "Закрыта" : true;
    // The old backend's general search matches client name or exact ticket ID.
    return tabMatch && (!query.specialistId || ticket.responsibleId === query.specialistId)
      && (!query.search.trim() || contains(ticket.customer, query.search) || ticket.id === Number(query.search.replaceAll(" ", "")))
      && (!f.number.trim() || ticket.id === Number(f.number.replaceAll(" ", "")))
      && contains(ticket.customer, f.customer) && contains(ticket.responsible, f.responsible)
      && (!f.tag || ticket.tag === f.tag) && (!f.type || ticket.type === f.type) && (!f.section || ticket.section === f.section)
      && (!f.createdAt || parseTicketDate(ticket.createdAt) === Date.parse(f.createdAt + "T00:00:00Z"));
  }).sort((a, b) => {
    const field = query.sortBy;
    const compared = field === "id" ? a.id - b.id : field === "createdAt" ? parseTicketDate(a.createdAt) - parseTicketDate(b.createdAt)
      : a[field].localeCompare(b[field], "ru", { numeric: true });
    return (compared || a.id - b.id) * (query.direction === "asc" ? 1 : -1);
  });
}
export { paginateRows as paginateTickets } from "../../../shared/lib/pagination";
export function specialistWorkload(tickets: Ticket[], specialists: Specialist[], now = Date.now()) {
  const start = now - 30 * 86400000;
  // Legacy API: identify specialists active in the period, then count ALL
  // their current in-progress tickets (not just tickets created in the period).
  const active = tickets.filter(ticket => ticket.status === "В работе");
  return specialists.map(specialist => {
    const hasRecentActivity = active.some(ticket => ticket.responsibleId === specialist.id && parseTicketDate(ticket.createdAt) > start && parseTicketDate(ticket.createdAt) < now);
    return { ...specialist, count: hasRecentActivity ? active.filter(ticket => ticket.responsibleId === specialist.id).length : 0 };
  }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ru")).slice(0, 27);
}

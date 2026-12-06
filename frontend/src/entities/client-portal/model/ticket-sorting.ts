import type { PortalTicket } from "./types";

export const portalTicketSortOptions = [
  { id: "subject-asc", label: "Тема: А—Я", field: "subject", direction: "asc" },
  { id: "subject-desc", label: "Тема: Я—А", field: "subject", direction: "desc" },
  { id: "status-asc", label: "Статус: А—Я", field: "status", direction: "asc" },
  { id: "status-desc", label: "Статус: Я—А", field: "status", direction: "desc" },
  { id: "package-asc", label: "Пакет услуг: А—Я", field: "package", direction: "asc" },
  { id: "package-desc", label: "Пакет услуг: Я—А", field: "package", direction: "desc" },
  { id: "id-asc", label: "Номер заявки: по возрастанию", field: "id", direction: "asc" },
  { id: "id-desc", label: "Номер заявки: по убыванию", field: "id", direction: "desc" },
  { id: "createdAt-asc", label: "Дата создания: сначала старые", field: "createdAt", direction: "asc" },
  { id: "createdAt-desc", label: "Дата создания: сначала новые", field: "createdAt", direction: "desc" },
] as const;

export type PortalTicketSortId = (typeof portalTicketSortOptions)[number]["id"];

export function formatPortalTicketCreationDate(value: string) {
  return new Date(value).toLocaleDateString("ru-RU", {
    timeZone: "Europe/Moscow",
  });
}

// The legacy DataTable sets order [[1, 'asc']], which is subject ascending.
export const defaultPortalTicketSort: PortalTicketSortId = "subject-asc";

type SortableTicket = Pick<PortalTicket, "id" | "subject" | "status" | "createdAt" | "packages">;

function compareId(left: string, right: string) {
  if (/^\d+$/.test(left) && /^\d+$/.test(right)) {
    const leftId = BigInt(left);
    const rightId = BigInt(right);
    return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
  }
  return left.localeCompare(right, "ru", { numeric: true, sensitivity: "base" });
}

export function sortPortalTickets<T extends SortableTicket>(
  tickets: T[],
  sortId: PortalTicketSortId = defaultPortalTicketSort,
): T[] {
  const option = portalTicketSortOptions.find((item) => item.id === sortId)!;
  const direction = option.direction === "asc" ? 1 : -1;

  return [...tickets].sort((left, right) => {
    let comparison = 0;
    switch (option.field) {
      case "subject":
        comparison = left.subject.localeCompare(right.subject, "ru", {
          sensitivity: "base",
        });
        break;
      case "status":
        comparison = left.status.localeCompare(right.status, "ru", {
          sensitivity: "base",
        });
        break;
      case "package":
        comparison = (left.packages?.[0] ?? "").localeCompare(
          right.packages?.[0] ?? "",
          "ru",
          { sensitivity: "base" },
        );
        break;
      case "id":
        comparison = compareId(left.id, right.id);
        break;
      case "createdAt":
        comparison = left.createdAt.localeCompare(right.createdAt);
        break;
    }
    return comparison * direction;
  });
}

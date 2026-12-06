export type TicketSpecialist = Record<string, unknown>;

const field = (row: TicketSpecialist, upper: string, lower: string) =>
  String(row[upper] ?? row[lower] ?? "");

export function ticketSpecialistOptions(rows: TicketSpecialist[]) {
  return rows
    .filter((row) =>
      [
        field(row, "LastName", "lastName"),
        field(row, "FirstName", "firstName"),
        field(row, "MiddleName", "middleName"),
      ].some((part) => part.trim().length > 0),
    )
    .sort((left, right) =>
      field(left, "LastName", "lastName").localeCompare(
        field(right, "LastName", "lastName"),
        "ru",
      ),
    );
}

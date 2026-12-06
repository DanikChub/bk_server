export function formatPortalCalendarMonth(value: string) {
  const [year, month] = value.split("-").map(Number);
  const label = new Date(year, month - 1, 1).toLocaleDateString("ru-RU", {
    month: "long",
    year: "numeric",
  });
  return label[0].toLocaleUpperCase("ru-RU") + label.slice(1);
}

export function shiftPortalCalendarMonth(value: string, offset: number) {
  const [year, month] = value.split("-").map(Number);
  const next = new Date(year, month - 1 + offset, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
}

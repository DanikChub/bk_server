export function formatTicketNumber(value: string): string {
  return /^\d+$/.test(value) ? value.replace(/\B(?=(\d{3})+$)/g, "\u00a0") : value;
}

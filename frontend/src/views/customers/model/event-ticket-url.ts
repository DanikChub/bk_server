export function customerEventTicketHref(value: unknown): string {
  const url = String(value ?? "");
  const match = /^\/tickets\/details\/([^/?#]+)$/.exec(url);
  if (!match) return url;
  return `/tickets/${encodeURIComponent(match[1]!)}`;
}

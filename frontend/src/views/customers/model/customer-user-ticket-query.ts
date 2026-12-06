export function buildCustomerUserTicketQuery({
  identityUserId,
  tenantId,
  page,
  pageSize = 10,
  search,
}: {
  identityUserId: string;
  tenantId: string;
  page: number;
  pageSize?: number;
  search: string;
}) {
  const query = new URLSearchParams({
    identityUserId,
    tenantId,
    skipCount: String(Math.max(0, page) * pageSize),
    maxResultCount: String(pageSize),
    // The NEW Figma profile shows its most recent ticket first. The legacy
    // Razor DataTable still requests code ascending; keep this screen's Figma
    // order explicit and track that source discrepancy in the parity audit.
    sorting: "creationTime desc",
  });
  const term = search.trim();
  if (/^\d+$/.test(term)) query.set("searchTicketId", term);
  else if (term) query.set("searchSubject", term);
  return query;
}

export function customerUserTicketPageButtons(page: number, totalCount: number, pageSize = 10) {
  const pageCount = Math.ceil(Math.max(0, totalCount) / pageSize);
  if (pageCount <= 1) return [] as Array<number | "ellipsis">;

  const current = Math.min(Math.max(0, page), pageCount - 1);
  if (pageCount <= 6) return Array.from({ length: pageCount }, (_, index) => index);
  if (current <= 2) return [0, 1, 2, 3, 4, "ellipsis", pageCount - 1] as Array<number | "ellipsis">;
  if (current >= pageCount - 3)
    return [0, "ellipsis", pageCount - 5, pageCount - 4, pageCount - 3, pageCount - 2, pageCount - 1] as Array<number | "ellipsis">;
  return [0, "ellipsis", current - 1, current, current + 1, "ellipsis", pageCount - 1] as Array<number | "ellipsis">;
}

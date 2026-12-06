export type CustomerPage<T> = { items: T[]; totalCount?: number };

export function calendarCustomerPagePath(skipCount: number): string {
  const query = new URLSearchParams({
    skipCount: String(skipCount),
    maxResultCount: '1000',
    sorting: 'shortname asc,id asc',
  });
  return `customers?${query}`;
}

export async function loadRemainingCustomerPages<T>(
  firstPage: CustomerPage<T>,
  loadPage: (skipCount: number) => Promise<CustomerPage<T>>,
  signal?: AbortSignal,
): Promise<T[]> {
  const all = [...firstPage.items];
  let totalCount = firstPage.totalCount ?? all.length;

  while (all.length < totalCount) {
    if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    const page = await loadPage(all.length);
    if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    if (!page.items.length) break;
    all.push(...page.items);
    totalCount = page.totalCount ?? totalCount;
  }

  return all;
}

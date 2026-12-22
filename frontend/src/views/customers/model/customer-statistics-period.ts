import type { MonthlyStatistics } from '../ui/customer-statistics';

function monthKey(value: string): number | undefined {
  if (!value) return undefined;
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(value);
  if (!match) return Number.NaN;
  const parsed = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return Number.NaN;
  return Number(match[1]) * 100 + Number(match[2]);
}

/** Date controls select inclusive calendar months, matching the monthly API rows. */
export function filterCustomerStatisticsByPeriod(
  data: MonthlyStatistics[],
  from: string,
  to: string,
): MonthlyStatistics[] {
  if (from && to && from > to) return [];
  const fromKey = monthKey(from) ?? Number.NEGATIVE_INFINITY;
  const toKey = monthKey(to) ?? Number.POSITIVE_INFINITY;
  return data.filter((month) => {
    const key = month.year * 100 + month.month;
    return key >= fromKey && key <= toKey;
  });
}

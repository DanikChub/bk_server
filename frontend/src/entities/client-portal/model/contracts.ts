import type { PortalContract } from './types';

export function portalRenewalWarning(
  contracts: readonly Pick<PortalContract, 'id' | 'endsAt'>[],
  today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Moscow' }),
) {
  const activeUntil = contracts.reduce<(typeof contracts)[number] | undefined>(
    (latest, contract) => !latest || contract.endsAt > latest.endsAt ? contract : latest,
    undefined,
  );
  if (!activeUntil) return;
  const days = (Date.parse(activeUntil.endsAt) - Date.parse(today)) / 86_400_000;
  if (Number.isInteger(days) && days >= 0 && days <= 7) return { id: activeUntil.id, days };
}

export function filterPortalContracts(
  contracts: PortalContract[],
  query: string,
): PortalContract[] {
  const search = query.trim().toLowerCase();
  if (!search) return contracts;
  return contracts.filter((contract) => contract.number.toLowerCase().includes(search));
}

export function formatContractMonth(value: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return value;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return value;
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('ru-RU', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).replace(/\sг\.$/, '');
}

export function sortContractMonths<T extends { month: string }>(months: T[]) {
  return [...months].sort((a, b) => a.month.localeCompare(b.month));
}

export function summarizeContractLimits(
  months: { limits: { title: string; total: number; used: number }[] }[],
) {
  const totals = new Map<string, { title: string; total: number; used: number }>();
  for (const month of months) {
    for (const limit of month.limits) {
      const current = totals.get(limit.title) ?? { title: limit.title, total: 0, used: 0 };
      current.total += limit.total;
      current.used += limit.used;
      totals.set(limit.title, current);
    }
  }
  return [...totals.values()];
}

export function portalContractTimeline(
  startValue: string | Date,
  endValue: string | Date,
  now = Date.now(),
) {
  const starts = new Date(startValue).getTime();
  const ends = new Date(endValue).getTime();
  const percent = (100 * (now - starts)) / (ends - starts);
  return {
    active: starts < now && ends >= now,
    progress: Number.isFinite(percent)
      ? Math.max(0, Math.min(100, Math.trunc(percent)))
      : 0,
  };
}

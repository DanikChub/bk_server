export function calculateLegacyDeadline(
  start: Date,
  slaSeconds: number,
  holidays: readonly string[],
  timeZone = process.env.BUSINESS_TIMEZONE ?? 'Europe/Moscow',
): Date {
  let deadline = start.getTime() + slaSeconds * 1000;
  const closed = new Set(holidays);
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  for (let day = 0; day < Math.floor(slaSeconds / 86_400); day++) {
    const parts = format.formatToParts(new Date(start.getTime() + day * 86_400_000));
    const part = (type: string) => parts.find((item) => item.type === type)!.value;
    const key = `${part('year')}-${part('month')}-${part('day')}`;
    const weekday = new Date(`${key}T00:00:00Z`).getUTCDay();
    if (closed.has(key) || weekday === 0 || weekday === 6) deadline += 86_400_000;
  }
  return new Date(deadline);
}

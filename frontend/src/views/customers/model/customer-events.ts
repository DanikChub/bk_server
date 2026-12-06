export type CustomerEventLike = { creationTime: string | Date };

export type CustomerEventDay<T> = {
  day: string;
  events: T[];
};

const moscowDateParts = (value: string | Date) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .formatToParts(new Date(value))
    .reduce<Record<string, string>>((parts, item) => {
      if (item.type !== 'literal') parts[item.type] = item.value;
      return parts;
    }, {});

export function customerEventDayKey(value: string | Date): string {
  try {
    const parts = moscowDateParts(value);
    return parts.year && parts.month && parts.day
      ? `${parts.year}-${parts.month}-${parts.day}`
      : '';
  } catch {
    return '';
  }
}

export function groupCustomerEvents<T extends CustomerEventLike>(
  events: T[],
): CustomerEventDay<T>[] {
  const groups = new Map<string, T[]>();
  for (const event of events) {
    const day = customerEventDayKey(event.creationTime);
    const items = groups.get(day) ?? [];
    items.push(event);
    groups.set(day, items);
  }
  return [...groups]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([day, items]) => ({
      day,
      events: items.sort(
        (left, right) =>
          new Date(right.creationTime).getTime() -
          new Date(left.creationTime).getTime(),
      ),
    }));
}

export function customerEventDayHeading(day: string, now = new Date()): string {
  if (!day) return 'Дата не указана';
  const date = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return 'Дата не указана';
  const parts = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Moscow',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
    .formatToParts(date)
    .reduce<Record<string, string>>((result, part) => {
      if (part.type !== 'literal') result[part.type] = part.value;
      return result;
    }, {});
  const dateText = `${parts.weekday}, ${parts.day} ${parts.month} ${parts.year}`;
  const today = customerEventDayKey(now);
  if (day === today) return `Сегодня - ${dateText}`;
  const yesterdayDate = new Date(`${today}T12:00:00Z`);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
  if (day === yesterdayDate.toISOString().slice(0, 10)) {
    return `Вчера - ${dateText}`;
  }
  return dateText.charAt(0).toLocaleUpperCase('ru-RU') + dateText.slice(1);
}

export function customerEventTime(value: string | Date): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Moscow',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

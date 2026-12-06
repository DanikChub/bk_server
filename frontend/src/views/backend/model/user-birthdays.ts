export type BirthdayRecord = Record<string, unknown>;

const value = (row: BirthdayRecord, camel: string, pascal: string) =>
  String(row[camel] ?? row[pascal] ?? '');

export type BirthdayEntry = {
  id: string;
  tenantId: string;
  date: string;
  dateKey: string;
  dateTitle: string;
  fullName: string;
  company: string;
  jobPost: string;
  href: string | null;
};

function dateParts(raw: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (match) return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  const parsed = new Date(raw);
  if (!Number.isFinite(parsed.getTime())) return null;
  return { year: parsed.getFullYear(), month: parsed.getMonth() + 1, day: parsed.getDate() };
}

export function projectUserBirthdays(records: BirthdayRecord[], currentYear = new Date().getFullYear()): BirthdayEntry[] {
  const entries = records.flatMap((row) => {
    const rawDate = value(row, 'dateOfBirthDay', 'DateOfBirthDay');
    const parts = dateParts(rawDate);
    const id = value(row, 'id', 'Id');
    const tenantId = value(row, 'tenantId', 'TenantId');
    if (!parts || !id) return [];
    const lastDayOfDisplayMonth = new Date(Date.UTC(currentYear, parts.month, 0)).getUTCDate();
    const displayDay = Math.min(parts.day, lastDayOfDisplayMonth);
    const eventDate = new Date(Date.UTC(currentYear, parts.month - 1, displayDay));
    const dateTitle = new Intl.DateTimeFormat('ru-RU', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
    }).format(eventDate);
    const lastName = value(row, 'lastName', 'LastName');
    const firstName = value(row, 'firstName', 'FirstName');
    const middleName = value(row, 'middleName', 'MiddleName');
    const fullName = [lastName, firstName, middleName].filter(Boolean).join(' ');
    return [{
      id,
      tenantId,
      date: [String(parts.day).padStart(2, '0'), String(parts.month).padStart(2, '0'), String(parts.year)].join('.'),
      dateKey: `${String(parts.month).padStart(2, '0')}-${String(displayDay).padStart(2, '0')}`,
      dateTitle: dateTitle.charAt(0).toLocaleUpperCase('ru-RU') + dateTitle.slice(1),
      fullName,
      company: value(row, 'tenantProfileDisplayName', 'TenantProfileDisplayName') || value(row, 'customerName', 'CustomerName'),
      jobPost: value(row, 'jobPost', 'JobPost'),
      href: tenantId ? `/customers/${encodeURIComponent(tenantId)}/users/${encodeURIComponent(id)}` : null,
      month: parts.month,
      day: displayDay,
      lastName,
    }];
  });
  return entries
    .sort((a, b) => b.month - a.month || b.day - a.day || a.lastName.localeCompare(b.lastName, 'ru-RU'))
    .map((entry) => ({
      id: entry.id,
      tenantId: entry.tenantId,
      date: entry.date,
      dateKey: entry.dateKey,
      dateTitle: entry.dateTitle,
      fullName: entry.fullName,
      company: entry.company,
      jobPost: entry.jobPost,
      href: entry.href,
    }));
}

export function birthdayCsv(entries: BirthdayEntry[]) {
  const quote = (input: string) => {
    const safe = /^[=+\-@\t\r]/.test(input) ? `'${input}` : input;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const rows = [
    ['Дата рождения', 'ФИО', 'Организация', 'Должность'],
    ...entries.map((entry) => [entry.date, entry.fullName, entry.company, entry.jobPost]),
  ];
  return `\uFEFF${rows.map((row) => row.map(quote).join(';')).join('\r\n')}`;
}

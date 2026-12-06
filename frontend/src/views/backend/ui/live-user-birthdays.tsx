'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { PageHeading } from '@/shared/ui/page-heading/page-heading';
import { useApi } from './live-staff';
import { birthdayCsv, projectUserBirthdays, type BirthdayRecord } from '../model/user-birthdays';
import './live-user-birthdays.css';

type Identity = { permissions: string[]; roles: string[]; tenantId: string | null };
const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function LiveUserBirthdays() {
  const today = useMemo(() => localDate(new Date()), []);
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [range, setRange] = useState({ start: today, end: today });
  const [validationError, setValidationError] = useState('');
  const identity = useApi<Identity>('me');
  const params = new URLSearchParams(range);
  const birthdays = useApi<BirthdayRecord[]>(`users/birthdays?${params.toString()}`, 'nest');
  const entries = useMemo(() => projectUserBirthdays(birthdays.data ?? []), [birthdays.data]);
  const canExport = Boolean(identity.data?.roles.includes('admin') && !identity.data.tenantId) || Boolean(identity.data?.permissions.includes('CustomerManagement.Get'));

  function show(event: React.FormEvent) {
    event.preventDefault();
    if (!start || !end || end < start) { setValidationError('Укажите корректный период: дата окончания не раньше даты начала.'); return; }
    setValidationError(''); setRange({ start, end });
  }

  function download() {
    const blob = new Blob([birthdayCsv(entries)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = 'Дни-рождения-пользователей.csv'; anchor.click();
    URL.revokeObjectURL(url);
  }

  const displayEntries = entries.map((entry, index) => ({
    entry,
    showHeading: index === 0 || entries[index - 1]?.dateKey !== entry.dateKey,
  }));
  return <main className="user-birthdays-page">
    <PageHeading title="Дни рождения пользователей" breadcrumbs={[{ label: 'Пользователи', href: '/users' }, { label: 'Дни рождения' }]} />
    <section className="panel user-birthdays-panel">
      <form className="user-birthdays-toolbar" onSubmit={show}>
        <label>С <input aria-label="Начало периода" type="date" required value={start} onChange={(event) => setStart(event.target.value)} /></label>
        <label>По <input aria-label="Конец периода" type="date" required value={end} onChange={(event) => setEnd(event.target.value)} /></label>
        <button className="primary-button"><Search size={15} />Показать</button>
        {canExport && <button className="secondary-button" type="button" disabled={!entries.length} onClick={download}><Download size={15} />Открыть в Excel</button>}
      </form>
      {validationError && <p className="user-birthdays-error" role="alert">{validationError}</p>}
      {birthdays.error && <p className="user-birthdays-error" role="alert">{birthdays.error}</p>}
      {birthdays.data && entries.length === 0 && <p className="user-birthdays-empty">За выбранный период дней рождения нет.</p>}
      <div className="user-birthdays-list">
        {displayEntries.map(({ entry, showHeading }) => {
          return <div className="user-birthday-group" key={`${entry.dateKey}-${entry.id}`}>
            {showHeading && <h2 className="user-birthday-date">{entry.dateTitle}</h2>}
            <article className="user-birthday-card">
              <p>{entry.date}</p>
              <div><strong>{entry.fullName || 'ФИО не указано'}</strong>{entry.jobPost && <span>{entry.jobPost}</span>}</div>
              <p>{entry.company || 'Организация не указана'}</p>
              {entry.href ? <Link className="secondary-button" href={entry.href}>Открыть</Link> : <span className="user-birthday-unavailable">Карточка недоступна</span>}
            </article>
          </div>;
        })}
      </div>
    </section>
  </main>;
}

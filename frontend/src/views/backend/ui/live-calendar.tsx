"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PageHeading } from '@/shared/ui/page-heading/page-heading';
import { nestBackend, useApi } from './live-staff';
import { calendarCustomerPagePath, loadRemainingCustomerPages } from '../model/load-customer-pages';
import './live-calendar.css';

type Row = Record<string, unknown>;
type Identity = { tenantId?: string | null; permissions?: string[]; roles?: string[] };
type Page<T> = { items: T[]; totalCount?: number };
const organizationCategories = [
  ['administration', 'Администрации'],
  ['institution', 'Учреждения (МУП, МКУ, МБУ)'],
  ['education', 'Образовательные учреждения'],
  ['commercial', 'Коммерческие организации (ООО, АО, ИП, ФЛ)'],
] as const;
const text = (value: unknown) => String(value ?? '');
const pad = (value: number) => String(value).padStart(2, '0');
function dateKey(date: Date) { return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; }
function localDate(value: string) { return new Date(`${value}T12:00:00`); }
function dateAtNoonUtc(value: string) { return `${value}T12:00:00.000Z`; }
function monthInput(date: Date) { return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`; }

function eventMarker(event: Row) {
  if (Number(event.EventType) === 1) return 'warning';
  try {
    const raw = event.ExtraProperties;
    const details = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (details?.completed === true) return 'completed';
  } catch {
    // Older events may contain malformed metadata.
  }
  return 'pending';
}

export function LiveCalendarPage() {
  const me = useApi<Identity>('me');
  const todayKey = dateKey(new Date());
  const [month, setMonth] = useState(monthInput(new Date()));
  const [selected, setSelected] = useState(todayKey);
  const [rangeStart, setRangeStart] = useState(todayKey);
  const [rangeEnd, setRangeEnd] = useState(todayKey);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tenantIds, setTenantIds] = useState<string[]>([]);
  const [tenantPickerOpen, setTenantPickerOpen] = useState(false);
  const [tenantSearch, setTenantSearch] = useState('');
  const tenantSearchInput = useRef<HTMLInputElement>(null);
  const [tenantOverflow, setTenantOverflow] = useState<Row[] | null>(null);
  const [tenantOverflowError, setTenantOverflowError] = useState('');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const canCreate = Boolean(me.data?.permissions?.includes('Calendar.Create'));
  const canRead = Boolean(me.data?.permissions?.includes('Event.Get') || me.data?.roles?.includes('admin'));
  const hostUser = me.data?.tenantId == null;
  const canLoadTenants = hostUser && canCreate;
  const firstTenantPage = useApi<Page<Row>>(calendarCustomerPagePath(0), 'nest', canLoadTenants);
  useEffect(() => {
    if (tenantPickerOpen) tenantSearchInput.current?.focus();
  }, [tenantPickerOpen]);
  useEffect(() => {
    const firstPage = firstTenantPage.data;
    const total = firstPage?.totalCount ?? firstPage?.items.length ?? 0;
    if (!canLoadTenants || !firstPage || firstPage.items.length >= total) return;
    const first = firstPage;
    const controller = new AbortController();
    async function loadRemainingTenants() {
      try {
        const remaining = await loadRemainingCustomerPages(first, (skipCount) => {
          return nestBackend<Page<Row>>(calendarCustomerPagePath(skipCount), 'GET', undefined, controller.signal);
        }, controller.signal);
        if (!controller.signal.aborted) setTenantOverflow(remaining);
      } catch (cause) {
        if (!controller.signal.aborted) {
          setTenantOverflowError(cause instanceof Error ? cause.message : 'Не удалось загрузить организации.');
        }
      }
    }
    void loadRemainingTenants();
    return () => controller.abort();
  }, [canLoadTenants, firstTenantPage.data]);
  const tenantOptions = tenantOverflow ?? firstTenantPage.data?.items ?? [];
  const selectedTenantIds = new Set(tenantIds);
  const selectedTenant = tenantOptions.find((customer) => text(customer.id) === tenantIds[0]);
  const audienceQuery = tenantSearch.trim().toLocaleLowerCase('ru-RU');
  const matchingTenants = tenantOptions.filter((customer) =>
    [customer.shortName, customer.longName].some((name) =>
      text(name).toLocaleLowerCase('ru-RU').includes(audienceQuery),
    ),
  );
  const tenantError = firstTenantPage.error || tenantOverflowError;
  const tenantLoading = canLoadTenants && !tenantError && (
    !firstTenantPage.data || (firstTenantPage.data.totalCount ?? 0) > firstTenantPage.data.items.length && tenantOverflow === null
  );
  const firstOfMonth = useMemo(() => {
    const [year, value] = month.split('-').map(Number);
    return new Date(year, value - 1, 1);
  }, [month]);
  const visibleDays = useMemo(() => {
    const offset = (firstOfMonth.getDay() + 6) % 7;
    const count = new Date(firstOfMonth.getFullYear(), firstOfMonth.getMonth() + 1, 0).getDate();
    const length = Math.ceil((offset + count) / 7) * 7;
    return Array.from({ length }, (_, index) => new Date(firstOfMonth.getFullYear(), firstOfMonth.getMonth(), index - offset + 1));
  }, [firstOfMonth]);
  // The events API excludes both bounds. Include midnight of the first calendar cell.
  const listStart = new Date(visibleDays[0].getTime() - 1);
  const listEnd = new Date(visibleDays.at(-1)!.getFullYear(), visibleDays.at(-1)!.getMonth(), visibleDays.at(-1)!.getDate() + 1);
  const eventQuery = new URLSearchParams({ start: listStart.toISOString(), end: listEnd.toISOString() });
  const events = useApi<Row[]>(`events?${eventQuery}`, 'nest', canRead);
  const summaryQuery = new URLSearchParams({
    startDate: new Date(firstOfMonth.getFullYear(), firstOfMonth.getMonth(), 1).toISOString(),
    endDate: new Date(firstOfMonth.getFullYear(), firstOfMonth.getMonth() + 1, 0).toISOString(),
  });
  const workdays = useApi<Row>(`calendars/count-days?${summaryQuery}`, 'nest', Boolean(me.data?.permissions?.includes('Calendar.Get')));
  const grouped = useMemo(() => {
    const map = new Map<string, Row[]>();
    const first = dateKey(visibleDays[0]);
    const last = dateKey(visibleDays.at(-1)!);
    for (const event of events.data ?? []) {
      const key = dateKey(new Date(text(event.EventDate)));
      if (key < first || key > last) continue;
      map.set(key, [...(map.get(key) ?? []), event]);
    }
    return map;
  }, [events.data, visibleDays]);

  function moveMonth(offset: number) {
    const next = new Date(firstOfMonth.getFullYear(), firstOfMonth.getMonth() + offset, 1);
    setMonth(monthInput(next));
    setSelected(dateKey(next));
  }

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const start = localDate(rangeStart);
      const end = localDate(rangeEnd);
      if (end < start) throw new Error('Дата окончания не может быть раньше даты начала.');
      const days = (Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86_400_000 + 1;
      if (days > 366) throw new Error('Период события не может превышать один год.');
      if (tenantIds.length > 1000) throw new Error('Можно выбрать до 1000 организаций за раз.');
      await nestBackend('events/range', 'POST', {
        title: title.trim(),
        description: description.trim(),
        startDate: dateAtNoonUtc(rangeStart),
        endDate: dateAtNoonUtc(rangeEnd),
        tenantId: tenantIds.length === 1 ? tenantIds[0] : undefined,
        tenantIds: tenantIds.length > 1 ? tenantIds : undefined,
        type: 0,
      });
      setSelected(rangeStart);
      setMonth(rangeStart.slice(0, 7));
      setTitle(''); setDescription('');
      setTenantIds([]);
      const eventCount = days * Math.max(1, tenantIds.length);
      setNotice(eventCount > 1 ? `Создано событий: ${eventCount}.` : 'Событие создано.');
      setCreating(false);
      setTenantPickerOpen(false);
      events.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось создать событие.');
    } finally { setBusy(false); }
  }

  return <div className="live-calendar-page">
    <PageHeading title="Календарь" breadcrumbs={[{ label: 'Администрирование' }, { label: 'Календарь' }]} />
    <div className="live-calendar-toolbar">
      <button className="secondary-button" onClick={() => { const key = dateKey(new Date()); setMonth(key.slice(0, 7)); setSelected(key); setRangeStart(key); setRangeEnd(key); }}>Сегодня</button>
      <button className="calendar-month-step" aria-label="Предыдущий месяц" onClick={() => moveMonth(-1)}><ChevronLeft size={15}/></button>
      <input aria-label="Месяц календаря" type="month" value={month} onChange={(event) => { if (!event.target.value) return; setMonth(event.target.value); setSelected(`${event.target.value}-01`); }} />
      <button className="calendar-month-step" aria-label="Следующий месяц" onClick={() => moveMonth(1)}><ChevronRight size={15}/></button>
      {canCreate && <button className="primary-button live-calendar-create-shortcut" onClick={() => { setRangeStart(selected); setRangeEnd(selected); setCreating(true); setTimeout(() => document.getElementById('live-calendar-title')?.focus(), 0); }}>Создать событие</button>}
      <span className="live-calendar-current-month">{localDate(selected).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
    </div>
    <div className="live-calendar-layout">
      <section className="live-calendar-grid" aria-label="Дни месяца">
        {['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map((day, index) => <div key={day} className={`live-calendar-weekday ${index > 4 ? 'is-weekend' : ''}`}>{day}</div>)}
        {visibleDays.map((day) => {
          const key = dateKey(day); const dayEvents = grouped.get(key) ?? []; const outside = day.getMonth() !== firstOfMonth.getMonth();
          return <button key={key} className={`live-calendar-day ${outside ? 'is-outside' : ''} ${[0, 6].includes(day.getDay()) ? 'is-weekend' : ''} ${selected === key ? 'is-selected' : ''}`} aria-label={`${day.toLocaleDateString('ru-RU')}, событий: ${dayEvents.length}`} aria-pressed={selected === key} onClick={() => setSelected(key)}>
            <span>{day.getDate()}</span><div>{dayEvents.slice(0, 5).map((item) => {
              const marker = eventMarker(item);
              return <i key={text(item.Id)} className={`is-${marker}`} title={text(item.Title)} aria-hidden="true">{marker === 'warning' ? '!' : marker === 'completed' ? '✓' : ''}</i>;
            })}</div>
          </button>;
        })}
      </section>
      <section className="live-calendar-panel">
        {creating ? <form onSubmit={(event) => void create(event)}>
          <label className="live-calendar-date-range"><span>Дата события:</span><b>с</b><input type="date" aria-label="Дата начала события" value={rangeStart} onChange={(event) => setRangeStart(event.target.value)} required/><b>по</b><input type="date" aria-label="Дата окончания события" value={rangeEnd} onChange={(event) => setRangeEnd(event.target.value)} required/></label>
          <label><span>Название события:</span><input id="live-calendar-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Введите название события" maxLength={500} required disabled={!canCreate}/></label>
          <label><span>Текст события:</span><input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Введите текст события" maxLength={10000} disabled={!canCreate}/></label>
          {hostUser && canCreate && <div className="live-calendar-audience">
            <span id="live-calendar-audience-label">Для кого:</span>
            <div className={`live-calendar-audience-picker${tenantPickerOpen ? ' is-open' : ''}`}>
              <button type="button" className="live-calendar-audience-trigger" id="live-calendar-audience-trigger" aria-labelledby="live-calendar-audience-label live-calendar-audience-trigger" aria-expanded={tenantPickerOpen} aria-controls="live-calendar-audience-options" onClick={() => { setTenantSearch(''); setTenantPickerOpen(!tenantPickerOpen); }}>
                {tenantIds.length > 1 ? `Выбрано организаций: ${tenantIds.length}` : selectedTenant ? text(selectedTenant.longName || selectedTenant.shortName) : 'Выберите организацию'}
              </button>
              <div id="live-calendar-audience-options" className="live-calendar-audience-options" role="group" aria-labelledby="live-calendar-audience-label" hidden={!tenantPickerOpen} onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                setTenantPickerOpen(false);
                document.getElementById('live-calendar-audience-trigger')?.focus();
              }}>
                <input ref={tenantSearchInput} type="search" aria-label="Поиск организации" placeholder="Введите организацию" value={tenantSearch} onChange={(event) => setTenantSearch(event.target.value)} onKeyDown={(event) => {
                  if (event.key === 'Enter') event.preventDefault();
                }} />
                {!audienceQuery && <label><input type="radio" name="calendar-audience" checked={!tenantIds.length} onChange={() => setTenantIds([])} />Личное событие</label>}
                {!audienceQuery && !tenantLoading && !tenantError && organizationCategories.map(([type, label]) => {
                  const ids = tenantOptions
                    .filter((customer) => (customer.organizationType ?? 'administration') === type)
                    .map((customer) => text(customer.id));
                  const selectedCount = ids.filter((id) => selectedTenantIds.has(id)).length;
                  return <label key={type}>
                    <input type="checkbox" disabled={!ids.length} checked={ids.length > 0 && selectedCount === ids.length}
                      ref={(input) => { if (input) input.indeterminate = selectedCount > 0 && selectedCount < ids.length; }}
                      onChange={(event) => {
                        const checked = event.currentTarget.checked;
                        const categoryIds = new Set(ids);
                        setTenantIds((current) => checked
                          ? [...new Set([...current, ...ids])]
                          : current.filter((id) => !categoryIds.has(id)));
                      }}
                    />{label}
                  </label>;
                })}
                {tenantLoading && <span role="status">Загружаем организации…</span>}
                {!tenantLoading && !tenantError && Boolean(audienceQuery) && !matchingTenants.length && <span role="status">Организации не найдены.</span>}
                {matchingTenants.map((customer) => {
                  const id = text(customer.id);
                  return <label key={id}><input type="checkbox" value={id} checked={selectedTenantIds.has(id)} onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setTenantIds((ids) => checked ? [...ids, id] : ids.filter((selectedId) => selectedId !== id));
                  }} />{text(customer.longName || customer.shortName)}</label>;
                })}
              </div>
            </div>
          </div>}
          {hostUser && tenantError && canCreate && (
            <div className="live-calendar-hint">
              <p role="alert">{tenantError} Событие можно создать в личном календаре.</p>
              <button type="button" className="secondary-button" disabled={busy} onClick={() => {
                setTenantOverflowError('');
                firstTenantPage.reload();
              }}>Повторить загрузку организаций</button>
            </div>
          )}
          <footer><button type="button" className="secondary-button" disabled={busy} onClick={() => { setTitle(''); setDescription(''); setTenantIds([]); setRangeStart(selected); setRangeEnd(selected); setNotice(''); setError(''); setCreating(false); setTenantPickerOpen(false); }}>Отменить</button><button type="submit" className="primary-button" disabled={!canCreate || busy}>{busy ? 'Сохраняем…' : 'Создать'}</button></footer>
          {error && <p role="alert" className="live-calendar-error">{error}</p>}
        </form> : <div className="live-calendar-events">
          {notice && <p role="status" className="live-calendar-notice">{notice}</p>}
          {workdays.data && !grouped.size && <p className="live-calendar-workday-summary">Календарных дней — {text(workdays.data.countDays)}, Рабочих дней — {text(workdays.data.countWorkdays)}, Праздничных дней — {text(workdays.data.countHolidays)}</p>}
          {events.error && <p role="alert">{events.error}</p>}
          {!canRead && <p>Нет прав для просмотра событий календаря.</p>}
          {events.error || !canRead ? null : (events.data ?? []).length ? [...grouped.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([day, items]) => <section className="live-calendar-event-day" key={day}>
            <header><strong>{localDate(day).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}</strong><span>Календарных дней — {text(workdays.data?.countDays ?? '—')} / Рабочих дней — {text(workdays.data?.countWorkdays ?? '—')} / Праздничных дней — {text(workdays.data?.countHolidays ?? '—')}</span></header>
            {items.map((item) => {
              const marker = eventMarker(item);
              const title = text(item.Title);
              const description = text(item.Description);
              return <article key={text(item.Id)}>
                <span className={`is-${marker}`} aria-hidden="true">{marker === 'warning' ? '!' : marker === 'completed' ? '✓' : ''}</span>
                <div>
                  {marker !== 'pending' && <span className="sr-only">{marker === 'warning' ? 'Важное событие. ' : 'Выполнено. '}</span>}
                  <strong>{title}</strong>
                  {Boolean(item.TicketId) && <> (<a href={`/tickets/${encodeURIComponent(text(item.TicketId))}`}>Событие по заявке {text(item.TicketId)}</a>)</>}
                  {description && description !== title && <p>{description}</p>}
                </div>
              </article>;
            })}
          </section>) : <p>Событий нет.</p>}
        </div>}
      </section>
    </div>
  </div>;
}

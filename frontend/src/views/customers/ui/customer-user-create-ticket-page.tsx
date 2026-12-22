'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { PageHeading } from '@/shared/ui/page-heading/page-heading';
import { nestBackend, useApi } from '@/views/backend/ui/live-staff';
import { RichTextEditor } from '@/views/backend/ui/rich-text-editor';
import './customer-user-create-ticket.css';

type Row = Record<string, unknown>;
type Page<T> = { items: T[]; totalCount: number };

const text = (value: unknown) => String(value ?? '');
const dateTime = (value: unknown) => {
  const time = new Date(text(value)).getTime();
  return Number.isFinite(time) ? time : Number.NaN;
};

export function CustomerUserCreateTicketPage({
  customerId,
  userId,
}: {
  customerId: string;
  userId: string;
}) {
  const router = useRouter();
  const customer = useApi<Row>(`customers/${customerId}`, 'nest');
  const profile = useApi<Row>(`customers/${customerId}/users/${userId}`, 'nest');
  const identity = useApi<Row>(`users/customer-profiles/${userId}/identity`, 'nest');
  const contracts = useApi<Page<Row>>(
    `customers/${customerId}/contracts?skipCount=0&maxResultCount=1000`,
    'nest',
  );
  const statuses = useApi<Page<Row>>('catalogs/ticket-statuses', 'nest');
  const types = useApi<Page<Row>>('catalogs/ticket-types', 'nest');
  const auth = useApi<{ permissions: string[] }>('auth/me', 'nest');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [statusId, setStatusId] = useState('');
  const [ticketTypeId, setTicketTypeId] = useState('');
  const [contractId, setContractId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now] = useState(() => Date.now());
  function retry() {
    for (const resource of [customer, profile, identity, contracts, statuses, types, auth]) resource.reload();
  }
  const canCreate = auth.data?.permissions.includes('Ticket.Create') ?? false;
  const activeContracts = useMemo(() => {
    return (contracts.data?.items ?? []).filter((contract) => {
      const start = dateTime(contract.contractStartDate);
      const finish = dateTime(contract.contractFinishDate);
      return (
        text(contract.statusCode).toLowerCase() === 'in progress' &&
        Number.isFinite(start) &&
        Number.isFinite(finish) &&
        start <= now &&
        finish >= now
      );
    });
  }, [contracts.data, now]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!canCreate || !identity.data?.id || !contractId || !statusId || !ticketTypeId)
      return;
    if (!subject.trim()) {
      setError('Укажите тему заявки.');
      return;
    }
    if (!description.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim()) {
      setError('Заполните описание заявки.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await nestBackend('tickets/legacy-create', 'POST', {
        subject,
        description,
        ticketTypeId,
        ticketStatusId: statusId,
        creatorId: identity.data.id,
        contractId,
        tenantId: customerId,
        ticketSectionId: null,
      });
      router.push(`/customers/${customerId}`);
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось создать заявку.');
    } finally {
      setBusy(false);
    }
  }

  const title = 'Создание заявки';
  const backHref = `/customers/${customerId}/users/${userId}`;

  if (customer.error || profile.error || identity.error)
    return (
      <section className="panel customer-ticket-form" role="alert">
        <p>{customer.error || profile.error || identity.error}</p>
        <button type="button" className="secondary-button" onClick={retry}>Повторить загрузку</button>
      </section>
    );
  if (!customer.data || !profile.data || !identity.data)
    return <section className="panel" role="status">Загрузка данных пользователя…</section>;
  if (auth.data && !canCreate)
    return <section className="panel" role="alert">Недостаточно прав для создания заявки.</section>;

  const fullName = [profile.data.lastName, profile.data.firstName, profile.data.middleName]
    .map(text)
    .filter(Boolean)
    .join(' ');

  return (
    <div className="customer-ticket-create-page">
      <PageHeading
        title={title}
        breadcrumbs={[
          { label: 'Клиенты', href: '/customers' },
          { label: text(customer.data.shortName), href: `/customers/${customerId}` },
          { label: fullName || text(identity.data.userName), href: backHref },
          { label: title },
        ]}
      />
      <form method="post" className="panel customer-ticket-form" onSubmit={(event) => void submit(event)}>
        <p className="customer-ticket-author">Заявка будет создана от имени: <strong>{fullName || text(identity.data.userName)}</strong></p>
        <label>
          Статус
          <select value={statusId} onChange={(event) => setStatusId(event.target.value)} required>
            <option value="">Выберите статус</option>
            {statuses.data?.items.map((status) => (
              <option key={text(status.Id)} value={text(status.Id)}>
                {text(status.DisplayName) || text(status.Name)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Тип заявки
          <select value={ticketTypeId} onChange={(event) => setTicketTypeId(event.target.value)} required>
            <option value="">Выберите тип</option>
            {types.data?.items.map((type) => (
              <option key={text(type.Id)} value={text(type.Id)}>{text(type.Name)}</option>
            ))}
          </select>
        </label>
        <label>
          Договор
          <select value={contractId} onChange={(event) => setContractId(event.target.value)} required>
            <option value="">Выберите действующий договор</option>
            {activeContracts.map((contract) => (
              <option key={text(contract.id)} value={text(contract.id)}>
                {text(contract.name) || 'Договор без названия'}
              </option>
            ))}
          </select>
          {contracts.error && <small role="alert">Не удалось загрузить договоры.</small>}
          {!contracts.error && contracts.data && activeContracts.length === 0 && (
            <small role="alert">У клиента нет действующего договора.</small>
          )}
        </label>
        <label>
          Тема
          <input value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={10000} required />
        </label>
        <div className="customer-ticket-description">
          <span>Описание заявки</span>
          <RichTextEditor initialValue="" onChange={setDescription} />
        </div>
        {(statuses.error || types.error || contracts.error || auth.error) && <div role="alert"><p>Не удалось загрузить данные для создания заявки.</p><button type="button" className="secondary-button" disabled={busy} onClick={retry}>Повторить загрузку</button></div>}
        {error && <p className="customer-ticket-error" role="alert">{error}</p>}
        <footer>
          <Link className="secondary-button" href={backHref}>Отмена</Link>
          <button
            className="primary-button"
            disabled={busy || !canCreate || !identity.data.id || !activeContracts.length || !statuses.data?.items.length || !types.data?.items.length}
          >
            {busy ? 'Создание…' : 'Создать заявку'}
          </button>
        </footer>
      </form>
    </div>
  );
}

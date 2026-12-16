"use client";

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { saveContractLegacySequence, LegacyContractCreateError } from '@/entities/contract/model/create-contract';
import { PageHeading } from '@/shared/ui/page-heading/page-heading';
import { nestBackend, useApi } from './live-staff';
import { ContractPayerPicker } from './contract-payer-picker';
import './live-contract-create.css';

type Row = Record<string, unknown>;
type Editor = { meta?: { networkEdition?: string; subordinateIds?: string[] } };
type Package = { id: string; name: string | null; finishDate: string; contractName: string | null };

const text = (value: unknown) => String(value ?? '');
const limitLabels = new Map([
  ['нпа', 'НПА'],
  ['претензии', 'Претензия'],
  ['закупки', 'Закупки'],
  ['торги', 'Торги'],
  ['бухучет', 'РИС'],
]);
const displayDate = (value: unknown) => value
  ? new Date(text(value)).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' })
  : '—';
const localDate = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

export function LiveContractCreate({ customerId }: { customerId: string }) {
  const router = useRouter();
  const customer = useApi<Row>(`customers/${encodeURIComponent(customerId)}`, 'nest');
  const editor = useApi<{ meta?: Editor['meta'] }>(`customers/${encodeURIComponent(customerId)}/edit-form`, 'nest');
  const servicePackages = useApi<Package[]>(`customers/${encodeURIComponent(customerId)}/service-packages`, 'nest');
  const statuses = useApi<Row[]>(`catalogs/contract-statuses?tenantId=${encodeURIComponent(customerId)}`, 'nest');
  const packages = useApi<Row[]>('catalogs/service-packages', 'nest');
  const tags = useApi<Row[]>('tags/popular-by-ticket-tag', 'nest');
  const constraints = useApi<Row[]>('catalogs/constraint-types', 'nest');
  const auth = useApi<{ permissions: string[] }>('auth/me', 'nest');
  const [packageId, setPackageId] = useState('');
  const [notice, setNotice] = useState('');
  const [createdContractId, setCreatedContractId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [registrationDate] = useState(() => localDate(new Date()));
  const [startDate] = useState(() => localDate(new Date()));
  const [finishDate] = useState(() => {
    const date = new Date();
    date.setFullYear(date.getFullYear() + 1);
    return localDate(date);
  });

  const defaultStatus = statuses.data?.find((status) => text(status.code).toLowerCase() === 'in progress');
  const selectedPackageId = packageId || text(packages.data?.[0]?.id);
  const canCreate = Boolean(auth.data?.permissions.includes('Contract') && auth.data.permissions.includes('Contract.Create'));
  const failedCatalogs = [statuses, packages, tags, constraints].filter((catalog) => catalog.error);
  const selectedLimits = (constraints.data ?? [])
    .filter((constraint) => limitLabels.has(text(constraint.name).toLowerCase()))
    .sort((left, right) => [...limitLabels.keys()].indexOf(text(left.name).toLowerCase()) - [...limitLabels.keys()].indexOf(text(right.name).toLowerCase()));
  const subordinateIds = editor.data?.meta?.subordinateIds ?? [];
  const subordinates = useApi<{ items: Row[] }>('customers?skipCount=0&maxResultCount=200', 'nest', subordinateIds.length > 0);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || createdContractId || !canCreate || !customer.data || !statuses.data?.length || !packages.data || !constraints.data || !tags.data) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setNotice('');
    try {
      const contract = await saveContractLegacySequence({
        name: text(form.get('name')).trim(),
        contractPayer: text(form.get('contractPayer')).trim(),
        payerOrganizationId: text(form.get('payerOrganizationId')) || undefined,
        creationTime: text(form.get('creationTime')),
        tenantId: customerId,
        statusId: text(defaultStatus?.id),
        startsAt: text(form.get('startsAt')),
        endsAt: text(form.get('endsAt')),
        servicePackageId: text(form.get('servicePackageId')),
        tags: form.getAll('tags').map(String),
        limits: selectedLimits.map((constraint) => ({
          name: text(constraint.name).toLowerCase(),
          constraintTypeId: text(constraint.id),
          max: Number(form.get(`limit-${text(constraint.id)}`) ?? 0),
        })),
      }, (path, body) => nestBackend(path, 'POST', body));
      router.push(`/contracts/${encodeURIComponent(contract.id)}`);
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Не удалось создать договор.';
      if (error instanceof LegacyContractCreateError) setCreatedContractId(error.contractId);
      setNotice(error instanceof LegacyContractCreateError
        ? `Договор создан, но дополнительные данные сохранены не полностью: ${message}`
        : message);
    } finally {
      setBusy(false);
    }
  }

  if (customer.error) return <section className="panel" role="alert">{customer.error}</section>;
  if (!customer.data) return <section className="panel" role="status">Загрузка клиента…</section>;

  const company = customer.data;
  const site = (() => {
    try {
      const value = new URL(text(company.siteUrl));
      return ['https:', 'http:'].includes(value.protocol) ? value.href : null;
    } catch { return null; }
  })();

  return <div className="contract-create-page">
    <PageHeading title="Новый договор" breadcrumbs={[
      { label: 'Клиенты', href: '/customers' },
      { label: text(company.shortName), href: `/customers/${encodeURIComponent(customerId)}` },
      { label: 'Договоры', href: `/customers/${encodeURIComponent(customerId)}?tab=contracts` },
      { label: 'Новый договор' },
    ]} />
    <div className="contract-create-layout">
      <form className="panel contract-create-form" onSubmit={(event) => void submit(event)}>
        <h2>Новый договор:</h2>
        <label>Номер договора<input name="name" required maxLength={256} placeholder="Введите номер договора" /></label>
        <label>Договор заключен на<input name="contractPayer" maxLength={2000} placeholder="Введите наименование организации" /></label>
        <ContractPayerPicker />
        <label>Дата регистрации<input name="creationTime" type="date" required defaultValue={registrationDate} /></label>
        <label>Дата начала<input name="startsAt" type="date" required defaultValue={startDate} /></label>
        <label>Дата окончания<input name="endsAt" type="date" required defaultValue={finishDate} /></label>
        <label>Пакет услуг<select name="servicePackageId" required value={selectedPackageId} onChange={(event) => setPackageId(event.target.value)}>
          <option value="">Выберите пакет услуг</option>
          {packages.data?.map((servicePackage) => <option key={text(servicePackage.id)} value={text(servicePackage.id)}>{text(servicePackage.name)}</option>)}
        </select></label>
        <input type="hidden" name="statusId" value={text(defaultStatus?.id)} />
        <details className="contract-create-advanced">
          <summary>Дополнительные настройки</summary>
          <label className="contract-create-tags">Теги<select name="tags" multiple size={3}>
            {tags.data?.map((tag) => <option key={text(tag.id)} value={text(tag.name)}>{text(tag.name)}</option>)}
          </select></label>
        </details>
        <fieldset className="contract-create-limits">
          <legend>Ограничения</legend>
          {selectedLimits.map((constraint) => <label key={text(constraint.id)}>{limitLabels.get(text(constraint.name).toLowerCase())}
            <input name={`limit-${text(constraint.id)}`} type="number" min={0} step={1} defaultValue={0} />
          </label>)}
        </fieldset>
        {failedCatalogs.length > 0 && <div className="contract-create-error" role="alert">
          <p>Не удалось загрузить справочники.</p>
          <button type="button" className="secondary-button" onClick={() => failedCatalogs.forEach((catalog) => catalog.reload())}>Повторить загрузку справочников</button>
        </div>}
        {!canCreate && auth.data && <p className="contract-create-error" role="alert">Недостаточно прав для создания договора.</p>}
        {notice && <p className="contract-create-error" role="status">{notice}{createdContractId && <> <Link href={`/contracts/${encodeURIComponent(createdContractId)}`}>Открыть договор</Link></>}</p>}
        <div className="contract-create-actions">
          <Link className="secondary-button" href={`/customers/${encodeURIComponent(customerId)}?tab=contracts`}>Отменить</Link>
          <button className="primary-button" disabled={busy || Boolean(createdContractId) || !canCreate || !statuses.data?.length || !packages.data?.length || !tags.data || !constraints.data}>{busy ? 'Создаём…' : 'Создать'}</button>
        </div>
      </form>
      <aside className="panel contract-create-customer">
        <p><strong>ИНН / КПП:</strong> {text(company.innNumber) || '—'} / {text(company.kppNumber) || '—'}</p>
        <p><strong>Адрес:</strong> {text(company.address) || 'Не указан'}</p>
        <p><strong>Телефон:</strong> {text(company.phoneNumber) || 'Не указан'}</p>
        <p><strong>Email:</strong> {company.email ? <a href={`mailto:${text(company.email)}`}>{text(company.email)}</a> : 'Не указан'}</p>
        <p><strong>Сайт:</strong> {site ? <a href={site} target="_blank" rel="noreferrer">{text(company.siteUrl)}</a> : text(company.siteUrl) || 'Не указан'}</p>
        <p><strong>СИ:</strong> {text(editor.data?.meta?.networkEdition) || 'Не указано'}</p>
        <p><strong>Примечание:</strong> {text(company.commentNotes) || 'Не указано'}</p>
        <div className="contract-create-customer-packages"><strong>Пакеты услуг:</strong>
          <div>{servicePackages.data?.map((item) => <span key={item.id} title={`${item.contractName ?? ''} · ${displayDate(item.finishDate)}`}>{item.name || 'Без названия'}</span>)}</div>
          {servicePackages.error && <small role="status">Не удалось загрузить пакеты услуг.</small>}
        </div>
        <div><strong>Подведы:</strong>
          {subordinateIds.length ? <ul>{subordinateIds.map((id) => <li key={id}><Link href={`/customers/${encodeURIComponent(id)}`}>{text(subordinates.data?.items.find((item) => item.id === id)?.shortName) || 'Открыть организацию'}</Link></li>)}</ul> : <p>Не указаны</p>}
        </div>
      </aside>
    </div>
  </div>;
}

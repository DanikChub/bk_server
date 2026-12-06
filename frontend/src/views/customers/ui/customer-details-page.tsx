"use client";

import { useMemo, useState } from 'react';
import { PageHeading } from '@/shared/ui/page-heading/page-heading';
import { DataTable } from '@/shared/ui/data-table/data-table';
import { StatusBadge } from '@/shared/ui/status-badge/status-badge';
import type { Customer } from '@/entities/customer/model/mock';
import { tickets, type Ticket } from '@/entities/ticket/model/mock';
import { CustomerStatistics, type MonthlyStatistics } from './customer-statistics';
import './customer-profile.css';

function demoStatistics(customerTickets: Ticket[]): MonthlyStatistics[] {
  const months = new Map<number, MonthlyStatistics>();
  for (const ticket of customerTickets) {
    const [day, month, year] = ticket.createdAt.split(' ')[0].split('.').map(Number);
    if (!day || !month || !year) continue;
    const key = year * 100 + month;
    const value = months.get(key) ?? {
      year,
      month,
      constraintsByMonths: [],
      ticketSectionsByMonths: [],
      ticketTypesByMonths: [],
    };
    const type = value.ticketTypesByMonths.find((item) => item.name === ticket.type);
    if (type) type.count += 1;
    else value.ticketTypesByMonths.push({ name: ticket.type, count: 1 });
    const section = value.ticketSectionsByMonths.find((item) => item.name === ticket.section);
    if (section) section.count += 1;
    else value.ticketSectionsByMonths.push({ name: ticket.section, count: 1 });
    months.set(key, value);
  }
  return Array.from(months.values()).sort((left, right) => right.year - left.year || right.month - left.month);
}

function exportHref(customer: Customer, data: MonthlyStatistics[]) {
  const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
  const lines = [['Месяц', 'Ограничение', 'Тип', 'Раздел']];
  for (const month of data) {
    const count = Math.max(month.constraintsByMonths.length, month.ticketTypesByMonths.length, month.ticketSectionsByMonths.length, 1);
    for (let index = 0; index < count; index += 1) {
      const constraint = month.constraintsByMonths[index];
      const type = month.ticketTypesByMonths[index];
      const section = month.ticketSectionsByMonths[index];
      lines.push([
        index === 0 ? `${month.month}.${month.year}` : '',
        constraint ? `${constraint.name ?? ''}: ${constraint.sum}${constraint.maxCount > 0 ? ` / ${constraint.maxCount}` : ''}` : '',
        type ? `${type.name}: ${type.count}` : '',
        section ? `${section.name ?? ''}: ${section.count}` : '',
      ]);
    }
  }
  const csv = '\uFEFF' + lines.map((line) => line.map(escape).join(';')).join('\r\n');
  return `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
}

export function CustomerDetailsPage({ customer }: { customer: Customer }) {
  const [tab, setTab] = useState('tickets');
  const customerTickets = useMemo(() => tickets.filter((ticket) => ticket.customer === customer.name), [customer.name]);
  const statistics = useMemo(() => demoStatistics(customerTickets), [customerTickets]);
  const tabs: [string, string][] = [
    ['tickets', 'Заявки клиента'],
    ['users', 'Пользователи'],
    ['statistics', 'Статистика'],
    ['contracts', 'Договоры'],
    ['events', 'Журнал событий'],
  ];

  return (
    <div className="customer-profile">
      <PageHeading title="Профиль клиента" breadcrumbs={[{ label: 'Клиенты', href: '/customers' }, { label: customer.name }]} />
      <div className="customer-profile-layout">
        <div>
          <header className="customer-profile-heading"><h2>{customer.name}</h2></header>
          <div className="customer-profile-summary">
            <dl>
              <div><dt>Статус:</dt><dd><span className={customer.active ? 'customer-state customer-state--active' : 'customer-state'} aria-label={customer.active ? 'Активный клиент' : 'Неактивный клиент'}>{customer.active ? '✓' : '×'}</span></dd></div>
              <div><dt>Дата создания:</dt><dd>{customer.createdAt}</dd></div>
            </dl>
            <dl>
              <div><dt>Контактное лицо:</dt><dd>{customer.contact}</dd></div>
              <div><dt>Ответственный:</dt><dd>{customer.responsible}</dd></div>
            </dl>
          </div>
          <section className="panel customer-profile-content">
            <nav className="customer-profile-tabs" aria-label="Разделы клиента">
              {tabs.map(([key, title]) => (
                <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}>{title}</button>
              ))}
            </nav>
            {tab === 'statistics' ? (
              <CustomerStatistics id={customer.id} data={statistics} exportHref={exportHref(customer, statistics)} />
            ) : tab === 'tickets' ? (
              <>
                <div className="customer-profile-tabheading"><h3>Все заявки</h3></div>
                <DataTable rows={customerTickets} href={(ticket) => `/tickets/${ticket.id}`} columns={[
                  { title: '№', render: (ticket) => `#${ticket.id}` },
                  { title: 'Тема', render: (ticket) => ticket.subject },
                  { title: 'Ответственный', render: (ticket) => ticket.responsible || '—' },
                  { title: 'Статус', render: (ticket) => <StatusBadge tone={ticket.status === 'Закрыта' ? 'gray' : 'blue'}>{ticket.status}</StatusBadge> },
                  { title: 'Срок', render: (ticket) => ticket.deadline },
                ]} emptyMessage="У клиента пока нет заявок" />
              </>
            ) : (
              <div className="customer-profile-empty">
                <h3>{tabs.find(([key]) => key === tab)?.[1]}</h3>
                <p>{tab === 'users' ? 'У клиента пока нет пользователей.' : tab === 'contracts' ? 'У клиента пока нет договоров.' : 'В журнале событий пока нет записей.'}</p>
              </div>
            )}
          </section>
        </div>
        <aside className="customer-profile-sidebar">
          <p><strong>ИНН:</strong> {customer.inn}</p>
          <p><strong>Контактное лицо:</strong><br />{customer.contact}</p>
          <p><strong>Ответственный:</strong><br />{customer.responsible}</p>
        </aside>
      </div>
    </div>
  );
}

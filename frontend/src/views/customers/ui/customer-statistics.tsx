"use client";

import { Fragment, useState } from 'react';
import { NewDesignIcon } from '@/shared/ui/design-icon/new-design-icon';
import { filterCustomerStatisticsByPeriod } from '../model/customer-statistics-period';

export type MonthlyStatistics = {
  year: number;
  month: number;
  constraintsByMonths: { sum: number; maxCount: number; name: string | null }[];
  ticketSectionsByMonths: { count: number; name: string | null }[];
  ticketTypesByMonths: { count: number; name: string }[];
};

function dateInput(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatCount(count: number) {
  return String(count).padStart(2, '0');
}

export function CustomerStatistics({
  id,
  data,
  exportHref,
}: {
  id: string;
  data: MonthlyStatistics[];
  exportHref?: string;
}) {
  const today = new Date();
  const defaultFrom = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  defaultFrom.setMonth(defaultFrom.getMonth() - 24);
  const [from, setFrom] = useState(dateInput(defaultFrom));
  const [to, setTo] = useState(dateInput(today));
  const invalidPeriod = Boolean(from && to && from > to);
  const filteredData = filterCustomerStatisticsByPeriod(data, from, to);
  const monthsByYear = new Map<number, MonthlyStatistics[]>();
  for (const month of filteredData) {
    const yearMonths = monthsByYear.get(month.year) ?? [];
    yearMonths.push(month);
    monthsByYear.set(month.year, yearMonths);
  }
  const monthNames = [
    'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
    'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь',
  ];

  return (
    <>
      <div className="customer-statistics-toolbar">
        <a className="customer-statistics-export" download href={exportHref ?? `/api/v1/reports/statistics?customerId=${encodeURIComponent(id)}`}>
          <NewDesignIcon file="customer-excel.svg" />
          Открыть в Excel
        </a>
        <div className="customer-statistics-period">
          <span>Показать за период</span>
          <label>с:<input aria-label="Начало периода статистики" type="date" value={from} max={to} onInput={(event) => setFrom(event.currentTarget.value)} onChange={(event) => setFrom(event.currentTarget.value)} /></label>
          <label>по:<input aria-label="Конец периода статистики" type="date" value={to} min={from} onInput={(event) => setTo(event.currentTarget.value)} onChange={(event) => setTo(event.currentTarget.value)} /></label>
        </div>
      </div>
      {invalidPeriod ? (
        <p className="customer-statistics-empty" role="alert">Дата окончания должна быть не раньше даты начала.</p>
      ) : !filteredData.length ? <p className="customer-statistics-empty" role="status">Нет данных за выбранный период.</p> : (
        <div className="customer-statistics-table-wrap" tabIndex={0} role="region" aria-label="Статистика по месяцам">
          <table className="customer-statistics-table">
            <thead><tr><th>Месяц</th><th>Ограничение</th><th>Тип</th><th>Раздел</th></tr></thead>
            <tbody>{Array.from(monthsByYear, ([year, months]) => (
              <Fragment key={`year-${year}`}>
                <tr className="customer-statistics-year"><th colSpan={4}>{year}</th></tr>
                {months.map((month) => (
                  <tr key={`${month.year}-${month.month}`}>
                    <th scope="row">{monthNames[month.month - 1]}</th>
                    <td>{month.constraintsByMonths.map((item, index) => (
                      <div className="customer-statistics-cell" key={`${item.name}-${index}`}><span>{item.name || 'Без названия'}</span><b><span className="customer-statistics-count">{formatCount(item.sum)}</span>{item.maxCount > 0 && <span className="customer-statistics-maximum">/ {item.maxCount}</span>}</b></div>
                    ))}</td>
                    <td>{month.ticketTypesByMonths.map((item, index) => (
                      <div className="customer-statistics-cell" key={`${item.name}-${index}`}><span>{item.name}</span><b><span className="customer-statistics-count">{formatCount(item.count)}</span></b></div>
                    ))}</td>
                    <td>{month.ticketSectionsByMonths.map((item, index) => (
                      <div className="customer-statistics-cell customer-statistics-section" key={`${item.name}-${index}`}><b><span className="customer-statistics-count">{formatCount(item.count)}</span></b><span>{item.name || 'Без раздела'}</span></div>
                    ))}</td>
                  </tr>
                ))}
              </Fragment>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
}

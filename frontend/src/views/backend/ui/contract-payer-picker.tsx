"use client";

import { useState } from 'react';
import { useApi } from './live-staff';

type Organization = { id: string; shortName?: string; longName?: string };

export function ContractPayerPicker({ initialId, initialName }: { initialId?: string; initialName?: string }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(initialId ?? '');
  const [label, setLabel] = useState(initialName);
  const { data, error } = useApi<{items: Organization[]}>(
    'customers?maxResultCount=1000&searchStr=' + encodeURIComponent(query.trim()), 'nest');
  const organizations = data?.items ?? [];
  return (
    <label>
      Карточка плательщика
      <span style={{display:"grid",gap:6,minWidth:0}}>
      <input type="search" aria-label="Поиск плательщика" placeholder="Поиск организации" value={query} onChange={event=>setQuery(event.target.value)} />
      <select name="payerOrganizationId" aria-label="Карточка плательщика" value={selected} onChange={event=>{setSelected(event.target.value);setLabel(event.target.selectedOptions[0].text);}}>
        <option value="">{error ? 'Список организаций недоступен' : data ? 'Без привязки' : 'Загружаем организации…'}</option>
        {selected && !organizations.some(({ id }) => id === selected) && (
          <option value={selected}>{label || 'Текущий плательщик'}</option>
        )}
        {organizations.map(({ id, longName, shortName }) => (
          <option key={id} value={id}>{longName || shortName || id}</option>
        ))}
      </select>
      </span>
    </label>
  );
}

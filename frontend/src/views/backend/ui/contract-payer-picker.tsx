"use client";

import { useApi } from './live-staff';

type Organization = { id: string; shortName?: string; longName?: string };

export function ContractPayerPicker({ initialId, initialName }: { initialId?: string; initialName?: string }) {
  const { data, error } = useApi<Organization[]>('tenant-profiles/tenant-profile-list', 'nest');
  const organizations = data ?? [];
  return (
    <label>
      Карточка плательщика
      <select name="payerOrganizationId" aria-label="Карточка плательщика" defaultValue={initialId ?? ''} disabled={!data}>
        <option value="">{error ? 'Список организаций недоступен' : data ? 'Без привязки' : 'Загружаем организации…'}</option>
        {initialId && !organizations.some(({ id }) => id === initialId) && (
          <option value={initialId}>{initialName || 'Текущий плательщик'}</option>
        )}
        {organizations.map(({ id, longName, shortName }) => (
          <option key={id} value={id}>{longName || shortName || id}</option>
        ))}
      </select>
    </label>
  );
}

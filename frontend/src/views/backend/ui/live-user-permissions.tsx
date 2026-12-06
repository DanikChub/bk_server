"use client";

import { useMemo, useState } from 'react';
import { nestBackend, useApi } from './live-staff';

type Permission = { name: string; side: string; source: string };
type Identity = { tenantId: string | null; roles: string[]; permissions: string[] };

export function LiveUserPermissions({ userId, tenantId }: { userId: string; tenantId: string | null }) {
  const identity = useApi<Identity>('me');
  const isAdmin = Boolean(identity.data?.tenantId === null && identity.data.roles.includes('admin'));
  const canManage = isAdmin || Boolean(identity.data?.permissions.includes('AbpIdentity.Users.ManagePermissions'));
  const catalog = useApi<Permission[]>('access/permissions', 'nest', canManage);
  const grants = useApi<string[]>(`access/users/${encodeURIComponent(userId)}/permissions`, 'nest', canManage);
  const [notice, setNotice] = useState('');
  const available = useMemo(() => (catalog.data ?? []).filter((permission) =>
    permission.side === 'both' || permission.side === (tenantId ? 'tenant' : 'host'),
  ), [catalog.data, tenantId]);
  const grouped = useMemo(() => {
    const groups = new Map<string, Permission[]>();
    for (const permission of available) {
      const group = permission.name.split('.')[0] ?? 'Другие';
      groups.set(group, [...(groups.get(group) ?? []), permission]);
    }
    return [...groups.entries()].sort(([left], [right]) => left.localeCompare(right, 'ru'));
  }, [available]);

  if (!canManage) return null;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const permissions = new FormData(event.currentTarget).getAll('permission').map(String).sort();
    try {
      await nestBackend(`access/users/${encodeURIComponent(userId)}/permissions/replace`, 'PUT', { permissions });
      grants.reload();
      setNotice('Прямые разрешения пользователя сохранены');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Не удалось сохранить разрешения');
    }
  }

  if (!grants.data) return <section className="panel" role={grants.error ? 'alert' : 'status'}>{grants.error || 'Загрузка прямых разрешений…'}</section>;
  if (!catalog.data) return <section className="panel" role={catalog.error ? 'alert' : 'status'}>{catalog.error || 'Загрузка каталога разрешений…'}</section>;

  return (
    <section className="panel" aria-label="Прямые разрешения пользователя">
      <h2>Прямые разрешения пользователя</h2>
      <p>Эти разрешения действуют отдельно от grants назначенных ролей.</p>
      {catalog.error && <p role="alert">{catalog.error}</p>}
      <form key={`${userId}:${grants.data.join('|')}`} onSubmit={save}>
        {grouped.map(([group, entries]) => (
          <details key={group} className="panel">
            <summary>{group}</summary>
            <div className="details-grid">{entries.map((permission) => (
              <label key={permission.name}>
                <input type="checkbox" name="permission" value={permission.name} defaultChecked={grants.data?.includes(permission.name)} />
                {permission.name}
              </label>
            ))}</div>
          </details>
        ))}
        <button className="primary-button">Сохранить прямые разрешения</button>
      </form>
      <p role="status">{notice}</p>
    </section>
  );
}

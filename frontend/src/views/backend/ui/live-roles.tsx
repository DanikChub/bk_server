"use client";

import { useMemo, useState } from 'react';
import { PageHeading } from '@/shared/ui/page-heading/page-heading';
import { nestBackend, useApi } from './live-staff';

type Role = {
  id: string;
  name: string;
  tenantId: string | null;
  isStatic: boolean;
  isDefault: boolean;
  isPublic: boolean;
};
type Permission = { name: string; side: string; source: string };
type RoleDetails = Role & { permissions: string[] };
type Identity = { id: string; tenantId: string | null; roles: string[]; permissions: string[] };

const isAdmin = (me: Identity | null) => Boolean(me?.tenantId === null && me.roles.includes('admin'));
const can = (me: Identity | null, permission: string) => isAdmin(me) || Boolean(me?.permissions.includes(permission));

export function LiveRoles() {
  const { data: roles, error, reload } = useApi<Role[]>('access/roles', 'nest');
  const identity = useApi<Identity>('me');
  const permissions = useApi<Permission[]>('access/permissions', 'nest');
  const [selectedId, setSelectedId] = useState('');
  const [newName, setNewName] = useState('');
  const [notice, setNotice] = useState('');

  async function createRole(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const created = await nestBackend<Role>('access/roles', 'POST', { name: newName });
      setSelectedId(created.id);
      setNewName('');
      setNotice('Роль создана');
      reload();
    } catch (createError) {
      setNotice(createError instanceof Error ? createError.message : 'Не удалось создать роль');
    }
  }

  return (
    <div>
      <PageHeading title="Роли и права" breadcrumbs={[{ label: 'Администрирование' }, { label: 'Роли и права' }]} />
      <section className="panel">
        {can(identity.data, 'AbpIdentity.Roles.Create') && (
          <form className="toolbar" onSubmit={createRole}>
            <label>Новая роль<input value={newName} onChange={(event) => setNewName(event.target.value)} maxLength={256} required /></label>
            <button className="primary-button">Создать роль</button>
          </form>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>Название</th><th>Область</th><th>Системная</th><th>По умолчанию</th><th>Действие</th></tr></thead>
            <tbody>{roles?.map((role) => (
              <tr key={role.id} aria-selected={role.id === selectedId}>
                <td>{role.name}</td>
                <td>{role.tenantId ? 'Организация' : 'Общая'}</td>
                <td>{role.isStatic ? 'Да' : 'Нет'}</td>
                <td>{role.isDefault ? 'Да' : 'Нет'}</td>
                <td><button className="secondary-button" onClick={() => setSelectedId(role.id)}>Открыть</button></td>
              </tr>
            ))}</tbody>
          </table>
          {roles && roles.length === 0 && <p>Роли не найдены.</p>}
        </div>
        <p role="status">{notice}</p>
      </section>
      {selectedId && (
        <RoleEditor
          key={selectedId}
          id={selectedId}
          permissions={permissions.data ?? []}
          canEdit={can(identity.data, 'AbpIdentity.Roles.Update')}
          canManagePermissions={can(identity.data, 'AbpIdentity.Roles.ManagePermissions')}
          canDelete={can(identity.data, 'AbpIdentity.Roles.Delete')}
          onClose={() => setSelectedId('')}
          onUpdated={() => { reload(); setNotice('Изменения роли сохранены'); }}
        />
      )}
    </div>
  );
}

function RoleEditor({
  id,
  permissions,
  canEdit,
  canManagePermissions,
  canDelete,
  onClose,
  onUpdated,
}: {
  id: string;
  permissions: Permission[];
  canEdit: boolean;
  canManagePermissions: boolean;
  canDelete: boolean;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const { data, error, reload } = useApi<RoleDetails>(`access/roles/${encodeURIComponent(id)}`, 'nest');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const groupedPermissions = useMemo(() => {
    const groups = new Map<string, Permission[]>();
    for (const permission of permissions) {
      const group = permission.name.split('.')[0] ?? 'Другие';
      groups.set(group, [...(groups.get(group) ?? []), permission]);
    }
    return [...groups.entries()].sort(([left], [right]) => left.localeCompare(right, 'ru'));
  }, [permissions]);

  const locked = Boolean(data?.isStatic || data?.name === 'admin');

  async function saveName(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await nestBackend(`access/roles/${encodeURIComponent(id)}`, 'PATCH', { name: form.get('name') });
      reload();
      onUpdated();
      setNotice('Название роли сохранено');
    } catch (saveError) {
      setNotice(saveError instanceof Error ? saveError.message : 'Не удалось сохранить название');
    }
  }

  async function saveGrants(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      await nestBackend(`access/roles/${encodeURIComponent(id)}/permissions/replace`, 'PUT', {
        permissions: form.getAll('permission').map(String).sort(),
      });
      reload();
      onUpdated();
      setNotice('Разрешения сохранены');
    } catch (saveError) {
      setNotice(saveError instanceof Error ? saveError.message : 'Не удалось сохранить разрешения');
    } finally {
      setSaving(false);
    }
  }

  async function deleteRole() {
    if (!data || !window.confirm(`Удалить роль «${data.name}»?`)) return;
    try {
      await nestBackend(`access/roles/${encodeURIComponent(id)}`, 'DELETE');
      onUpdated();
      onClose();
    } catch (deleteError) {
      setNotice(deleteError instanceof Error ? deleteError.message : 'Не удалось удалить роль');
    }
  }

  return (
    <section className="panel" aria-label="Карточка роли">
      <div className="toolbar"><h2>{data?.name ?? 'Загрузка роли…'}</h2><button className="secondary-button" onClick={onClose}>Закрыть</button></div>
      {error && <p role="alert">{error}</p>}
      {data && <>
        <p>{data.tenantId ? 'Роль организации' : 'Общая роль'}{data.isDefault ? ' · назначается по умолчанию' : ''}{locked ? ' · системная, редактирование запрещено' : ''}</p>
        {canEdit && !locked && <form key={`${data.id}:${data.name}`} className="toolbar" onSubmit={saveName}><label>Название<input name="name" defaultValue={data.name} maxLength={256} required /></label><button className="primary-button">Сохранить название</button></form>}
        {canManagePermissions && <form key={`${data.id}:${data.permissions.join('|')}`} onSubmit={saveGrants}>
          <h3>Разрешения</h3>
          {groupedPermissions.map(([group, entries]) => (
            <details key={group} className="panel">
              <summary>{group}</summary>
              <div className="details-grid">{entries.map((permission) => (
                <label key={permission.name}>
                  <input
                    type="checkbox"
                    name="permission"
                    value={permission.name}
                    defaultChecked={data.permissions.includes(permission.name)}
                    disabled={locked || saving}
                  />
                  {permission.name}
                </label>
              ))}</div>
            </details>
          ))}
          {!locked && <button className="primary-button" disabled={saving}>{saving ? 'Сохранение…' : 'Сохранить разрешения'}</button>}
        </form>}
        {canDelete && !locked && <button className="secondary-button" onClick={() => void deleteRole()}>Удалить роль</button>}
      </>}
      <p role="status">{notice}</p>
    </section>
  );
}

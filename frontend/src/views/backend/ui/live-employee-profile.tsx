"use client";

import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PageHeading } from '@/shared/ui/page-heading/page-heading';
import { nestBackend, nestBackendForm, useApi } from './live-staff';
import { LiveUserPermissions } from './live-user-permissions';
import { splitLegacyEmployeeFio } from '../model/employee-create-form';
import './live-employee-profile.css';

type Employee = Record<string, unknown> & { roles?: Array<{ id: string; name: string }> };
const text = (value: unknown) => String(value ?? '');
const dateInput = (value: unknown) => {
  if (!value) return '';
  const date = new Date(text(value));
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

export function LiveEmployeeProfile({ id }: { id: string }) {
  const router = useRouter();
  const { data, error } = useApi<Employee>(`employees/${encodeURIComponent(id)}`, 'nest');
  const identity = useApi<{ permissions: string[] }>('me');
  const canEdit = Boolean(identity.data?.permissions.includes('EmployeeProfileManagement.Edit'));
  const canViewPassword = Boolean(identity.data?.permissions.includes('EmployeeProfileManagement.Create'));
  const availableRoles = useApi<Array<{ id: string; name: string }>>('access/roles', 'nest', canEdit);
  const [notice, setNotice] = useState('');
  const [avatarRevision, setAvatarRevision] = useState(0);
  const [currentPassword, setCurrentPassword] = useState<string | null>(null);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit) return;
    const form = new FormData(event.currentTarget);
    const fio = String(form.get('fio') ?? '');
    const password = String(form.get('password') ?? '');
    const roleNames = form.getAll('roles').map(String).filter(Boolean);
    const birthday = String(form.get('birthday') ?? '');
    const employmentStartDate = String(form.get('employmentStartDate') ?? '');
    const employmentEndDate = String(form.get('employmentEndDate') ?? '');
    try {
      await nestBackend(`employees/${encodeURIComponent(id)}`, 'PUT', {
        ...splitLegacyEmployeeFio(fio),
        jobPost: form.get('jobPost'),
        department: form.get('department'),
        email: form.get('email'),
        personalPhone: String(form.get('personalPhone') ?? '') || null,
        ...(String(form.get('workPhone') ?? '')
          ? { workPhone: String(form.get('workPhone')) }
          : {}),
        ...(birthday ? { birthday: new Date(`${birthday}T00:00:00.000Z`).toISOString() } : {}),
        employmentStartDate: employmentStartDate ? new Date(`${employmentStartDate}T00:00:00.000Z`).toISOString() : null,
        employmentEndDate: employmentEndDate ? new Date(`${employmentEndDate}T00:00:00.000Z`).toISOString() : null,
        ...(password ? { password } : {}),
        ...(roleNames.length ? { roleNames } : {}),
      });
      const avatar = form.get('avatar');
      if (avatar instanceof File && avatar.size) {
        const image = new FormData();
        image.set('file', avatar);
        await nestBackendForm(`employees/${encodeURIComponent(id)}/avatar`, image);
        setAvatarRevision((value) => value + 1);
      }
      router.push('/employees');
      router.refresh();
    } catch (saveError) {
      setNotice(saveError instanceof Error ? saveError.message : 'Не удалось сохранить изменения');
    }
  }

  async function loadCurrentPassword() {
    try {
      setCurrentPassword(await nestBackend<string>(`employees/${encodeURIComponent(id)}/password`));
    } catch (passwordError) {
      setNotice(passwordError instanceof Error ? passwordError.message : 'Не удалось прочитать текущий пароль');
    }
  }

  if (error) return <section className="panel" role="alert"><p>{error}</p><Link href="/employees">К списку сотрудников</Link></section>;
  const birthday = data?.birthday ? new Date(text(data.birthday)).toISOString().slice(0, 10) : '';
  const fio = [data?.lastName, data?.firstName, data?.middleName].map(text).join(' ');
  return <div>
    <PageHeading title={data ? [data.lastName, data.firstName, data.middleName].map(text).filter(Boolean).join(' ') : 'Карточка сотрудника'} breadcrumbs={[{ label: 'Сотрудники', href: '/employees' }, { label: 'Карточка' }]} />
    <section className="panel">
      {Boolean(data?.userAvatarFileId) && <Image src={`/api/nest/employees/${encodeURIComponent(id)}/avatar?rev=${avatarRevision}`} alt="Фото сотрудника" width={120} height={120} unoptimized />}
      <form className="details-grid employee-profile-form" onSubmit={save}>
        <fieldset disabled={!canEdit}>
        <label>Логин<input value={text(data?.login)} readOnly /></label>
        <label>Email<input name="email" type="email" defaultValue={text(data?.email)} required /></label>
        <label>ФИО сотрудника<input name="fio" defaultValue={fio} maxLength={768} /></label>
        <label>Должность<input name="jobPost" defaultValue={text(data?.jobPost)} maxLength={2000} /></label>
        <label>Отдел<input name="department" defaultValue={text(data?.department)} maxLength={256} /></label>
        <label>Личный телефон<input name="personalPhone" type="tel" defaultValue={text(data?.personalPhone)} maxLength={16} /></label>
        <label>Рабочий телефон<input name="workPhone" type="tel" defaultValue={text(data?.workPhone ?? data?.phone)} maxLength={16} /></label>
        <label>Дата рождения<input name="birthday" type="date" defaultValue={birthday} /></label>
        <label>Дата начала работы<input name="employmentStartDate" type="date" defaultValue={dateInput(data?.employmentStartDate)} /></label>
        <label>Дата окончания работы<input name="employmentEndDate" type="date" defaultValue={dateInput(data?.employmentEndDate)} /></label>
        {canEdit ? <label>Роли<select key={`${data?.id}:${availableRoles.data?.length ?? 0}`} name="roles" multiple size={5} defaultValue={data?.roles?.map((role) => role.name) ?? []}>{availableRoles.data?.map((role) => <option key={role.id} value={role.name}>{role.name}</option>)}</select>{availableRoles.error&&<span role="alert">{availableRoles.error}</span>}</label> : <label>Роли<input readOnly value={data?.roles?.map((role) => role.name).join(', ') ?? ''} /></label>}
        {canEdit && <label>Новый пароль<input name="password" type="password" autoComplete="new-password" minLength={8} /></label>}
        {canEdit && <label>Новое фото<input name="avatar" type="file" accept="image/png,image/jpeg,image/webp" /></label>}
        {canEdit && <button className="primary-button">Сохранить</button>}
        </fieldset>
      </form>
      {canViewPassword && <div className="details-grid employee-profile-password"><label>Текущий пароль<input aria-label="Текущий пароль" readOnly value={currentPassword ?? ''} /><button type="button" className="secondary-button" onClick={() => void loadCurrentPassword()}>{currentPassword === null ? 'Показать текущий пароль' : 'Обновить текущий пароль'}</button></label></div>}
      <p role="status">{notice}</p>
    </section>
    {typeof data?.identityUserId === 'string' && <LiveUserPermissions userId={data.identityUserId} tenantId={null} />}
  </div>;
}

"use client";

import Link from 'next/link';
import Image from 'next/image';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { PageHeading } from '@/shared/ui/page-heading/page-heading';
import { generateCustomerPassword } from '@/views/customers/model/customer-password';
import { canSubmitEmployeeCreate, defaultEmployeeRoleNames, splitLegacyEmployeeFio, toggleEmployeeRole } from '../model/employee-create-form';
import { nestBackend, nestBackendForm, useApi } from './live-staff';
import './live-employee-create.css';

type Role = { id: string; name: string };
type CreatedEmployee = { id: string; identityUserId: string; login: string };

const dateIso = (value: FormDataEntryValue | null) => {
  if (!value) return undefined;
  return new Date(`${String(value)}T00:00:00.000Z`).toISOString();
};

export function LiveEmployeeCreate() {
  const router = useRouter();
  const identity = useApi<{ permissions: string[] }>('me');
  const canCreate = Boolean(identity.data?.permissions.includes('EmployeeProfileManagement.Create'));
  const roles = useApi<Role[]>('access/roles', 'nest', canCreate);
  const defaultRoleNames = defaultEmployeeRoleNames(roles.data ?? []);
  const [roleSelection, setRoleSelection] = useState<string[] | null>(null);
  const [rolesOpen, setRolesOpen] = useState(false);
  const selectedRoleNames = roleSelection ?? defaultRoleNames;
  const selectedRoleLabels = selectedRoleNames.map((name) => roles.data?.find((role) => role.name === name)?.name ?? name);
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [created, setCreated] = useState<CreatedEmployee | null>(null);
  const [avatarName, setAvatarName] = useState('');

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canCreate || busy || created) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setNotice('');
    try {
      const employee = await nestBackend<CreatedEmployee>('employees', 'POST', {
        login: form.get('login'),
        password: form.get('password'),
        email: String(form.get('email') ?? '').trim() || undefined,
        ...splitLegacyEmployeeFio(String(form.get('fio') ?? '')),
        department: String(form.get('department') ?? ''),
        jobPost: String(form.get('jobPost') ?? '') || undefined,
        personalPhone: String(form.get('personalPhone') ?? '') || undefined,
        workPhone: String(form.get('workPhone') ?? '') || undefined,
        birthday: dateIso(form.get('birthday')),
        employmentStartDate: dateIso(form.get('employmentStartDate')),
        employmentEndDate: dateIso(form.get('employmentEndDate')),
        roleNames: selectedRoleNames,
      });
      setCreated(employee);
      const avatar = form.get('avatar');
      if (avatar instanceof File && avatar.size > 0) {
        const upload = new FormData();
        upload.set('file', avatar);
        try {
          await nestBackendForm(`employees/${encodeURIComponent(employee.id)}/avatar`, upload);
        } catch (avatarError) {
          setNotice(`Сотрудник создан, но фото не загружено: ${avatarError instanceof Error ? avatarError.message : 'ошибка загрузки'}`);
          return;
        }
      }
      router.push(`/employees/${encodeURIComponent(employee.id)}`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Не удалось создать сотрудника');
    } finally {
      setBusy(false);
    }
  }

  if (identity.error) return <section className="panel" role="alert"><p>{identity.error}</p><Link href="/client/login">Войти в систему</Link></section>;
  if (!identity.data) return <section className="panel" role="status">Проверяем права доступа…</section>;
  if (identity.data && !canCreate) return <section className="panel" role="alert"><p>Недостаточно прав для создания сотрудника.</p><Link href="/employees">К списку сотрудников</Link></section>;

  return <div>
    <PageHeading title="Новый сотрудник" breadcrumbs={[{ label: 'Администрирование' }, { label: 'Сотрудники КВ', href: '/employees' }, { label: 'Новый сотрудник' }]} />
    <section className="panel employee-create-page">
      <form className="employee-create-page-form" onSubmit={create}>
        <h2 className="employee-create-page-heading">Новый сотрудник:</h2>
        <div className="employee-create-page-photo">
          <div className="employee-create-page-avatar" role="img" aria-label="Фото сотрудника по умолчанию"><Image src="/design/new/employee-avatar-person.svg" alt="" width={75} height={96} /></div>
          <label htmlFor="employee-avatar">Изменить фото</label>
          <input id="employee-avatar" name="avatar" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setAvatarName(event.currentTarget.files?.[0]?.name ?? '')} />
          <span>{avatarName}</span>
        </div>

        <div className="employee-create-page-fields">
          <label className="employee-create-row"><span>ФИО</span><input name="fio" required maxLength={768} autoComplete="name" placeholder="Введите ФИО сотрудника" /></label>
          <label className="employee-create-row"><span>Отдел</span><input name="department" maxLength={256} placeholder="Введите отдел" /></label>
          <label className="employee-create-row"><span>Подпись</span><input name="jobPost" maxLength={2000} placeholder="Введите подпись" /></label>
          <label className="employee-create-row employee-create-row-short"><span>Телефон личный</span><input name="personalPhone" type="tel" maxLength={16} autoComplete="tel" placeholder="+7" /></label>
          <label className="employee-create-row employee-create-row-short"><span>Телефон рабочий</span><input name="workPhone" type="tel" required maxLength={16} placeholder="+7" /></label>
          <label className="employee-create-row"><span>E-mail</span><input name="email" type="email" maxLength={256} autoComplete="email" placeholder="Введите e-mail пользователя" /></label>
          <label className="employee-create-row"><span>Дата рождения</span><input name="birthday" type="date" /></label>
          <div className="employee-create-row employee-create-row-short"><span id="employee-role-label">Роль</span><div className="employee-role-picker"><button type="button" className="employee-role-picker-trigger" aria-labelledby="employee-role-label" aria-expanded={rolesOpen} aria-controls="employee-role-options" onClick={() => setRolesOpen((open) => !open)}><span>{selectedRoleLabels.join(', ') || 'Выберите роль'}</span><span className="employee-role-picker-caret" aria-hidden="true"/></button>{rolesOpen && <div id="employee-role-options" className="employee-role-picker-options" role="group" aria-labelledby="employee-role-label">{roles.data?.map((role) => {const checked = selectedRoleNames.includes(role.name);return <label key={role.id} className="employee-role-picker-option"><input type="checkbox" checked={checked} onChange={() => setRoleSelection((current) => toggleEmployeeRole(current ?? defaultRoleNames, role.name))}/><span>{role.name}</span></label>})}</div>}</div>{roles.error && <span role="alert">{roles.error}</span>}</div>
          <label className="employee-create-row"><span>Дата приема на работу</span><input name="employmentStartDate" type="date" /></label>
          <label className="employee-create-row"><span>Дата увольнения</span><input name="employmentEndDate" type="date" /></label>
          <label className="employee-create-row"><span>Логин</span><input name="login" required maxLength={256} autoComplete="username" placeholder="Введите логин" /></label>
          <label className="employee-create-row"><span>Временный пароль</span><div className="employee-password-control"><input name="password" type={passwordVisible ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.currentTarget.value)} required minLength={8} maxLength={128} autoComplete="new-password" placeholder="Введите временный пароль" /><button type="button" className="employee-password-toggle" onClick={() => setPasswordVisible((visible) => !visible)} aria-label={passwordVisible ? 'Скрыть пароль' : 'Показать пароль'}>{passwordVisible ? 'Скрыть' : 'Показать'}</button><button type="button" className="employee-password-generate" onClick={() => setPassword(generateCustomerPassword())}>Сгенерировать пароль</button></div></label>
        </div>

        {notice && <p className="employee-create-page-notice" role="alert">{notice}{created && <> <Link href={`/employees/${encodeURIComponent(created.id)}`}>Открыть карточку сотрудника</Link></>}</p>}
        {roles.error && <div role="alert">
          <p>Не удалось загрузить роли.</p>
          <button type="button" className="secondary-button" onClick={roles.reload}>Повторить загрузку ролей</button>
        </div>}
        <div className="employee-create-page-actions">
          <Link className="secondary-button" href="/employees"><span className="employee-create-cancel-icon" aria-hidden="true"><Image src="/design/new/employee-back.svg" alt="" width={25} height={17} /></span>Отменить</Link>
          <button className="primary-button" disabled={Boolean(created) || !canSubmitEmployeeCreate(canCreate, roles.data, busy)}>{busy ? 'Создаём…' : 'Создать'}</button>
        </div>
      </form>
    </section>
  </div>;
}

"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { PageHeading } from "@/shared/ui/page-heading/page-heading";
import { nestBackend, useApi } from "./live-staff";
import "./live-tenant-profiles.css";

type TenantProfile = {
  id: string;
  shortName: string;
  longName: string;
  address: string;
};
type Identity = {
  roles: string[];
  permissions: string[];
  tenantId: string | null;
};
type ProfilePage = { items: TenantProfile[]; totalCount: number };
type FormValue = TenantProfile & {
  adminEmailAddress: string;
  adminPassword: string;
};
const empty: FormValue = {
  id: "",
  shortName: "",
  longName: "",
  address: "",
  adminEmailAddress: "",
  adminPassword: "",
};

export function LiveTenantProfiles() {
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<TenantProfile | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<FormValue>(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const me = useApi<Identity>("me");
  const can = (permission: string) =>
    Boolean(me.data?.roles.includes("admin") && !me.data.tenantId) ||
    Boolean(me.data?.permissions.includes(permission));
  const canEdit = can("TenantProfileManagement.Edit");
  const canDelete = can("TenantProfileManagement.Delete");
  const query = useMemo(
    () =>
      `tenant-profiles?skipCount=${page * 10}&maxResultCount=10&sorting=ShortName%20asc`,
    [page],
  );
  const list = useApi<ProfilePage>(query, "nest");

  const close = () => {
    setEditing(null);
    setCreating(false);
    setForm(empty);
    setError("");
  };
  const updateForm = (key: keyof FormValue, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (creating)
        await nestBackend("tenant-profiles/provision", "POST", {
          shortName: form.shortName,
          longName: form.longName,
          address: form.address,
          adminEmailAddress: form.adminEmailAddress,
          adminPassword: form.adminPassword,
        });
      else if (editing)
        await nestBackend(`tenant-profiles/${editing.id}`, "PUT", {
          id: editing.id,
          shortName: form.shortName,
          longName: form.longName,
          address: form.address,
        });
      close();
      list.reload();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Не удалось сохранить профиль.",
      );
    } finally {
      setBusy(false);
    }
  };
  const remove = async (profile: TenantProfile) => {
    if (
      !window.confirm(`Вы действительно хотите удалить ${profile.shortName}?`)
    )
      return;
    setError("");
    try {
      await nestBackend(`tenant-profiles/${profile.id}`, "DELETE");
      list.reload();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Не удалось удалить профиль.",
      );
    }
  };

  return (
    <main className="tenant-profiles-page">
      <PageHeading title="Профили тенантов" />
      <section className="panel tenant-profiles-panel">
        <header className="tenant-profiles-toolbar">
          <h2>Профили тенантов</h2>
          <button
            className="primary-button"
            onClick={() => {
              setForm(empty);
              setCreating(true);
            }}
          >
            <Plus size={16} />
            Новый тенант
          </button>
        </header>
        {error && (
          <p className="tenant-profiles-error" role="alert">
            {error}
          </p>
        )}
        {list.error && (
          <p className="tenant-profiles-error" role="alert">
            {list.error}
          </p>
        )}
        <div className="tenant-profiles-scroll">
          <table className="tenant-profiles-table">
            <thead>
              <tr>
                <th>Действия</th>
                <th>Краткое наименование</th>
                <th>Полное наименование</th>
                <th>Адрес</th>
              </tr>
            </thead>
            <tbody>
              {list.data?.items.map((profile) => (
                <tr key={profile.id}>
                  <td className="tenant-profiles-actions">
                    {canEdit && (
                      <button
                        aria-label={`Изменить ${profile.shortName}`}
                        onClick={() => {
                          setEditing(profile);
                          setForm({ ...empty, ...profile });
                        }}
                      >
                        <Pencil size={16} />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        aria-label={`Удалить ${profile.shortName}`}
                        onClick={() => void remove(profile)}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </td>
                  <td>{profile.shortName}</td>
                  <td>{profile.longName}</td>
                  <td>{profile.address}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <footer className="tenant-profiles-footer">
          <span>Всего: {list.data?.totalCount ?? "—"}</span>
          <div>
            <button
              disabled={page === 0}
              onClick={() => setPage((current) => Math.max(0, current - 1))}
            >
              Назад
            </button>
            <span>Страница {page + 1}</span>
            <button
              disabled={!list.data || (page + 1) * 10 >= list.data.totalCount}
              onClick={() => setPage((current) => current + 1)}
            >
              Далее
            </button>
          </div>
        </footer>
      </section>
      {(creating || editing) && (
        <div
          className="tenant-profile-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) close();
          }}
        >
          <section
            className="tenant-profile-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tenant-profile-title"
          >
            <form onSubmit={save}>
              <h2 id="tenant-profile-title">
                {creating ? "Новый тенант" : "Изменить профиль"}
              </h2>
              <label>
                Краткое наименование
                <input
                  required
                  maxLength={1000}
                  value={form.shortName}
                  onChange={(event) =>
                    updateForm("shortName", event.target.value)
                  }
                />
              </label>
              <label>
                Полное наименование
                <input
                  required
                  maxLength={1000}
                  value={form.longName}
                  onChange={(event) =>
                    updateForm("longName", event.target.value)
                  }
                />
              </label>
              <label>
                Адрес
                <input
                  required
                  maxLength={2000}
                  value={form.address}
                  onChange={(event) =>
                    updateForm("address", event.target.value)
                  }
                />
              </label>
              {creating && (
                <>
                  <label>
                    Email администратора
                    <input
                      type="email"
                      required
                      maxLength={256}
                      value={form.adminEmailAddress}
                      onChange={(event) =>
                        updateForm("adminEmailAddress", event.target.value)
                      }
                    />
                  </label>
                  <label>
                    Пароль администратора
                    <input
                      type="password"
                      required
                      minLength={1}
                      maxLength={128}
                      value={form.adminPassword}
                      onChange={(event) =>
                        updateForm("adminPassword", event.target.value)
                      }
                    />
                  </label>
                </>
              )}
              {error && (
                <p className="tenant-profiles-error" role="alert">
                  {error}
                </p>
              )}
              <div className="tenant-profile-modal-actions">
                <button type="button" disabled={busy} onClick={close}>
                  Отмена
                </button>
                <button className="primary-button" disabled={busy}>
                  {busy ? "Сохранение…" : "Сохранить"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}

"use client";
/* eslint-disable @next/next/no-img-element */
import { Fragment, useRef, useState } from "react";
import {
  PortalState,
  usePortal,
} from "@/entities/client-portal/model/portal-provider";
import { PortalIcon, date, dateTime } from "./portal-common";
import { PortalDialog } from "./portal-dialog";
import { PortalLink, usePortalDesign } from "@/shared/lib/client-design";
import {
  filterPortalContracts,
  formatContractMonth,
  portalRenewalWarning,
  sortContractMonths,
  summarizeContractLimits,
} from "@/entities/client-portal/model/contracts";

export function ClientProfilePage() {
  return (
    <PortalState>
      <Profile />
    </PortalState>
  );
}
function Profile() {
  const { data, repository, reload } = usePortal();
  const design = usePortalDesign();
  const photoInput = useRef<HTMLInputElement>(null);
  const [photoError, setPhotoError] = useState("");
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState<string[] | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dismissedRenewal, setDismissedRenewal] = useState<string>();
  if (!data) return null;
  const { profile, contracts } = data;
  const renewal = design === "new" && profile.organization.active
    ? portalRenewalWarning(data.ticketContracts)
    : undefined;
  const dayForm = renewal && new Intl.PluralRules("ru").select(renewal.days);
  const givenNames = [profile.firstName, profile.middleName].filter(Boolean).join(" ");
  const initiallyExpanded = contracts.find((contract) => contract.active)?.id;
  const expandedIds =
    expanded ?? (initiallyExpanded ? [initiallyExpanded] : []);
  async function save(form: HTMLFormElement) {
    setBusy(true);
    const values = new FormData(form);
    try {
      await repository.updateProfile({
        firstName: String(values.get("firstName")),
        lastName: String(values.get("lastName")),
        middleName: String(values.get("middleName")),
        position: String(values.get("position")),
        phone: String(values.get("phone")),
        email: String(values.get("email")),
        birthDate: String(values.get("birthDate")),
      });
      await reload();
      setEditing(false);
      setError("");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Не удалось сохранить профиль.",
      );
    } finally {
      setBusy(false);
    }
  }
  const shown = filterPortalContracts(contracts, query);
  return (
    <>
      <header className="portal-profile-title">
        <button
          type="button"
          className={`portal-avatar portal-avatar--large ${profile.avatarUrl ? "has-photo" : ""}`}
          aria-label="Изменить фото"
          onClick={() => photoInput.current?.click()}
        >
          <img
            src={profile.avatarUrl ?? "/design/client/33eed.png"}
            width={75}
            height={95.8335}
            alt=""
          />
        </button>
        <input
          type="file"
          hidden
          ref={photoInput}
          accept="image/png,image/jpeg,image/webp"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              await repository.updateAvatar(file);
              await reload();
              setPhotoError("");
            } catch (error) {
              setPhotoError(
                error instanceof Error
                  ? error.message
                  : "Не удалось изменить фото.",
              );
            }
          }}
        />
        <div>
          <h1>
            {(profile.lastName || !givenNames) && (
              <span>{profile.lastName || profile.name}</span>
            )}
            {givenNames && <span>{givenNames}</span>}
          </h1>
        </div>
      </header>
      {photoError && (
        <p role="alert" className="portal-error">
          {photoError}
        </p>
      )}
      <div className="portal-profile-info">
        <section className="portal-profile-fields">
          <h2>Личные данные</h2>
          <dl>
            <div>
              <dt>Должность:</dt>
              <dd>{profile.position}</dd>
            </div>
            <div>
              <dt>Телефон:</dt>
              <dd>
                <a href={`tel:${profile.phone.replace(/\D/g, "")}`}>
                  {profile.phone}
                </a>
              </dd>
            </div>
            <div>
              <dt>e-mail:</dt>
              <dd>
                <a href={`mailto:${profile.email}`}>{profile.email}</a>
              </dd>
            </div>
            <div>
              <dt>Дата рождения:</dt>
              <dd>{date(profile.birthDate)}</dd>
            </div>
          </dl>
          <button
            className="portal-profile-edit-button"
            onClick={() => setEditing(true)}
          >
            <PortalIcon file="db998.svg" />
            Изменить данные
          </button>
        </section>
        <section className="portal-organization">
          <h2>Моя организация:</h2>
          <dl>
            <div>
              <dt>Наименование:</dt>
              <dd>{profile.organization.name}</dd>
            </div>
            <div>
              <dt>ИНН / КПП:</dt>
              <dd>
                {profile.organization.inn} / {profile.organization.kpp}
              </dd>
            </div>
            <div>
              <dt>Адрес:</dt>
              <dd>{profile.organization.address}</dd>
            </div>
          </dl>
        </section>
      </div>
      <div className="portal-profile-bottom">
        <section className="portal-profile-contracts">
          <header className="portal-profile-contract-heading">
            <h2>Подключенные пакеты услуг:</h2>
            <button
              type="button"
              className="portal-profile-filter-button"
              aria-label="Поиск по подключенным пакетам"
              aria-expanded={filtersOpen}
              aria-controls="portal-profile-contract-search"
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <PortalIcon file="bcba8.svg" />
            </button>
            {filtersOpen && (
              <form
                id="portal-profile-contract-search"
                className="portal-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  setQuery(search.trim());
                }}
              >
                <input
                  placeholder="Поиск по договорам"
                  aria-label="Поиск по договорам"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <button className="primary-button">Найти</button>
              </form>
            )}
          </header>
          <div
            className="table-scroll portal-profile-contract-scroll"
            tabIndex={0}
            aria-label="Договоры и лимиты"
          >
            <table className="portal-table portal-contract-table">
              <thead>
                <tr>
                  <th>Статус</th>
                  <th>Номер договора</th>
                  <th>Пакет услуг</th>
                  <th>Срок действия с...</th>
                  <th>Срок действия по...</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((contract) => {
                  const isExpanded = expandedIds.includes(contract.id);
                  const limits = summarizeContractLimits(contract.months);
                  const months = sortContractMonths(contract.months);
                  return (
                    <Fragment key={contract.id}>
                      <tr>
                        <td>
                          <button
                            className={`portal-contract-state ${contract.active ? "is-active" : ""}`}
                            onClick={() =>
                              setExpanded((current) => {
                                const active =
                                  current ??
                                  (initiallyExpanded
                                    ? [initiallyExpanded]
                                    : []);
                                return active.includes(contract.id)
                                  ? active.filter((id) => id !== contract.id)
                                  : [...active, contract.id];
                              })
                            }
                            aria-expanded={isExpanded}
                            title={design === "new" ? contract.statusTitle : undefined}
                          >
                            {design === "new" ? (contract.active ? "Активный" : "Неактивный") : contract.statusTitle}
                            <span aria-hidden="true"> {isExpanded ? "⌄" : "›"}</span>
                          </button>
                        </td>
                        <td>{contract.number}</td>
                        <td>
                          <span className="portal-package-badge">
                            {contract.package}
                          </span>
                        </td>
                        <td>{date(contract.startsAt)}</td>
                        <td>{date(contract.endsAt)}</td>
                      </tr>
                      {isExpanded && (
                        <tr className="portal-contract-expanded">
                          <td colSpan={5}>
                            {months.length ? (
                              <table>
                                <tbody>
                                  <tr className="portal-contract-total">
                                    <th>Всего</th>
                                    {limits.map((limit) => (
                                      <td key={limit.title}>
                                        {limit.title}:{" "}
                                        <strong>
                                          {limit.used} / {limit.total}
                                        </strong>
                                      </td>
                                    ))}
                                  </tr>
                                  {months.map((month) => (
                                    <tr key={month.month}>
                                      <th>
                                        {formatContractMonth(month.month)}
                                      </th>
                                      {limits.map((limit) => {
                                        const value = month.limits.find(
                                          (item) => item.title === limit.title,
                                        );
                                        return (
                                          <td key={limit.title}>
                                            {limit.title}:{" "}
                                            <strong>
                                              {value
                                                ? `${value.used} / ${value.total}`
                                                : "0 / 0"}
                                            </strong>
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            ) : (
                              <p>Нет данных</p>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            {!shown.length && (
              <p className="portal-empty">Договоры не найдены.</p>
            )}
          </div>
        </section>
        <aside className="portal-colleagues">
          <h2>Мои коллеги</h2>
          {profile.colleagues.length === 0 && (
            <p className="portal-empty">Коллеги не найдены.</p>
          )}
          {profile.colleagues.map((person) => (
            <div key={person.id} className="portal-colleague">
              <span className="portal-avatar">
                <img
                  src="/design/client/abd88.svg"
                  width={36}
                  height={46}
                  alt=""
                />
              </span>
              <span className="portal-colleague-info">
                <span>{person.name}</span>
                <small>
                  {person.lastSeenAt
                    ? `Был в сети ${dateTime(person.lastSeenAt)}`
                    : "Время посещения неизвестно"}
                </small>
              </span>
            </div>
          ))}
        </aside>
      </div>
      {renewal && (
        <PortalDialog
          open={dismissedRenewal !== renewal.id}
          title="ВНИМАНИЕ!"
          className="portal-inactive-dialog portal-renewal-warning"
          headerIcon="/design/client/65c47.svg"
          closeIcon="/design/client/91e78.svg"
          onClose={() => setDismissedRenewal(renewal.id)}
        >
          <div className="portal-inactive-body">
            <p>
              Доступ в Личный Кабинет будет ограничен{" "}
              <span className="portal-renewal-countdown">
                {renewal.days === 0 ? "сегодня" : `через ${renewal.days} ${dayForm === "one" ? "день" : dayForm === "few" ? "дня" : "дней"}`}
              </span>
              <br />в связи с истечением срока действия договора
            </p>
            <p>Мы будем очень рады, если Вы вернетесь!</p>
            <PortalLink className="primary-button" href={`/client/renewal?id=${encodeURIComponent(renewal.id)}`}>
              Отправить заявку на продление договора
            </PortalLink>
          </div>
        </PortalDialog>
      )}
      <PortalDialog
        open={editing}
        title="Личные данные"
        onClose={() => setEditing(false)}
      >
        <form
          className="portal-dialog-body portal-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save(e.currentTarget);
          }}
        >
          <label>
            Фамилия
            <input name="lastName" defaultValue={profile.lastName} />
          </label>
          <label>
            Имя
            <input name="firstName" defaultValue={profile.firstName} />
          </label>
          <label>
            Отчество
            <input name="middleName" defaultValue={profile.middleName} />
          </label>
          <label>
            Должность
            <input name="position" defaultValue={profile.position} required />
          </label>
          <label>
            Телефон
            <input
              name="phone"
              type="tel"
              defaultValue={profile.phone}
              required
            />
          </label>
          <label>
            e-mail
            <input
              name="email"
              type="email"
              defaultValue={profile.email}
              required
            />
          </label>
          <label>
            Дата рождения
            <input
              name="birthDate"
              type="date"
              defaultValue={profile.birthDate}
              required
            />
          </label>
          {error && (
            <p className="portal-error" role="alert">
              {error}
            </p>
          )}
          <div className="portal-buttons">
            <button className="primary-button" disabled={busy}>
              {busy ? "Сохранение…" : "Сохранить"}
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setEditing(false)}
            >
              Отмена
            </button>
          </div>
        </form>
      </PortalDialog>
    </>
  );
}

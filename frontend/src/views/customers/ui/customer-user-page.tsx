"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  nestBackend,
  nestBackendForm,
  useApi,
} from "@/views/backend/ui/live-staff";
import { PageHeading } from "@/shared/ui/page-heading/page-heading";
import { NewDesignIcon } from "@/shared/ui/design-icon/new-design-icon";
import { ticketStatusIconFile } from "@/widgets/tickets-list/model/query";
import { LiveUserPermissions } from "@/views/backend/ui/live-user-permissions";
import { generateCustomerPassword } from "@/views/customers/model/customer-password";
import { customerUserCreatePayload } from "@/views/customers/model/customer-user-create";
import { splitLegacyCustomerName } from "@/views/customers/model/customer-user-form";
import { buildCustomerUserTicketQuery, customerUserTicketPageButtons } from "@/views/customers/model/customer-user-ticket-query";
import { formatTicketNumber } from "@/shared/lib/format-ticket-number";
import { customerUserServicePackages } from "@/views/customers/model/customer-user-service-packages";
import "./customer-users.css";
import { CustomerUserStatus } from "./customer-user-status";
import "./customer-user-create-layout.css";

type Row = Record<string, unknown>;
type TicketRow = {
  Id: string;
  Code: string;
  Subject: string;
  TicketStatusDisplayName?: string | null;
  StatusDisplayName?: string | null;
  TicketStatusName?: string | null;
  LastTagName?: string | null;
  CreationTime: string;
  ClosedAt?: string | null;
};
type TicketPage = { items: TicketRow[]; totalCount: number };
type UserProfile = {
  id: string;
  identityUserId: string;
  userName: string;
  firstName: string | null;
  lastName: string | null;
  middleName: string | null;
  email: string | null;
  phoneNumber: string | null;
  phoneNumbers?: string[];
  jobPost: string | null;
  dateOfBirthDay: string | null;
  userAvatarFileId: string | null;
  tenantId?: string | null;
  country: string | null;
  city: string | null;
  street: string | null;
  note: string | null;
  isActive: boolean;
  isOnline: boolean;
  lastSeenAt: string | null;
  creationTime: string;
  lastModificationTime: string | null;
};
type IdentityUser = { id: string; userName: string; email: string; isActive: boolean };
type UserRole = { id: string; name: string };
type CustomerUserRatings = {
  average: number | null;
  count: number;
  myRating: { rating: number; comment: string } | null;
  items: { id: string; rating: number; comment: string; creationTime: string; raterName: string }[];
};
type CustomerProfileEditor = {
  meta: { networkEdition: string; subordinateIds: string[] };
};
type CustomerDirectoryPage = {
  items: { id: string; shortName: string }[];
};

const text = (value: unknown) => String(value ?? "");
const safeHttpUrl = (value: unknown) => {
  try {
    const url = new URL(text(value));
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
};
const dateInput = (value: unknown) =>
  value ? new Date(text(value)).toISOString().slice(0, 10) : "";
const localToday = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const displayDate = (value: unknown, withTime = false) => {
  if (!value) return "—";
  const date = new Date(text(value));
  if (!Number.isFinite(date.getTime())) return "—";
  return date.toLocaleString("ru-RU", withTime
    ? { dateStyle: "short", timeStyle: "short" }
    : { dateStyle: "short" });
};
export function CustomerUserPage({
  customerId,
  userId,
}: {
  customerId: string;
  userId?: string;
}) {
  const router = useRouter();
  const customer = useApi<Row>(`customers/${customerId}`, "nest");
  const customerEditor = useApi<CustomerProfileEditor>(
    userId ? `customers/${customerId}/edit-form` : "",
    "nest",
    Boolean(userId),
  );
  const activeContract = useApi<Row | null>(
    userId ? `contracts/active/first?tenantId=${encodeURIComponent(customerId)}` : "",
    "nest",
    Boolean(userId),
  );
  const profile = useApi<UserProfile>(
    userId ? `customers/${customerId}/users/${userId}` : "",
    "nest",
    Boolean(userId),
  );
  const identity = useApi<IdentityUser>(
    userId ? `users/customer-profiles/${userId}/identity` : "",
    "nest",
    Boolean(userId),
  );
  const roles = useApi<UserRole[]>(
    userId ? `users/customer-profiles/${userId}/roles` : "",
    "nest",
    Boolean(userId),
  );
  const auth = useApi<{ permissions: string[] }>("auth/me", "nest");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [avatarRevision, setAvatarRevision] = useState(0);
  const [createPasswordVisible, setCreatePasswordVisible] = useState(!userId);
  const [passwordValue, setPasswordValue] = useState("");
  const [phoneNumberFields, setPhoneNumberFields] = useState<string[]>([""]);
  const canCreate =
    auth.data?.permissions.includes("EmployeeManagement.Create") ?? false;
  const canDelete =
    auth.data?.permissions.includes("EmployeeManagement.Delete") ?? false;
  const canViewCustomerUsers =
    auth.data?.permissions.includes("EmployeeManagement.Get") ?? false;
  const canEdit =
    auth.data?.permissions.includes("EmployeeManagement.Edit") ?? false;
  const canCreateTicket =
    auth.data?.permissions.includes("Ticket.Create") ?? false;
  const canRevealPassword =
    auth.data?.permissions.includes("EmployeeProfileManagement.Create") ?? false;
  const canRateUser = canEdit;
  const canSetActive = auth.data?.permissions.includes("UserManagement.Delete") ?? false;
  const canViewTickets = auth.data?.permissions.includes("Ticket.Get") ?? false;
  const ratings = useApi<CustomerUserRatings>(
    userId ? `customers/${customerId}/users/${userId}/ratings` : "",
    "nest",
    Boolean(userId && canViewCustomerUsers),
  );
  const subordinateIds = customerEditor.data?.meta.subordinateIds ?? [];
  const subordinateCustomers = useApi<CustomerDirectoryPage>(
    userId && subordinateIds.length ? "customers?maxResultCount=200" : "",
    "nest",
    Boolean(userId && subordinateIds.length),
  );
  const [revealedPassword, setRevealedPassword] = useState<string | null>(null);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [eventOpen, setEventOpen] = useState(false);
  const [eventBusy, setEventBusy] = useState(false);
  const [eventTitle, setEventTitle] = useState("");
  const [eventDescription, setEventDescription] = useState("");
  const [eventDate, setEventDate] = useState(localToday);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [ratingValue, setRatingValue] = useState(0);
  const [ratingComment, setRatingComment] = useState("");
  const [ratingBusy, setRatingBusy] = useState(false);
  const [ratingError, setRatingError] = useState("");
  const [editMode, setEditMode] = useState(!userId);
  const [ticketPage, setTicketPage] = useState(0);
  const [ticketPageSize, setTicketPageSize] = useState(10);
  const [ticketSearchDraft, setTicketSearchDraft] = useState("");
  const [ticketSearch, setTicketSearch] = useState("");

  const ticketQuery = buildCustomerUserTicketQuery({
    identityUserId: profile.data?.identityUserId ?? "",
    tenantId: customerId,
    page: ticketPage,
    pageSize: ticketPageSize,
    search: ticketSearch,
  });
  const tickets = useApi<TicketPage>(
    profile.data?.identityUserId ? `tickets?${ticketQuery.toString()}` : "",
    "nest",
    Boolean(userId && canViewTickets && profile.data?.identityUserId),
  );
  const ticketPageButtons = customerUserTicketPageButtons(
    ticketPage,
    tickets.data?.totalCount ?? 0,
    ticketPageSize,
  );

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const names = userId
      ? {
          firstName: String(form.get("firstName") ?? ""),
          lastName: String(form.get("lastName") ?? ""),
          middleName: String(form.get("middleName") ?? ""),
        }
      : splitLegacyCustomerName(String(form.get("fio") ?? ""));
    const phoneNumbers = form
      .getAll("phoneNumbers")
      .map((value) => String(value).trim())
      .filter(Boolean);
    const fullName = {
      ...names,
      jobPost: String(form.get("jobPost") ?? ""),
      dateOfBirthDay: String(form.get("dateOfBirthDay") ?? "") || null,
      phoneNumber: phoneNumbers[0] ?? null,
      phoneNumbers,
      email: String(form.get("email") ?? ""),
      country: String(form.get("country") ?? "") || null,
      city: String(form.get("city") ?? "") || null,
      street: String(form.get("street") ?? "") || null,
      note: String(form.get("note") ?? "") || null,
    };
    setBusy(true);
    setError("");
    try {
      let savedId = userId;
      if (userId) {
        await nestBackend(
          `customers/${customerId}/users/${userId}`,
          "PUT",
          fullName,
        );
      } else {
        const created = await nestBackend<{ id: string }>(
          `customers/${customerId}/users`,
          "POST",
          customerUserCreatePayload({
            login: String(form.get("login") ?? ""),
            password: String(form.get("password") ?? ""),
            email: fullName.email,
            firstName: fullName.firstName,
            lastName: fullName.lastName,
            middleName: fullName.middleName,
            phoneNumber: phoneNumbers[0] ?? "",
            phoneNumbers,
            jobPost: fullName.jobPost,
            dateOfBirthDay: String(form.get("dateOfBirthDay") ?? ""),
          }),
        );
        savedId = created.id;
      }
      const avatar = form.get("avatar");
      if (savedId && avatar instanceof File && avatar.size > 0) {
        const upload = new FormData();
        upload.append("file", avatar);
        await nestBackendForm(
          `customers/${customerId}/users/${savedId}/avatar`,
          upload,
        );
        setAvatarRevision((revision) => revision + 1);
      }
      if (userId) {
        profile.reload();
        setEditMode(false);
        setNotice("Данные пользователя сохранены.");
      } else {
        router.push(`/customers/${customerId}`);
        router.refresh();
      }
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Не удалось сохранить пользователя",
      );
    } finally {
      setBusy(false);
    }
  }

  async function createEvent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId || !eventTitle.trim() || !eventDate) return;
    setEventBusy(true);
    setError("");
    try {
      await nestBackend(`customers/${customerId}/users/${userId}/events`, "POST", {
        title: eventTitle.trim(),
        description: eventDescription,
        eventDate: `${eventDate}T00:00:00.000Z`,
        tenantId: customerId,
      });
      setEventOpen(false);
      setEventTitle("");
      setEventDescription("");
      setEventDate(localToday());
      setNotice("Событие добавлено.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось добавить событие.");
    } finally {
      setEventBusy(false);
    }
  }

  function openRating() {
    setRatingValue(ratings.data?.myRating?.rating ?? 0);
    setRatingComment(ratings.data?.myRating?.comment ?? "");
    setRatingError("");
    setRatingOpen(true);
  }

  async function submitRating(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId || !canRateUser || ratingValue < 1) return;
    setRatingBusy(true);
    setRatingError("");
    try {
      await nestBackend(`customers/${customerId}/users/${userId}/ratings`, "POST", {
        rating: ratingValue,
        comment: ratingComment,
      });
      await ratings.reload();
      setRatingOpen(false);
      setNotice("Оценка пользователя сохранена.");
    } catch (reason) {
      setRatingError(reason instanceof Error ? reason.message : "Не удалось сохранить оценку.");
    } finally {
      setRatingBusy(false);
    }
  }

  async function setActive(active: boolean) {
    if (!userId || !canSetActive || !person) return;
    const verb = active ? "разблокировать" : "заблокировать";
    if (!window.confirm(`Вы действительно хотите ${verb} пользователя?`)) return;
    setBusy(true);
    setNotice("");
    try {
      await nestBackend(`users/customer-profiles/${userId}/active`, "PUT", { active });
      profile.reload();
      setNotice(active ? "Пользователь разблокирован." : "Пользователь заблокирован.");
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : `Не удалось ${verb} пользователя.`);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (
      !userId ||
      !canDelete ||
      !window.confirm("Удалить пользователя клиента?")
    )
      return;
    setBusy(true);
    setNotice("");
    try {
      await nestBackend(`customers/${customerId}/users/${userId}`, "DELETE");
      router.push(`/customers/${customerId}`);
      router.refresh();
    } catch (reason) {
      setNotice(
        reason instanceof Error
          ? reason.message
          : "Не удалось удалить пользователя",
      );
    } finally {
      setBusy(false);
    }
  }

  async function togglePassword() {
    if (passwordVisible) {
      setPasswordVisible(false);
      return;
    }
    setPasswordBusy(true);
    setNotice("");
    try {
      const password = await nestBackend<string>(
        `users/customer-profiles/${userId}/password`,
      );
      setRevealedPassword(password);
      setPasswordVisible(true);
    } catch (reason) {
      setNotice(
        reason instanceof Error ? reason.message : "Не удалось получить пароль",
      );
    } finally {
      setPasswordBusy(false);
    }
  }

  async function resetPassword() {
    if (!userId || !canEdit || !newPassword) return;
    setPasswordBusy(true);
    setNotice("");
    try {
      await nestBackend(
        `users/customer-profiles/${userId}/password`,
        "PUT",
        { newPassword },
      );
      setNewPassword("");
      setRevealedPassword(null);
      setPasswordVisible(false);
      setNotice("Пароль изменён. Активные сессии завершены.");
    } catch (reason) {
      setNotice(
        reason instanceof Error ? reason.message : "Не удалось изменить пароль",
      );
    } finally {
      setPasswordBusy(false);
    }
  }

  if (customer.error)
    return (
      <section className="panel" role="alert">
        {customer.error}
      </section>
    );
  if (!userId && auth.data && !canCreate)
    return (
      <section className="panel" role="alert">
        Недостаточно прав для создания пользователя клиента.
      </section>
    );
  if (!customer.data || (userId && !profile.data && !profile.error)) {
    return (
      <section className="panel" role="status">
        Загрузка пользователя…
      </section>
    );
  }
  if (profile.error)
    return (
      <section className="panel" role="alert">
        {profile.error}
      </section>
    );

  const person = profile.data;
  const organization = customer.data;
  const openUserEditor = () => {
    const savedNumbers = person?.phoneNumbers?.length
      ? person.phoneNumbers
      : person?.phoneNumber
        ? [person.phoneNumber]
        : [""];
    setPhoneNumberFields([...savedNumbers]);
    setEditMode(true);
  };
  const packages = customerUserServicePackages(
    organization.servicePackagesData,
    Boolean(activeContract.data),
  );
  const organizationEmail = text(organization.email).trim();
  const organizationSite = text(organization.siteUrl).trim();
  const organizationSiteHref = safeHttpUrl(organizationSite);
  const subordinateRows = subordinateCustomers.data?.items ?? [];
  const profilePhoneNumbers = person?.phoneNumbers?.filter(Boolean).length
    ? person.phoneNumbers.filter(Boolean)
    : person?.phoneNumber
      ? [person.phoneNumber]
      : [];
  const title = userId ? "Профиль пользователя клиента" : "Новый пользователь";
  const field = (
    label: string,
    name: string,
    value = "",
    type = "text",
    options: {
      required?: boolean;
      maxLength?: number;
      minLength?: number;
      placeholder?: string;
    } = {},
  ) => (
    <label key={name}>
      {label}
      <input
        name={name}
        type={type}
        defaultValue={value}
        required={options.required}
        maxLength={options.maxLength}
        minLength={options.minLength}
        placeholder={options.placeholder}
        autoComplete={name === "password" ? "new-password" : "off"}
      />
    </label>
  );

  return (
    <div className="customer-user-page">
      <PageHeading
        title={userId ? "Профиль клиента" : title}
        breadcrumbs={[
          { label: "Клиенты", href: "/customers" },
          {
            label: text(customer.data.shortName),
            href: `/customers/${customerId}`,
          },
          { label: title },
        ]}
      />
      {userId && !editMode ? (
        <main className="customer-user-detail-layout">
          <div className="customer-user-detail-main">
            <section className="panel customer-user-detail-card">
              <header className="customer-user-detail-hero">
                <span className="customer-user-detail-avatar">
                  {person?.userAvatarFileId ? (
                    <Image
                      src={`/api/nest/customers/${customerId}/users/${person.id}/avatar?v=${avatarRevision}`}
                      alt=""
                      width={52}
                      height={52}
                      unoptimized
                    />
                  ) : (
                    <Image src="/design/new/customer-user-avatar.svg" alt="" width={40} height={39} />
                  )}
                </span>
                <div className="customer-user-detail-name">
                  <h2>{[person?.lastName, person?.firstName, person?.middleName].map(text).filter(Boolean).join(" ")}</h2>
                  <span className={`customer-user-presence ${person?.isOnline ? "is-online" : ""}`}>
                    {person?.isOnline ? "онлайн" : person?.lastSeenAt ? `был(а) в сети ${displayDate(person.lastSeenAt, true)}` : "не в сети"}
                  </span>
                </div>
                <button
                  type="button"
                  className="customer-user-rating-summary"
                  onClick={openRating}
                  disabled={!canRateUser}
                  aria-label={ratings.data?.average == null ? "Оценок пока нет" : `Средняя оценка: ${ratings.data.average.toFixed(1)} из 5`}
                  title={ratings.data?.average == null ? "Оценок пока нет" : `${ratings.data.average.toFixed(1)} из 5`}
                >
                  {[1, 2, 3, 4, 5].map((star) => (
                    <span key={star} aria-hidden="true" className={star <= Math.round(ratings.data?.average ?? 0) ? "is-filled" : ""} />
                  ))}
                </button>
              </header>
              <div className="customer-user-facts">
                <div className="customer-user-fact-column">
                  <Info label="Должность:" value={person?.jobPost} />
                  <div className="customer-user-info-row">
                    <span>Телефон:</span>
                    <strong className="customer-user-info-phones">
                      {profilePhoneNumbers.length
                        ? profilePhoneNumbers.map((phone) => <span key={phone}>{phone}</span>)
                        : <span>Не указан</span>}
                    </strong>
                  </div>
                  <Info label="E-mail:" value={person?.email} />
                  <Info label="Дата рождения:" value={person?.dateOfBirthDay ? displayDate(person.dateOfBirthDay) : "Не указано"} />
                </div>
                <div className="customer-user-fact-column">
                  {person && <div className="customer-user-info-row">
                    <span>Статус:</span>
                    <CustomerUserStatus active={person.isActive} userName={person.userName} />
                  </div>}
                  <Info label="Дата создания:" value={displayDate(person?.creationTime, true)} />
                  <Info label="Дата актуализации:" value={displayDate(person?.lastModificationTime ?? person?.creationTime, true)} />
                  <Info label="Дата настройки ЛК:" value="не указана" />
                </div>
              </div>
              <nav className="customer-user-detail-actions" aria-label="Действия с пользователем">
                {canCreateTicket && <Link className="customer-user-action customer-user-action--create" href={`/customers/${customerId}/users/${userId}/tickets/new`}><span className="customer-user-action-icon"><NewDesignIcon file="customer-user-create-ticket.svg" /></span><span className="customer-user-action-label">+ Заявку</span></Link>}
                <button type="button" className="customer-user-action customer-user-action--event" onClick={() => setEventOpen(true)}><span className="customer-user-action-icon"><NewDesignIcon file="customer-user-add-event.svg" /></span><span className="customer-user-action-label">+ Событие</span></button>
                {canSetActive && <button type="button" className="customer-user-action customer-user-action--block" disabled={busy} onClick={() => void setActive(!person?.isActive)}><span className="customer-user-action-icon"><NewDesignIcon file="customer-user-block.svg" /></span><span className="customer-user-action-label">{person?.isActive ? "Заблокировать" : "Разблокировать"}</span></button>}
                {canEdit && <button type="button" className="customer-user-action customer-user-action--edit" disabled={busy} onClick={openUserEditor}><span className="customer-user-action-label">Редактировать</span></button>}
                {canDelete && <button type="button" className="customer-user-action customer-user-action--delete" disabled={busy} onClick={() => void remove()}><span className="customer-user-action-label">Удалить</span></button>}
                {canRateUser && <button type="button" className="customer-user-action customer-user-action--rate" onClick={openRating}><span className="customer-user-action-icon"><NewDesignIcon file="customer-user-rate.svg" /></span><span className="customer-user-action-label">Оценить пользователя</span></button>}
              </nav>
              {notice && <p className="customer-user-notice" role="status">{notice}</p>}
              {eventOpen && (
                <div className="customer-user-event-backdrop" onClick={() => !eventBusy && setEventOpen(false)}>
                  <section className="panel customer-user-event-dialog" role="dialog" aria-modal="true" aria-labelledby="customer-user-event-title" onClick={(event) => event.stopPropagation()}>
                    <h2 id="customer-user-event-title">Добавить событие</h2>
                    <form onSubmit={(event) => void createEvent(event)}>
                      <label>Заголовок<input required maxLength={500} value={eventTitle} onChange={(event) => setEventTitle(event.target.value)} /></label>
                      <label>Описание<textarea maxLength={10000} value={eventDescription} onChange={(event) => setEventDescription(event.target.value)} /></label>
                      <label>Дата события<input required type="date" value={eventDate} onChange={(event) => setEventDate(event.target.value)} /></label>
                      {error && <p role="alert">{error}</p>}
                      <footer><button type="button" className="secondary-button" disabled={eventBusy} onClick={() => setEventOpen(false)}>Отмена</button><button className="primary-button" disabled={eventBusy}>{eventBusy ? "Сохранение…" : "Сохранить"}</button></footer>
                    </form>
                  </section>
                </div>
              )}
              {ratingOpen && (
                <div className="customer-user-event-backdrop" onClick={() => !ratingBusy && setRatingOpen(false)}>
                  <section className={`panel customer-user-rating-dialog${ratingError ? " has-error" : ""}`} role="dialog" aria-modal="true" aria-labelledby="customer-user-rating-title" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
                    if (event.key === "Escape" && !ratingBusy) {
                      event.stopPropagation();
                      setRatingOpen(false);
                    }
                  }}>
                    <button type="button" className="customer-user-rating-close" aria-label="Закрыть" disabled={ratingBusy} onClick={() => setRatingOpen(false)}><img src="/design/new/customer-user-rating-close.svg" alt="" /></button>
                    <h2 id="customer-user-rating-title" className="sr-only">Оценить пользователя</h2>
                    <div className="customer-user-rating-input" role="radiogroup" aria-label="Оценка пользователя">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button key={star} type="button" role="radio" data-star-index={star - 1} tabIndex={ratingValue === star || (!ratingValue && star === 1) ? 0 : -1} aria-checked={ratingValue === star} aria-label={`${star} из 5`} disabled={ratingBusy} onClick={() => setRatingValue(star)} onKeyDown={(event) => {
                          const destinations: Record<string, number | undefined> = {
                            ArrowRight: Math.min(5, star + 1),
                            ArrowDown: Math.min(5, star + 1),
                            ArrowLeft: Math.max(1, star - 1),
                            ArrowUp: Math.max(1, star - 1),
                            Home: 1,
                            End: 5,
                          };
                          const next = destinations[event.key];
                          if (typeof next !== "number") return;
                          event.preventDefault();
                          setRatingValue(next);
                          event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-star-index="${next - 1}"]`)?.focus();
                        }}>
                          <span className={star <= ratingValue ? "is-filled" : ""} />
                        </button>
                      ))}
                    </div>
                    <form onSubmit={(event) => void submitRating(event)}>
                      <label className="sr-only" htmlFor="customer-user-rating-comment">Комментарий</label>
                      <textarea id="customer-user-rating-comment" maxLength={2000} placeholder="Оставьте комментарий" value={ratingComment} onChange={(event) => setRatingComment(event.target.value)} />
                      {ratingError && <p className="customer-user-rating-error" role="alert">{ratingError}</p>}
                      <button type="submit" className="primary-button" disabled={ratingBusy || ratingValue < 1}>{ratingBusy ? "Отправка…" : "Отправить"}</button>
                    </form>
                    <img className="customer-user-rating-resize" src="/design/new/customer-user-rating-resize.svg" alt="" />
                  </section>
                </div>
              )}
            </section>
            {canViewTickets && (
              <section className="panel customer-user-ticket-panel">
                <header className="customer-user-ticket-heading">
                  <h2>Все заявки <span>({tickets.data?.totalCount ?? 0})</span></h2>
                  <form onSubmit={(event) => { event.preventDefault(); setTicketSearch(ticketSearchDraft.trim()); setTicketPage(0); }}>
                    <input aria-label="Поиск по заявкам" placeholder="Поиск" value={ticketSearchDraft} onChange={(event) => setTicketSearchDraft(event.target.value)} />
                    <button className="secondary-button">Найти</button>
                  </form>
                </header>
                {tickets.error ? <p role="alert">{tickets.error}</p> : !tickets.data ? <p role="status">Загрузка заявок…</p> : (
                  <>
                    <div className="table-scroll">
                      <table className="data-table customer-user-ticket-table">
                        <thead><tr><th>Статус</th><th>Номер заявки</th><th>Тема</th><th>Метка</th><th>Дата создания</th><th>Дата закрытия</th></tr></thead>
                        <tbody>{tickets.data.items.map((ticket) => {
                          const statusName = text(ticket.TicketStatusName);
                          const status = text(ticket.TicketStatusDisplayName ?? ticket.StatusDisplayName ?? statusName);
                          const ticketId = text(ticket.Id);
                          const ticketNumber = /^\d+$/.test(ticketId) ? formatTicketNumber(ticketId) : text(ticket.Code) || `KB-${ticketId}`;
                          return <tr key={ticketId}>
                            <td>{status ? <span className="ticket-list-status" title={status}><NewDesignIcon file={ticketStatusIconFile(statusName)} /><span className="sr-only">{status}</span></span> : "—"}</td>
                            <td><Link href={`/tickets/${encodeURIComponent(ticketId)}`}>{ticketNumber}</Link></td>
                            <td>{text(ticket.Subject)}</td><td>{text(ticket.LastTagName) || "—"}</td>
                            <td>{displayDate(ticket.CreationTime)}</td><td>{displayDate(ticket.ClosedAt)}</td>
                          </tr>;
                        })}</tbody>
                      </table>
                      {!tickets.data.items.length && <p className="customer-user-ticket-empty">Заявки не найдены.</p>}
                    </div>
                    <footer className="customer-user-ticket-pagination">
                      <label>Показать <select value={ticketPageSize} onChange={(event) => { setTicketPageSize(Number(event.target.value)); setTicketPage(0); }} aria-label="Количество заявок на странице">{[10, 25, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}</select> записей</label>
                      {ticketPageButtons.length > 0 && (
                        <nav className="customer-user-ticket-page-nav" aria-label="Страницы заявок пользователя">
                          <button type="button" className="secondary-button" aria-label="Первая страница" disabled={ticketPage === 0} onClick={() => setTicketPage(0)}>«</button>
                          <button type="button" className="secondary-button" aria-label="Предыдущая страница" disabled={ticketPage === 0} onClick={() => setTicketPage((page) => Math.max(0, page - 1))}>‹</button>
                          {ticketPageButtons.map((page, index) => page === "ellipsis" ? (
                            <span key={`ellipsis-${index}`} aria-hidden="true">…</span>
                          ) : (
                            <button
                              key={page}
                              type="button"
                              className={page === ticketPage ? "is-current" : "secondary-button"}
                              aria-label={`Страница ${page + 1}`}
                              aria-current={page === ticketPage ? "page" : undefined}
                              onClick={() => setTicketPage(page)}
                            >{page + 1}</button>
                          ))}
                          <button type="button" className="secondary-button" aria-label="Следующая страница" disabled={(ticketPage + 1) * ticketPageSize >= tickets.data.totalCount} onClick={() => setTicketPage((page) => page + 1)}>›</button>
                          <button type="button" className="secondary-button" aria-label="Последняя страница" disabled={(ticketPage + 1) * ticketPageSize >= tickets.data.totalCount} onClick={() => setTicketPage(ticketPageButtons.filter((page): page is number => page !== "ellipsis").at(-1) ?? 0)}>»</button>
                        </nav>
                      )}
                    </footer>
                  </>
                )}
              </section>
            )}
          </div>
          <aside className="customer-user-organization">
            <Info label="ИНН / КПП:" value={`${text(organization.innNumber)} / ${text(organization.kppNumber)}`} />
            <Info label="Адрес:" value={organization.address} />
            <Info label="Телефон:" value={organization.phoneNumber} />
            <div className="customer-user-organization-link">
              <span>Email:</span>
              {organizationEmail ? <a href={`mailto:${organizationEmail}`}>{organizationEmail}</a> : <strong>Не указан</strong>}
            </div>
            <div className="customer-user-organization-link">
              <span>Сайт:</span>
              {organizationSiteHref ? <a href={organizationSiteHref} target="_blank" rel="noreferrer">{organizationSite}</a> : <strong>{organizationSite || "Не указан"}</strong>}
            </div>
            <Info label="СИ:" value={customerEditor.error ? "Не удалось загрузить" : customerEditor.data?.meta.networkEdition || "Не указано"} />
            <Info label="Примечание:" value={organization.commentNotes || "Не указано"} />
            <div className="customer-user-organization-packages"><strong>Пакеты услуг:</strong><div>{activeContract.error ? <p role="alert">Не удалось загрузить</p> : activeContract.data === undefined ? <p role="status">Загрузка…</p> : packages.length ? packages.map((servicePackage) => <span key={servicePackage.name} style={servicePackage.style.match(/#[\da-f]{3,8}\b/i) ? { backgroundColor: servicePackage.style.match(/#[\da-f]{3,8}\b/i)?.[0] } : undefined}>{servicePackage.name}</span>) : <p>Отсутствует</p>}</div></div>
            <div className="customer-user-subordinates">
              <strong>Подведы:</strong>
              {subordinateIds.length ? (
                subordinateCustomers.error ? <small role="status">Не удалось загрузить список.</small> : !subordinateCustomers.data ? <small role="status">Загрузка…</small> : (
                  <ul>
                    {subordinateIds.map((id) => {
                      const subordinate = subordinateRows.find((item) => item.id === id);
                      return <li key={id}><Link href={`/customers/${id}`}>{subordinate?.shortName || "Открыть организацию"}</Link></li>;
                    })}
                  </ul>
                )
              ) : <span>Не указаны</span>}
            </div>
          </aside>
        </main>
      ) : (
      <main className={!userId ? "customer-user-create-layout" : undefined}>
      <section className="panel customer-user-panel">
        <div className="customer-user-heading">
          <div>
            <h2>{title}</h2>
            {userId && <p>{text(customer.data.shortName)}</p>}
          </div>
          {person && (
            <span
              className={
                person.isActive
                  ? "customer-state customer-state--active"
                  : "customer-state"
              }
            >
              {person.isActive ? "Активен" : "Неактивен"}
            </span>
          )}
          {person && userId && !editMode && <button type="button" className="secondary-button" onClick={openUserEditor}>Редактировать</button>}
          {person && userId && editMode && <button type="button" className="secondary-button" onClick={() => setEditMode(false)}>Отмена</button>}
        </div>
        <form onSubmit={save}>
          <fieldset disabled={busy}>
            {person && (
              <div className="customer-user-avatar">
                {person.userAvatarFileId && (
                  <Image
                    src={`/api/nest/customers/${customerId}/users/${person.id}/avatar?v=${avatarRevision}`}
                    alt="Аватар пользователя"
                    width={72}
                    height={72}
                    unoptimized
                  />
                )}
                {canViewCustomerUsers && (
                  <label>
                    Фотография
                    <input
                      name="avatar"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                    />
                  </label>
                )}
              </div>
            )}
            {person && (
              <section className="customer-user-account">
                <h3>Учётная запись</h3>
                <dl>
                  <div>
                    <dt>Логин</dt>
                    <dd>{identity.data?.userName ?? person.userName}</dd>
                  </div>
                  <div>
                    <dt>Роли</dt>
                    <dd>
                      {roles.data?.length
                        ? roles.data.map((role) => role.name).join(", ")
                        : roles.error || (roles.data ? "Не назначены" : "Загрузка…")}
                    </dd>
                  </div>
                  {canRevealPassword && (
                    <div>
                      <dt>Пароль</dt>
                      <dd className="customer-user-password">
                        <span>
                          {passwordVisible
                            ? revealedPassword
                            : "••••••••"}
                        </span>
                        <button
                          type="button"
                          className="secondary-button"
                          disabled={passwordBusy}
                          aria-expanded={passwordVisible}
                          onClick={() => void togglePassword()}
                        >
                          {passwordBusy
                            ? "Загрузка…"
                            : passwordVisible
                              ? "Скрыть"
                              : "Показать"}
                        </button>
                      </dd>
                    </div>
                  )}
                  {canEdit && (
                    <div>
                      <dt>Новый пароль</dt>
                      <dd className="customer-user-password-reset">
                        <input
                          type="password"
                          autoComplete="new-password"
                          minLength={8}
                          maxLength={1024}
                          value={newPassword}
                          onChange={(event) => setNewPassword(event.target.value)}
                          aria-label="Новый пароль"
                        />
                        <button
                          type="button"
                          className="secondary-button"
                          disabled={passwordBusy || !newPassword}
                          onClick={() => void resetPassword()}
                        >
                          Изменить пароль
                        </button>
                      </dd>
                    </div>
                  )}
                </dl>
              </section>
            )}
            {!userId && (
              <label className="customer-user-readonly-field">
                Клиент
                <input value={text(organization.shortName || organization.longName)} readOnly />
              </label>
            )}
            {userId ? (
              <>
                {field("Имя", "firstName", person?.firstName ?? "", "text", {
                  required: true,
                  maxLength: 64,
                })}
                {field("Фамилия", "lastName", person?.lastName ?? "", "text", {
                  required: true,
                  maxLength: 64,
                })}
                {field(
                  "Отчество",
                  "middleName",
                  person?.middleName ?? "",
                  "text",
                  { maxLength: 256 },
                )}
              </>
            ) : (
              <>
                {field("ФИО", "fio", "", "text", {
                  required: true,
                  maxLength: 768,
                  placeholder: "Введите ФИО пользователя",
                })}
              </>
            )}
            {field("Должность", "jobPost", person?.jobPost ?? "", "text", {
              required: true,
              maxLength: 1000,
              placeholder: "Введите должность пользователя",
            })}
            <label className="customer-user-phones-field">
              Телефон
              <span className="customer-user-phone-list">
                {phoneNumberFields.map((phoneNumber, index) => (
                  <span className="customer-user-phone-row" key={index}>
                    <input
                      name="phoneNumbers"
                      type="tel"
                      value={phoneNumber}
                      maxLength={16}
                      placeholder="+7 "
                      aria-label={`Телефон ${index + 1}`}
                      onChange={(event) =>
                        setPhoneNumberFields((numbers) =>
                          numbers.map((number, fieldIndex) =>
                            fieldIndex === index ? event.target.value : number,
                          ),
                        )
                      }
                    />
                    {index === phoneNumberFields.length - 1 && (
                      <button
                        type="button"
                        className="customer-user-phone-add"
                        aria-label="Добавить телефон"
                        disabled={busy}
                        onClick={() => setPhoneNumberFields((numbers) => [...numbers, ""])}
                      >
                        <Image
                          src="/design/new/customer-user-phone-add.svg"
                          alt=""
                          width={20}
                          height={20}
                          unoptimized
                        />
                      </button>
                    )}
                    {index > 0 && (
                      <button
                        type="button"
                        className="customer-user-phone-remove"
                        aria-label={`Удалить телефон ${index + 1}`}
                        disabled={busy}
                        onClick={() =>
                          setPhoneNumberFields((numbers) =>
                            numbers.filter((_, fieldIndex) => fieldIndex !== index),
                          )
                        }
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
              </span>
            </label>
            {field("E-mail", "email", person?.email ?? "", "email", {
              required: !userId,
              maxLength: 256,
              placeholder: "Введите e-mail пользователя",
            })}
            {field(
              "Дата рождения",
              "dateOfBirthDay",
              dateInput(person?.dateOfBirthDay),
              "date",
              { placeholder: "Введите дату рождения пользователя" },
            )}
            {!userId && (
              <>
                {field("Логин", "login", "", "text", {
                  required: true,
                  maxLength: 256,
                  placeholder: "Введите логин",
                })}
              </>
            )}
            {!userId && (
              <label className="customer-user-create-password">
                Временный пароль
                <span>
                  <input
                    name="password"
                    type={createPasswordVisible ? "text" : "password"}
                    value={passwordValue}
                    required
                    minLength={10}
                    autoComplete="new-password"
                    placeholder="Введите временный пароль"
                    onChange={(event) => setPasswordValue(event.target.value)}
                  />
                  <button
                    type="button"
                    className="secondary-button"
                    aria-label={createPasswordVisible ? "Скрыть пароль" : "Показать пароль"}
                    aria-pressed={createPasswordVisible}
                    onClick={() => setCreatePasswordVisible((visible) => !visible)}
                  >
                    {createPasswordVisible ? "Скрыть" : "Показать"}
                  </button>
                </span>
                <button
                  type="button"
                  className="customer-user-generate-password"
                  onClick={() => {
                    const generated = generateCustomerPassword();
                    setPasswordValue(generated);
                    setCreatePasswordVisible(true);
                  }}
                >
                  Сгенерировать пароль
                </button>
              </label>
            )}
            {userId && (
              <>
                {field("Страна", "country", person?.country ?? "", "text", {
                  maxLength: 256,
                })}
                {field("Город", "city", person?.city ?? "", "text", {
                  maxLength: 256,
                })}
                {field("Улица и адрес", "street", person?.street ?? "", "text", {
                  maxLength: 512,
                })}
                <label className="customer-user-note">
                  Примечание
                  <textarea
                    name="note"
                    defaultValue={person?.note ?? ""}
                    maxLength={10000}
                    rows={4}
                  />
                </label>
              </>
            )}
          </fieldset>
          {error && (
            <p className="customer-user-error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="customer-user-error" role="status">
              {notice}
            </p>
          )}
          <footer>
            <Link
              href={`/customers/${customerId}`}
              className="secondary-button"
            >
              {userId ? "К профилю клиента" : "Отменить"}
            </Link>
            <div>
              {userId && canDelete && (
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busy}
                  onClick={() => void remove()}
                >
                  Удалить
                </button>
              )}
              {userId && (
                <Link
                  href={`/customers/${customerId}/users/new`}
                  className="secondary-button"
                >
                  Добавить пользователя
                </Link>
              )}
              <button className="primary-button" disabled={busy}>
                {busy ? "Сохранение…" : userId ? "Сохранить" : "Создать"}
              </button>
            </div>
          </footer>
        </form>
      </section>
      {!userId && (
        <aside className="panel customer-user-create-organization" aria-label="Сведения о клиенте">
          <Info label="ИНН / КПП" value={`${text(organization.innNumber)} / ${text(organization.kppNumber)}`} />
          <Info label="Адрес" value={organization.address} />
          <Info label="Телефон" value={organization.phoneNumber} />
          <Info label="Email" value={organization.email} />
          <Info label="Сайт" value={organization.siteUrl} />
          <Info label="Сведения о клиенте" value={organization.description} />
          <div className="customer-user-organization-packages">
            <strong>Пакеты услуг</strong>
            <div>
              {packages.length ? packages.map((servicePackage) => (
                <span key={servicePackage.name} style={servicePackage.style.match(/#[\da-f]{3,8}\b/i) ? { backgroundColor: servicePackage.style.match(/#[\da-f]{3,8}\b/i)?.[0] } : undefined}>
                  {servicePackage.name}
                </span>
              )) : <p>Отсутствует</p>}
            </div>
          </div>
        </aside>
      )}
      </main>
      )}
      {identity.data?.id && userId && <LiveUserPermissions userId={identity.data.id} tenantId={person?.tenantId ?? customerId} />}
    </div>
  );
}

function Info({
  label,
  value,
}: {
  label: string;
  value?: unknown;
}) {
  const content = text(value).trim();
  if (!content) return null;
  return (
    <div className="customer-user-info-row">
      <span>{label}</span>
      <strong>{content}</strong>
    </div>
  );
}

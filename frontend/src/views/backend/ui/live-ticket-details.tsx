"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef, type FormEvent } from "react";
import { nestBackend, nestBackendForm, useApi } from "./live-staff";
import { backend } from "@/entities/client-portal/api/http-repository";
import { PageHeading } from "@/shared/ui/page-heading/page-heading";
import { NewDesignIcon } from "@/shared/ui/design-icon/new-design-icon";
import { TicketConversation } from "@/widgets/ticket-details/ui/ticket-conversation";
import { createTicketMenuEvent, saveTicketRightMenu } from "./ticket-right-menu-save";
import { ticketSpecialistOptions } from "../model/ticket-specialists";
import { ticketStatusIconFile } from "@/widgets/tickets-list/model/query";
import {
  LiveMessageComposer,
  type LiveComposeInput,
} from "@/widgets/ticket-details/ui/live-message-composer";
import { EditMessageDialog } from "@/widgets/ticket-details/ui/edit-message-dialog";
import type { TicketMessage, Attachment } from "@/entities/ticket/model/detail";
import { ticketAccess, type TicketSession } from "@/shared/lib/access/ticket-access";
import "@/widgets/ticket-details/ui/ticket-details.css";
import "./live-ticket-details.css";
type Row = Record<string, unknown>;
type Page = { items: Row[]; totalCount: number };
type Me = {
  userId: string;
  specialistId?: string;
  userName: string;
  tenantId: string | null;
  roles: string[];
  permissions: string[];
};
type Details = Row & {
  history: Row[];
  attachments: Row[];
  historyAttachments: Row[];
  creator: Row;
  customer: Row;
  specialist: Row;
  status: Row;
  type: Row;
  section: Row;
  limits: Row[];
  packages: Row[];
  tags: Row[];
  favorite: boolean;
};
const text = (value: unknown) => String(value ?? "");
const emptyGuid = "00000000-0000-0000-0000-000000000000";
const localDateTime = (value: Date) =>
  new Date(value.getTime() - value.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
const date = (value: unknown) =>
  value
    ? new Date(text(value)).toLocaleString("ru-RU", {
        timeZone: "Europe/Moscow",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
const name = (row: Row | undefined) =>
  row
    ? [
        row.LastName ?? row.lastName ?? row.Surname,
        row.FirstName ?? row.firstName ?? row.Name,
        row.MiddleName ?? row.middleName,
      ]
        .filter(Boolean)
        .join(" ")
    : "—";
const adminPolicies = [
  "Ticket",
  "Ticket.Get",
  "Ticket.Edit",
  "Ticket.Delete",
  "Ticket.Create",
  "TicketHistory.Get",
  "TicketHistory.Create",
  "TicketHistory.Edit",
  "TicketHistory.Delete",
  "SpecialistManagement.Create",
  "Calendar.Create",
];
export function LiveTicketDetails({ id }: { id: string }) {
  const employeeView = usePathname().startsWith("/employee/");
  const router = useRouter(),
    { data: t, error, reload } = useApi<Details>("tickets/" + id, "nest"),
    me = useApi<Me>("me"),
    spentRanges = useApi<Row[]>(
      `ticket-hours-spent-history/to-list-ticket-range-by-ticket-id/${id}`,
      "nest",
    );
  const statuses = useApi<Page>("catalogs/ticket-statuses", "nest"),
    types = useApi<Page>("catalogs/ticket-types", "nest"),
    sections = useApi<Row[]>("ticket-sections", "nest"),
    constraintTypes = useApi<Row[]>(
      "ticket-hours-spent-history/to-list-constraint-types",
      "nest",
    ),
    specialists = useApi<Row[]>("ticket-specialists", "nest"),
    templates = useApi<Row[]>("answer-templates/to-list", "nest");
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [editingSubject, setEditingSubject] = useState(false),
    [subjectDraft, setSubjectDraft] = useState(""),
    [messagePage, setMessagePage] = useState(0),
    [ticketMessageDraft, setTicketMessageDraft] = useState(""),
    [editing, setEditing] = useState<TicketMessage | null>(null),
    [tag, setTag] = useState(""),
    [eventTitle, setEventTitle] = useState(""),
    [eventDate, setEventDate] = useState(() => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return localDateTime(today);
    }),
    [statusId, setStatusId] = useState<string | null>(null),
    [typeId, setTypeId] = useState<string | null>(null),
    [sectionId, setSectionId] = useState<string | null>(null),
    [specialistId, setSpecialistId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const markedHistoryRead = useRef(new Set<string>());
  const [constraintTypeId, setConstraintTypeId] = useState("");
  const [constraintValue, setConstraintValue] = useState("0");
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const loadedTicketId = t ? text(t.Id) : "";
  useEffect(() => {
    if (
      loadedTicketId &&
      me.data &&
      !me.data.tenantId &&
      me.data.specialistId &&
      text(t?.ResponsibleId) === me.data.specialistId
    )
      void nestBackend(`tickets/${loadedTicketId}/read`, "POST").catch(
        () => {},
      );
  }, [loadedTicketId, me.data, t?.ResponsibleId]);
  useEffect(() => {
    if (
      !loadedTicketId ||
      !me.data ||
      me.data.tenantId ||
      !me.data.specialistId ||
      text(t?.ResponsibleId) !== me.data.specialistId
    )
      return;
    const historyIds = (t?.history ?? [])
      .filter((row) => {
        const historyId = text(row.Id ?? row.id);
        return (
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            historyId,
          ) &&
          !row.ReadBySpecialistDate &&
          !markedHistoryRead.current.has(historyId)
        );
      })
      .map((row) => text(row.Id ?? row.id));
    if (!historyIds.length) return;
    historyIds.forEach((historyId) => markedHistoryRead.current.add(historyId));
    void Promise.allSettled(
      historyIds.map((historyId) =>
        nestBackend(
          `tickets/${loadedTicketId}/history/${historyId}/read`,
          "POST",
        ),
      ),
    ).then((results) => {
      results.forEach((result, index) => {
        if (result.status === "rejected")
          markedHistoryRead.current.delete(historyIds[index]!);
      });
      if (results.some((result) => result.status === "fulfilled")) reload();
    });
  }, [loadedTicketId, me.data, reload, t?.ResponsibleId, t?.history]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden && !busy) reload();
    }, 10000);
    return () => clearInterval(timer);
  }, [busy, reload]);
  const policies =
    me.data?.roles.includes("admin") && !me.data.tenantId
      ? adminPolicies
      : (me.data?.permissions ?? []);
  const can = (permission: string) => policies.includes(permission);
  const ticketEvents = useApi<Row[]>(
    `events?ticketId=${encodeURIComponent(id)}`,
    "nest",
    Boolean(loadedTicketId && me.data?.permissions.includes("Event.Get")),
  );
  const ticketMessagesPage = useApi<Page>(
    `tickets/${id}/messages?skipCount=${messagePage * 10}&maxResultCount=10&sorting=CreationTime%20ASC`,
    "nest",
    Boolean(me.data && can("TicketMessage.Get")),
  );
  const ticketLabel = /^\d+$/.test(id) ? id.replace(/\B(?=(\d{3})+(?!\d))/g, " ") : id;
  const session: TicketSession = {
    userId: me.data?.userId ?? "",
    specialistId: me.data?.specialistId ?? "",
    displayName: me.data?.userName ?? "",
    roles: me.data?.roles ?? [],
    grantedPolicies: policies,
  };
  async function act(path: string, body?: unknown, method = "POST") {
    setBusy(true);
    try {
      await backend(path, method, body);
      setNotice("Изменения сохранены");
      reload();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Не удалось сохранить");
      throw e;
    } finally {
      setBusy(false);
    }
  }
  async function actNest(path: string, body?: unknown, method = "POST") {
    setBusy(true);
    try {
      await nestBackend(path, method, body);
      setNotice("Изменения сохранены");
      reload();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Не удалось сохранить");
      throw e;
    } finally {
      setBusy(false);
    }
  }
  const runNest = (path: string, body?: unknown, method = "POST", onSaved?: () => void) => {
    void actNest(path, body, method).then(onSaved).catch(() => {});
  };
  function onEventCreated() {
    setEventTitle("");
    if (me.data?.permissions.includes("Event.Get")) ticketEvents.reload();
  }
  async function saveEvent() {
    if (!t || !can("Ticket") || !eventTitle.trim() || !eventDate || busy) return;
    setBusy(true);
    setNotice("");
    try {
      await createTicketMenuEvent(id, {
        eventTitle: eventTitle.trim(),
        eventDate: new Date(eventDate).toISOString(),
        tenantId: text(t.TenantId) || null,
      }, nestBackend);
      onEventCreated();
      setNotice("Событие создано");
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "Не удалось создать событие");
    } finally {
      setBusy(false);
    }
  }
  async function saveRightMenu(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!t) return;
    const selectedStatusId = statusId ?? text(t.TicketStatusId);
    const selectedSectionId = sectionId ?? text(t.TicketSectionId);
    const selectedSpecialistId = specialistId ?? text(t.ResponsibleId);
    const selectedTypeId = typeId ?? text(t.TicketTypeId);
    setBusy(true);
    setNotice("");
    try {
      await saveTicketRightMenu(
        id,
        {
          eventTitle,
          eventDate: eventTitle ? new Date(eventDate).toISOString() : "",
          tenantId: text(t.TenantId) || null,
          statusId: selectedStatusId,
          sectionId: selectedSectionId || null,
          specialistId: selectedSpecialistId || null,
          typeId: selectedTypeId,
          constraintTypeId: constraintTypeId || emptyGuid,
          constraintValue: Number(constraintValue),
        },
        nestBackend,
        onEventCreated,
        {
          createEvent: can("Ticket"),
          editTicket: can("Ticket.Edit"),
          assignSpecialist: can("SpecialistManagement.Create"),
        },
      );
      setEventTitle("");
      setConstraintTypeId("");
      setConstraintValue("0");
      setStatusId(null);
      setTypeId(null);
      setSectionId(null);
      setSpecialistId(null);
      setNotice("Изменения сохранены");
    } catch (e) {
      setStatusId(null);
      setTypeId(null);
      setSectionId(null);
      setSpecialistId(null);
      setNotice(e instanceof Error ? e.message : "Не удалось сохранить");
    } finally {
      reload();
      setBusy(false);
    }
  }
  async function send(input: LiveComposeInput, internal: boolean) {
    setBusy(true);
    try {
      const { files, ...body } = input;
      if (files.length) {
        const form = new FormData();
        form.append("data", JSON.stringify({ ...body, internal }));
        for (const file of files) form.append("files", file, file.name);
        await nestBackendForm(`tickets/${id}/reply`, form);
      } else
        await nestBackend(`tickets/${id}/reply`, "POST", { ...body, internal });
      setNotice(
        internal ? "Внутреннее сообщение сохранено" : "Ответ клиенту отправлен",
      );
      reload();
    } finally {
      setBusy(false);
    }
  }
  async function download(file: Attachment) {
    try {
      const response = await fetch(`/api/nest/tickets/${id}/files/${file.id}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Не удалось скачать файл");
      const url = URL.createObjectURL(await response.blob()),
        link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setNotice((e as Error).message);
    }
  }
  async function openEditMessage(messageId: string) {
    const message = messages.find((item) => item.id === messageId);
    if (!message) return;
    if (message.id === "initial") {
      setEditing(message);
      return;
    }
    setBusy(true);
    try {
      const current = await nestBackend<Row>(
        `tickets/${id}/history/${messageId}`,
      );
      setEditing({ ...message, text: text(current.Description) });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Не удалось загрузить сообщение");
    } finally {
      setBusy(false);
    }
  }
  if (error)
    return (
      <section className="panel" role="alert">
        {error}
        <Link href="/tickets">К списку заявок</Link>
      </section>
    );
  if (!t)
    return (
      <section className="panel" role="status">
        Загрузка заявки…
      </section>
    );
  const attachment = (f: Row): Attachment => ({
    id: text(f.Id),
    name: text(f.FileName),
    size: Number(f.SizeInBytes),
  });
  const messages: TicketMessage[] = [
    {
      id: "initial",
      kind: "client",
      author: name(t.creator) || "Автор заявки",
      text: text(t.Description),
      createdAt: text(t.CreationTime),
      attachments: t.attachments.map(attachment),
    },
    ...t.history.map((h): TicketMessage => ({
      id: text(h.Id),
      kind:
        h.IsInternal || Number(h.Type) === 5
          ? "internal"
          : Number(h.Type) === 0
            ? "client"
            : Number(h.Type) === 1
              ? "reply"
              : "event",
      author:
        [h.CreatorSurname, h.CreatorName].filter(Boolean).join(" ") ||
        "Система",
      creatorId: text(h.CreatorId),
      text: text(h.Description),
      createdAt: text(h.CreationTime),
      read: Boolean(h.ReadByClientDate),
      attachments: t.historyAttachments
        .filter((f) => f.TicketHistoryId === h.Id)
        .map(attachment),
    })),
  ];
  const start = Date.parse(text(t.CreationTime));
  const end = Date.parse(text(t.DueDate));
  const progress = !Number.isFinite(end) ? null
    : now >= end ? 100
    : end <= start || !Number.isFinite(start) ? 0
    : Math.max(0, Math.min(99, Math.round(((now - start) / (end - start)) * 100)));
  const deadlineClass = progress === 100 ? " deadline-danger"
    : progress !== null && progress >= 50 ? " deadline-warning" : "";
  const statusName = text(t.status?.DisplayName ?? t.status?.Name);
  const customerName = text(t.customer?.LongName || t.customer?.ShortName);
  const customerId = text(t.TenantId);
  async function editMessage(value: string) {
    if (!editing) return;
    if (editing.id === "initial")
      await actNest(
        `tickets/${id}/description`,
        { description: value },
        "PATCH",
      );
    else
      await actNest(
        `tickets/${id}/history/${editing.id}`,
        { description: value },
        "PATCH",
      );
    setEditing(null);
  }
  return (
    <div className="live-ticket-page">
      <PageHeading
        title={`Заявка ${ticketLabel}`}
        breadcrumbs={[
          { label: "Заявки", href: employeeView ? "/employee/tickets" : "/tickets" },
          { label: `Заявка ${ticketLabel}` },
        ]}
      />
      <div className="ticket-details-layout">
        <div className="ticket-details-main">
          <div className="ticket-summary-grid">
            <section className="ticket-summary-box">
              <div className="ticket-status-row">
                <span>Статус заявки:</span>
                <span
                  title={statusName}
                  className="summary-status-icon"
                >
                  <NewDesignIcon file={ticketStatusIconFile(text(t.status?.Name))} />
                  <span className="sr-only">{statusName}</span>
                </span>
                <span>Срок исполнения:</span>
                {progress === null ? <small>Не указан</small> : <>
                <small>{progress}%</small>
                <div
                  className={`deadline-track${deadlineClass}`}
                  role="progressbar"
                  aria-label="Истекшая доля срока исполнения"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress}
                  title={`Срок: ${date(t.DueDate)}`}
                >
                  <span style={{ width: progress + "%" }} />
                </div>
                </>}
              </div>
              <dl>
                <div>
                  <dt>Автор:</dt>
                  <dd className="ticket-summary-author">
                    <NewDesignIcon file="employee-avatar-person.svg" />
                    <div>
                      {name(t.creator) || "Не указан"}
                      <small>{text(t.creator?.JobPost)}</small>
                    </div>
                  </dd>
                </div>
                <div>
                  <dt>Телефон:</dt>
                  <dd>{text(t.creator?.PhoneNumber) || "Не указан"}</dd>
                </div>
                <div>
                  <dt>e-mail:</dt>
                  <dd>{text(t.creator?.Email) || "Не указан"}</dd>
                </div>
                <div>
                  <dt>Клиент:</dt>
                  <dd title={customerName || undefined}>
                    {customerName && customerId
                      ? <Link href={`/customers/${encodeURIComponent(customerId)}`}>{customerName}</Link>
                      : customerName || "Не указан"}
                  </dd>
                </div>
                {typeof t.customer?.bitrixUrl === "string" && t.customer.bitrixUrl && (
                  <div>
                    <dt>Ссылка в Битрикс:</dt>
                    <dd>
                      <a href={t.customer.bitrixUrl} target="_blank" rel="noreferrer">
                        {t.customer.bitrixUrl}
                      </a>
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Тема:</dt>
                  <dd title={text(t.Subject)}>
                    {editingSubject ? (
                      <form
                        className="ticket-subject-edit"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void actNest(
                            `tickets/${id}`,
                            { subject: subjectDraft },
                            "PATCH",
                          )
                            .then(() => setEditingSubject(false))
                            .catch(() => {});
                        }}
                      >
                        <input
                          aria-label="Тема заявки"
                          maxLength={10000}
                          required
                          value={subjectDraft}
                          onChange={(event) => setSubjectDraft(event.target.value)}
                          disabled={busy}
                        />
                        <button type="submit" disabled={busy}>
                          Сохранить
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setEditingSubject(false)}
                        >
                          Отмена
                        </button>
                      </form>
                    ) : (
                      <>
                        {text(t.Subject)}
                        {can("Ticket") && can("Ticket.Edit") && (
                          <button
                            type="button"
                            className="ticket-subject-edit-button"
                            onClick={() => {
                              setSubjectDraft(text(t.Subject));
                              setEditingSubject(true);
                            }}
                          >
                            Изменить
                          </button>
                        )}
                      </>
                    )}
                  </dd>
                </div>
              </dl>
            </section>
            <section className="ticket-summary-box">
              <div className="summary-dates">
                <span>
                  Дата создания:<strong>{date(t.CreationTime)}</strong>
                </span>
                <span>
                  Дата обновления:
                  <strong>
                    {date(t.LastModificationTime ?? t.CreationTime)}
                  </strong>
                </span>
              </div>
              <dl>
                <div>
                  <dt>Назначенный специалист:</dt>
                  <dd>
                    {name(t.specialist)}
                    <small>{text(t.specialist?.JobPost)}</small>
                  </dd>
                </div>
                <div>
                  <dt>Ограничения:</dt>
                  <dd className="summary-constraints">
                    {(spentRanges.data ?? []).map((l) => (
                      <span key={text(l.id)}>
                        {text(l.name)}:{" "}
                        <strong>
                          {text(l.nowCount)} / {text(l.maxCount)}
                        </strong>
                      </span>
                    ))}
                  </dd>
                </div>
                <div>
                  <dt>Метка:</dt>
                  <dd>
                    <span className="live-ticket-tags">
                      {t.tags.length
                        ? t.tags.map((tag) => (
                            <span className="live-ticket-tag" key={text(tag.Id)}>
                              {text(tag.Name)}
                              {can("Ticket.Delete") && (
                                <button
                                  type="button"
                                  aria-label={`Удалить метку ${text(tag.Name)}`}
                                  title={`Удалить метку ${text(tag.Name)}`}
                                  disabled={busy}
                                  onClick={() =>
                                    runNest(
                                      `tickets/${id}/tags/${text(tag.Id)}`,
                                      undefined,
                                      "DELETE",
                                    )
                                  }
                                >
                                  ×
                                </button>
                              )}
                            </span>
                          ))
                        : "Не указана"}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Тип:</dt>
                  <dd>{text(t.type?.Name)}</dd>
                </div>
                <div>
                  <dt>Раздел:</dt>
                  <dd>{text(t.section?.Name) || "Не указан"}</dd>
                </div>
              </dl>
            </section>
          </div>
          <section className="panel conversation-panel">
            <TicketConversation
              ticketId={id}
              session={session}
              messages={messages.filter(
                (m) => m.text.trim() || m.attachments.length,
              )}
              busy={busy}
              onDownload={(file) => void download(file)}
              onEdit={(messageId) =>
                void openEditMessage(messageId)
              }
              onDelete={(messageId) => {
                if (window.confirm("Удалить запись истории?"))
                  runNest(
                    `tickets/${id}/history/${messageId}`,
                    undefined,
                    "DELETE",
                  );
              }}
            />
            {can("TicketHistory.Create") && (
              <LiveMessageComposer
                busy={busy}
                currentStatusId={text(t.TicketStatusId)}
                statuses={statuses.data?.items.map((s) => ({
                  id: text(s.Id),
                  name: text(s.DisplayName),
                }))}
                constraints={t.limits.map((l) => ({
                  id: text(l.Id),
                  name: text(l.Name),
                  used: Number(l.used),
                  max: Number(l.max),
                }))}
                templates={templates.data?.map((v) => ({
                  id: text(v.Id),
                  title: text(v.Title),
                  description: text(v.Description),
                }))}
                onSend={(input) => send(input, false)}
                onNoAnswer={
                  ticketAccess(session).createNotPickUp
                    ? () => runNest(`tickets/${id}/not-pick-up`, {})
                    : undefined
                }
              />
            )}
            <div className="live-ticket-downloads">
              <a href={`/api/nest/tickets/${id}/files/zip`}>
                Скачать файлы ZIP
              </a>
              <a href={`/api/v1/tickets/${id}/pdf`}>Распечатать / PDF</a>
            </div>
          </section>
          {can("TicketMessage.Get") && (
            <section className="panel legacy-ticket-messages" id="messages">
              <div className="legacy-ticket-messages-heading">
                <h2>Сообщения</h2>
                <div aria-label="Страницы сообщений">
                  <button
                    type="button"
                    disabled={messagePage === 0 || busy}
                    onClick={() => setMessagePage((page) => Math.max(0, page - 1))}
                  >
                    Назад
                  </button>
                  <span>{messagePage + 1}</span>
                  <button
                    type="button"
                    disabled={
                      busy ||
                      !ticketMessagesPage.data ||
                      (messagePage + 1) * 10 >= ticketMessagesPage.data.totalCount
                    }
                    onClick={() => setMessagePage((page) => page + 1)}
                  >
                    Далее
                  </button>
                </div>
              </div>
              {ticketMessagesPage.error ? (
                <p role="alert">{ticketMessagesPage.error}</p>
              ) : (
                <ol className="legacy-ticket-messages-list" aria-live="polite">
                  {(ticketMessagesPage.data?.items ?? []).map((message) => {
                    const author = [
                      message.CreatorLastName,
                      message.CreatorFirstName,
                      message.CreatorMiddleName,
                    ]
                      .filter(Boolean)
                      .join(" ") || text(message.CreatorUserName) || "Пользователь";
                    return (
                      <li key={text(message.Id)}>
                        <div>
                          <strong>{author}</strong>
                          <time dateTime={text(message.CreationTime)}>
                            {date(message.CreationTime)}
                          </time>
                        </div>
                        <p>{text(message.Comment)}</p>
                      </li>
                    );
                  })}
                  {!ticketMessagesPage.data?.items.length && (
                    <li className="legacy-ticket-messages-empty">
                      Сообщений пока нет.
                    </li>
                  )}
                </ol>
              )}
              {can("TicketMessage.Create") && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const comment = ticketMessageDraft.trim();
                    if (!comment) return;
                    setBusy(true);
                    void nestBackend(`tickets/${id}/messages`, "POST", { comment })
                      .then(() => {
                        setTicketMessageDraft("");
                        setMessagePage(0);
                        ticketMessagesPage.reload();
                        setNotice("Сообщение отправлено");
                      })
                      .catch((e) =>
                        setNotice(e instanceof Error ? e.message : "Не удалось отправить сообщение"),
                      )
                      .finally(() => setBusy(false));
                  }}
                >
                  <label htmlFor="ticket-message-draft">Новое сообщение</label>
                  <textarea
                    id="ticket-message-draft"
                    value={ticketMessageDraft}
                    onChange={(event) => setTicketMessageDraft(event.target.value)}
                    maxLength={1000000}
                    required
                    disabled={busy}
                  />
                  <button type="submit" disabled={busy || !ticketMessageDraft.trim()}>
                    Отправить
                  </button>
                </form>
              )}
            </section>
          )}
          {can("TicketHistory.Create") && (
            <section className="panel internal-message-panel">
              <LiveMessageComposer
                internal
                busy={busy}
                onSend={(input) => send(input, true)}
              />
            </section>
          )}
        </div>
        <aside className="ticket-actions">
          <div className="ticket-action-buttons">
            <button
              disabled={busy}
              className="secondary-button"
              onClick={() =>
                runNest(`tickets/${id}/favorite`, { favorite: !t.favorite })
              }
            >
              {t.favorite ? "В избранном" : "В избранное"}
            </button>
            {can("Ticket.Delete") &&
              me.data?.roles.some(
                (r) => r === "admin" || r === "Руководитель отдела продаж",
              ) && (
                <button
                  className="danger-button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Удалить заявку?"))
                      void actNest(`tickets/${id}`, undefined, "DELETE")
                        .then(() => router.push("/tickets"))
                        .catch(() => {});
                  }}
                >
                  Удалить
                </button>
              )}
          </div>
          <div className="ticket-service-packages">
            Пакет услуг:{" "}
            {t.packages.map((p) => (
              <span key={text(p.Id)}>{text(p.Name)}</span>
            ))}
          </div>
          {can("Ticket") && (
            <form className="ticket-right-menu-form" onSubmit={saveRightMenu}>
              <h3 className="sr-only">Редактирование записи</h3>
              <label className="ticket-action-field">
                Статус:
                <select
                  aria-label="Статус заявки"
                  value={statusId ?? text(t.TicketStatusId)}
                  onChange={(event) => setStatusId(event.target.value)}
                  disabled={busy || !can("Ticket.Edit")}
                >
                  {(statuses.data?.items ?? []).map((status) => (
                    <option key={text(status.Id)} value={text(status.Id)}>
                      {text(status.DisplayName ?? status.Name)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="ticket-action-field">
                <span className="ticket-action-current">
                  <span>Специалист:</span>
                  <span>{name(t.specialist) || "Отсутствует"}</span>
                </span>
                <div className="ticket-action-inline">
                  <select
                  aria-label="Специалист"
                  value={specialistId ?? text(t.ResponsibleId)}
                  onChange={(event) => setSpecialistId(event.target.value)}
                  disabled={busy || !can("SpecialistManagement.Create")}
                >
                  <option value="">Отсутствует</option>
                  {ticketSpecialistOptions(specialists.data ?? []).map((specialist) => (
                    <option
                      key={text(specialist.Id ?? specialist.id)}
                      value={text(specialist.Id ?? specialist.id)}
                    >
                      {name(specialist)}
                    </option>
                  ))}
                </select>
                  <button type="button" className="secondary-button" aria-label="Сохранить: Специалист" disabled={busy || !can("SpecialistManagement.Create") || specialistId === null || specialistId === text(t.ResponsibleId)} onClick={() => runNest(`tickets/${id}/assign`, { specialistId: specialistId || null }, "POST", () => setSpecialistId(null))}><NewDesignIcon file="5b4c1.svg" /></button>
                </div>
              </div>
              <div className="ticket-action-field">
                <span className="ticket-action-current">
                  <span>Тип задачи:</span>
                  <span>{text(t.type?.Name) || "Не указан"}</span>
                </span>
                <div className="ticket-action-inline">
                  <select
                  aria-label="Тип задачи"
                  value={typeId ?? text(t.TicketTypeId)}
                  onChange={(event) => setTypeId(event.target.value)}
                  disabled={busy || !can("Ticket.Edit")}
                >
                  {(types.data?.items ?? []).map((type) => (
                    <option key={text(type.Id)} value={text(type.Id)}>
                      {text(type.Name)}
                    </option>
                  ))}
                </select>
                  <button type="button" className="secondary-button" aria-label="Сохранить: Тип задачи" disabled={busy || !can("Ticket.Edit") || typeId === null || typeId === text(t.TicketTypeId)} onClick={() => runNest(`tickets/${id}/type`, { typeId }, "POST", () => setTypeId(null))}><NewDesignIcon file="5b4c1.svg" /></button>
                </div>
              </div>
              <label className="ticket-action-field">
                Установить ограничение:
                <select
                  aria-label="Тип ограничения"
                  value={constraintTypeId || emptyGuid}
                  onChange={(event) => setConstraintTypeId(event.target.value)}
                  disabled={busy || !can("Ticket.Edit")}
                >
                  <option value={emptyGuid}>Не выбрано</option>
                  {(constraintTypes.data ?? []).map((constraint) => (
                    <option
                      key={text(constraint.Id)}
                      value={text(constraint.Id)}
                    >
                      {text(constraint.Name)}
                    </option>
                  ))}
                </select>
                <input
                  aria-label="Значение ограничения"
                  type="number"
                  min="0"
                  max="2147483647"
                  step="1"
                  value={constraintValue}
                  onChange={(event) => setConstraintValue(event.target.value)}
                  disabled={busy || !can("Ticket.Edit")}
                />
              </label>
              <div className="ticket-action-field">
                <span className="ticket-action-current">
                  <span>Раздел:</span>
                  <span>{text(t.section?.Name) || "Не указан"}</span>
                </span>
                <div className="ticket-action-inline">
                  <select
                  aria-label="Раздел"
                  value={sectionId ?? text(t.TicketSectionId)}
                  onChange={(event) => setSectionId(event.target.value)}
                  disabled={busy || !can("Ticket.Edit")}
                >
                  <option value="">Не указан</option>
                  {(sections.data ?? []).map((section) => (
                    <option key={text(section.Id)} value={text(section.Id)}>
                      {text(section.Name)}
                    </option>
                  ))}
                </select>
                  <button type="button" className="secondary-button" aria-label="Сохранить: Раздел" disabled={busy || !can("Ticket.Edit") || sectionId === null || sectionId === text(t.TicketSectionId)} onClick={() => runNest(`tickets/${id}/section`, { sectionId: sectionId || null }, "POST", () => setSectionId(null))}><NewDesignIcon file="5b4c1.svg" /></button>
                </div>
              </div>
              <div className="ticket-action-field ticket-event-form">
                <label htmlFor="ticket-event-date">Создать событие:</label>
                <input
                  id="ticket-event-date"
                  aria-label="Дата события"
                  type="datetime-local"
                  value={eventDate}
                  onChange={(event) => setEventDate(event.target.value)}
                  disabled={busy}
                />
                <textarea
                  aria-label="Текст события"
                  placeholder="Введите событие"
                  value={eventTitle}
                  onChange={(event) => setEventTitle(event.target.value)}
                  disabled={busy}
                />
                <button type="button" className="secondary-button ticket-event-save" aria-label="Сохранить событие" disabled={busy || !eventDate || !eventTitle.trim()} onClick={() => void saveEvent()}>
                  <NewDesignIcon file="5b4c1.svg" />
                </button>
              </div>
              <button
                className="ticket-action-save"
                type="submit"
                disabled={
                  busy ||
                  (!can("Ticket.Edit") &&
                    !can("SpecialistManagement.Create") &&
                    !eventTitle.trim())
                }
              >
                Сохранить изменения
              </button>
            </form>
          )}
          {can("Ticket.Create") && (
            <form
              className="ticket-action-field"
              onSubmit={(e) => {
                e.preventDefault();
                void act(`tickets/${id}/tags`, { name: tag })
                  .then(() => setTag(""))
                  .catch(() => {});
              }}
            >
              <label>
                Метка:
                <input
                  aria-label="Метка заявки"
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                  placeholder="Написать"
                  required
                  disabled={busy}
                />
              </label>
              <button
                disabled={busy}
                aria-label="Сохранить метку"
                title="Сохранить метку"
              >
                <NewDesignIcon file="5b4c1.svg" />
              </button>
            </form>
          )}
          {Boolean(ticketEvents.data?.length) && (
            <section className="ticket-created-events" aria-label="Созданные события">
              <h3>Созданные события:</h3>
              <ul>
                {ticketEvents.data?.map((event) => (
                  <li key={text(event.Id)}>
                    <time dateTime={text(event.EventDate)}>
                      {new Date(text(event.EventDate)).toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow" })}
                    </time>
                    {" — "}{text(event.Title)}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {ticketEvents.error && <p role="status">Не удалось загрузить события заявки.</p>}
        </aside>
      </div>
      <p role="status" className="ticket-detail-notice">
        {notice}
      </p>
      {editing && (
        <EditMessageDialog
          key={editing.id}
          message={editing}
          onCancel={() => setEditing(null)}
          onSave={editMessage}
        />
      )}
    </div>
  );
}

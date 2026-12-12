"use client";
import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import {
  PortalState,
  usePortal,
} from "@/entities/client-portal/model/portal-provider";
import { initialTicketRatingDraft } from "@/entities/client-portal/model/types";
import { needsHistoryMessageExpansion } from "@/entities/client-portal/model/history-message";
import { MessageText } from "@/widgets/ticket-details/ui/message-text";
import { LiveMessageComposer } from "@/widgets/ticket-details/ui/live-message-composer";
import { NewDesignIcon } from "@/shared/ui/design-icon/new-design-icon";
import {
  AttachmentList,
  date,
  dateTime,
  PortalBadge,
  PortalTicketLayout,
} from "./portal-common";
import { PortalLink, usePortalDesign } from "@/shared/lib/client-design";
import { PortalDialog } from "./portal-dialog";
import { nestBackend } from "@/entities/client-portal/api/http-repository";
import {
  ticketFilesZipHref,
  ticketHistoryFilesZipHref,
} from "@/shared/lib/ticket-files";
import "@/widgets/ticket-details/ui/ticket-details.css";
import "@/views/backend/ui/live-ticket-details.css";
import "./client-ticket.css";
import "./client-history-message.css";
export function ClientTicketPage() {
  const isNewDesign = usePortalDesign() === "new";
  const { data, repository, reload } = usePortal(),
    id = useSearchParams().get("id"),
    ticket = data?.tickets.find((t) => t.id === id);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [ratingOpen, setRatingOpen] = useState(false),
    [ratingSuccessOpen, setRatingSuccessOpen] = useState(false);
  const [ratingDraft, setRatingDraft] = useState(0),
    [ratingHover, setRatingHover] = useState<number | null>(null);
  const [ratingCommentDraft, setRatingCommentDraft] = useState("");
  const [ratingError, setRatingError] = useState("");
  const [conversation, setConversation] = useState<{
    ticketId: string;
    status: "loading" | "loaded" | "error";
    attachments: NonNullable<typeof ticket>["attachments"];
    messages: NonNullable<typeof ticket>["messages"];
    error?: string;
  } | null>(null);
  const [conversationRefresh, setConversationRefresh] = useState(0);
  const markedHistoryRead = useRef(new Set<string>());
  const loadedTicketId = ticket?.id;
  const ticketConversation =
    conversation &&
    conversation.ticketId === loadedTicketId &&
    conversation.status === "loaded"
      ? conversation
      : null;
  const conversationLoading =
    Boolean(loadedTicketId) &&
    conversation?.ticketId !== loadedTicketId;
  const conversationError =
    conversation?.ticketId === loadedTicketId && conversation?.status === "error"
      ? conversation.error
      : undefined;
  useEffect(() => {
    if (!loadedTicketId) return;
    const controller = new AbortController();
    void repository
      .loadTicketConversation(loadedTicketId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted)
          setConversation({ ticketId: loadedTicketId, status: "loaded", ...result });
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          const message =
            cause instanceof Error
              ? cause.message
              : "Не удалось загрузить переписку";
          setConversation({
            ticketId: loadedTicketId,
            status: "error",
            attachments: [],
            messages: [],
            error: message,
          });
        }
      });
    return () => controller.abort();
  }, [loadedTicketId, repository, conversationRefresh]);
  useEffect(() => {
    if (!loadedTicketId || process.env.NEXT_PUBLIC_DATA_MODE === "demo") return;
    void nestBackend(`tickets/${loadedTicketId}/read`, "POST").catch(() => {});
  }, [loadedTicketId]);
  useEffect(() => {
    if (
      !loadedTicketId ||
      process.env.NEXT_PUBLIC_DATA_MODE === "demo" ||
      !ticketConversation
    )
      return;
    const unreadIds = ticketConversation.messages
      .filter((message) =>
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          message.id,
        ),
      )
      .filter(
        (message) =>
          !message.readByClient &&
          !markedHistoryRead.current.has(message.id),
      )
      .map((message) => message.id);
    if (!unreadIds.length) return;
    unreadIds.forEach((historyId) =>
      markedHistoryRead.current.add(historyId),
    );
    void Promise.allSettled(
      unreadIds.map((historyId) =>
        nestBackend(
          `tickets/${loadedTicketId}/history/${historyId}/read`,
          "POST",
        ),
      ),
    ).then((results) => {
      results.forEach((result, index) => {
        if (result.status === "rejected")
          markedHistoryRead.current.delete(unreadIds[index]!);
      });
      if (results.some((result) => result.status === "fulfilled"))
        setConversationRefresh((value) => value + 1);
    });
  }, [loadedTicketId, ticketConversation]);
  useEffect(() => {
    if (!loadedTicketId) return;
    const timer = setInterval(() => {
      if (!document.hidden && !busy) {
        void reload();
        setConversationRefresh((value) => value + 1);
      }
    }, 10000);
    return () => clearInterval(timer);
  }, [loadedTicketId, busy, reload]);
  async function action(run: () => Promise<unknown>) {
    setBusy(true);
    try {
      await run();
      await reload();
      setConversationRefresh((value) => value + 1);
      setError("");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Не удалось выполнить действие",
      );
      throw e;
    } finally {
      setBusy(false);
    }
  }
  const day = (value: string) =>
    new Date(value).toLocaleDateString("ru-RU", {
      timeZone: "Europe/Moscow",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  const messages = ticket
    ? [
        {
          id: "initial",
          kind: "client" as const,
          author: ticket.authorName || data?.profile.name || "Автор заявки",
          text: ticket.description,
          createdAt: ticket.createdAt,
          attachments: ticketConversation?.attachments ?? [],
        },
        ...(ticketConversation?.messages ?? []),
      ].filter((m) => m.text.trim() || m.attachments.length)
    : [];
  const ticketNumber = ticket && /^\d+$/.test(ticket.id)
    ? ticket.id.replace(/\B(?=(\d{3})+$)/g, " ")
    : ticket?.id;
  const showMessageAuthors = isNewDesign && messages.some(
    (message) => message.kind === "reply" && message.author.trim(),
  );
  return (
    <PortalState>
      <div className={`new-client-ticket${isNewDesign ? " client-ticket--new" : ""}`}>
        <header className="client-ticket-heading">
          <h1>Заявка {(isNewDesign ? ticketNumber : ticket?.id) ?? ""}</h1>
          <nav aria-label="Навигационная цепочка">
            <PortalLink href="/client">Главная</PortalLink> /{" "}
            <PortalLink href="/client/tickets">Мои заявки</PortalLink> /{" "}
            <span aria-current="page">Заявка {isNewDesign ? ticketNumber : ticket?.id}</span>
          </nav>
        </header>
        {ticket ? (
          <PortalTicketLayout>
            <div className="client-ticket-cards">
              <dl>
                <div>
                  <dt>Дата создания:</dt>
                  <dd title={dateTime(ticket.createdAt)}>{isNewDesign ? date(ticket.createdAt) : dateTime(ticket.createdAt)}</dd>
                </div>
                <div>
                  <dt>Статус:</dt>
                  <dd>
                    <PortalBadge status={ticket.status} />
                  </dd>
                </div>
                <div>
                  <dt>Раздел:</dt>
                  <dd title={ticket.section}>
                    {ticket.section || "Не указан"}
                  </dd>
                </div>
                <div>
                  <dt>Тема:</dt>
                  <dd title={ticket.subject}>{ticket.subject}</dd>
                </div>
              </dl>
              <dl>
                <div>
                  <dt>Изменения:</dt>
                  <dd>{dateTime(ticket.updatedAt ?? ticket.createdAt)}</dd>
                </div>
                <div>
                  <dt>Пакет услуг:</dt>
                  <dd>
                    {(ticket.packages ?? []).map((name) => (
                      <span className="client-ticket-package" key={name}>
                        {name}
                      </span>
                    ))}
                  </dd>
                </div>
                <div>
                  <dt>Срок исполнения:</dt>
                  <dd>
                    {ticket.dueDate ? dateTime(ticket.dueDate) : "Не указан"}
                  </dd>
                </div>
                <div>
                  <dt>Тип:</dt>
                  <dd>{ticket.type || "Консультация"}</dd>
                </div>
              </dl>
              <section className="client-ticket-expert">
                <span>Назначенный эксперт:</span>
                <div>
                  {ticket.specialistAvatarUrl ? (
                    <Image
                      className="client-expert-avatar"
                      src={ticket.specialistAvatarUrl}
                      width={40}
                      height={40}
                      unoptimized
                      alt={`Фото специалиста: ${ticket.specialist}`}
                    />
                  ) : (
                    <span className="client-expert-avatar" aria-hidden="true">
                      {ticket.specialist.slice(0, 1)}
                    </span>
                  )}
                  <div>
                    <strong>{ticket.specialist}</strong>
                    <small>{ticket.specialistJob}</small>
                  </div>
                </div>
                {ticket.specialistPhone && (
                  <p>
                    Позвонят вам с номера:{" "}
                    <a href={"tel:" + ticket.specialistPhone}>
                      {ticket.specialistPhone}
                    </a>
                  </p>
                )}
              </section>
            </div>
            <div className="client-ticket-toolbar">
              {process.env.NEXT_PUBLIC_DATA_MODE !== "demo" &&
                messages.some((message) => message.attachments.length > 0) && (
                  <a
                    href={ticketFilesZipHref(ticket.id)}
                    className="secondary-button"
                  >
                    Скачать все файлы
                  </a>
                )}
              <a
                href={`/api/nest/tickets/${ticket.id}/pdf?inline=true`}
                className="secondary-button"
                target="_blank"
                rel="noreferrer"
              >
                <NewDesignIcon file="a2c42.svg" />
                Распечатать
              </a>
              <button
                type="button"
                disabled={busy}
                className="secondary-button"
                onClick={() =>
                  void action(() =>
                    repository.setFavorite(ticket.id, !ticket.favorite),
                  ).catch(() => {})
                }
              >
                <NewDesignIcon file="91e78.svg" />
                {ticket.favorite
                  ? "Убрать из избранного"
                  : "Добавить в избранное"}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(
                      window.location.origin +
                        "/client/ticket?id=" +
                        encodeURIComponent(ticket.id),
                    )
                    .then(() => setNotice("Ссылка на заявку скопирована"))
                    .catch(() => setError("Не удалось скопировать ссылку"));
                }}
              >
                <NewDesignIcon file="c1412.svg" />
                Поделиться
              </button>
              <button
                type="button"
                className={showMessageAuthors ? "secondary-button client-ticket-rate--highlighted" : "secondary-button"}
                disabled={busy}
                onClick={() => {
                  setRatingDraft(initialTicketRatingDraft(ticket.rating));
                  setRatingCommentDraft(ticket.ratingComment ?? "");
                  setRatingError("");
                  setRatingOpen(true);
                }}
              >
                <NewDesignIcon file="d106b.svg" />
                Оценить ответ
              </button>
            </div>
            <section className="client-ticket-chat">
              <div
                className={`client-chat-scroll${showMessageAuthors ? " client-chat-scroll--authored" : ""}`}
                role="log"
                aria-label="Переписка по заявке"
              >
                {messages.map((m, index) => (
                  <div key={m.id}>
                    {(index === 0 ||
                      day(m.createdAt) !==
                        day(messages[index - 1].createdAt)) && (
                      <div className="client-chat-day">
                        <span>{day(m.createdAt)}</span>
                      </div>
                    )}
                    {m.kind === "event" ? (
                      <div className="client-chat-event">
                        <span>
                          <MessageText text={m.text} />
                        </span>
                      </div>
                    ) : (
                      <article
                        className={`client-chat-message client-chat-message--${m.kind ?? "reply"}`}
                      >
                        {showMessageAuthors && m.author && (
                          <header className="client-chat-author">
                            <span className="client-chat-author-avatar" aria-hidden="true">{Array.from(m.author.trim())[0]}</span>
                            <div>
                              <strong>{m.author}</strong>
                              <time dateTime={m.createdAt}>{dateTime(m.createdAt)}</time>
                            </div>
                          </header>
                        )}
                        <div className="client-chat-bubble">
                          {(!showMessageAuthors || !m.author) && <span className="sr-only">{m.author}: </span>}
                          <ExpandableHistoryMessage text={m.text} />
                          {(!showMessageAuthors || !m.author) && <time dateTime={m.createdAt}>
                            {new Date(m.createdAt).toLocaleTimeString("ru-RU", {
                              timeZone: "Europe/Moscow",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </time>}
                        </div>
                        <AttachmentList attachments={m.attachments} />
                        {process.env.NEXT_PUBLIC_DATA_MODE !== "demo" &&
                          m.id !== "initial" &&
                          m.attachments.length > 0 && (
                            <a
                              className="client-history-download"
                              href={ticketHistoryFilesZipHref(ticket.id, m.id)}
                            >
                              Скачать все файлы сообщения
                            </a>
                          )}
                      </article>
                    )}
                  </div>
                ))}
                {conversationLoading && (
                  <p role="status">Загружаем переписку…</p>
                )}
                {conversationError && (
                  <div className="portal-error">
                    <p role="alert">{conversationError}</p>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => {
                        setConversation(null);
                        setConversationRefresh((value) => value + 1);
                      }}
                    >
                      Повторить загрузку переписки
                    </button>
                  </div>
                )}
              </div>
              {ticket.status === "Черновик" ? (
                <PortalLink
                  className="primary-button"
                  href={`/client/question?id=${ticket.id}`}
                >
                  Продолжить черновик
                </PortalLink>
              ) : (
                <>
                  <LiveMessageComposer
                    key={(data?.profile.id ?? "") + ticket.id}
                    simple
                    busy={busy}
                    draftKey={(data?.profile.id ?? "") + ":reply:" + ticket.id}
                    onCancel={() => {
                      setError("");
                      setNotice("Ввод ответа отменён");
                    }}
                    onSend={async (input) => {
                      await action(() =>
                        repository.reply(
                          ticket.id,
                          input.description,
                          input.files,
                        ),
                      );
                    }}
                  />
                  {ticket.status === "Закрыта" && (
                    <p className="client-reopen-hint">
                      Отправьте уточнение, чтобы возобновить заявку.
                    </p>
                  )}
                </>
              )}
              {notice && (
                <p role="status" className="client-chat-notice">
                  {notice}
                </p>
              )}
              {error && (
                <p role="alert" className="portal-error">
                  {error}
                </p>
              )}
            </section>
            <PortalDialog
              open={ratingOpen}
              title="Оценить ответ"
              className={isNewDesign ? "portal-rating-dialog--new" : ""}
              closeIcon={isNewDesign ? "/design/new/customer-user-rating-close.svg" : undefined}
              onClose={() => { if (!busy) setRatingOpen(false); }}
            >
              <div
                className="portal-ticket-rating"
                onMouseLeave={() => setRatingHover(null)}
              >
                <p>{isNewDesign ? "Пожалуйста, оцените ответ специалиста" : "Как вы оцениваете ответ специалиста?"}</p>
                <div
                  className="portal-ticket-rating-stars"
                  role="group"
                  aria-label="Оценка от 0 до 5 с шагом в половину звезды"
                >
                  {[1, 2, 3, 4, 5].map((value) => {
                    const shown = ratingHover ?? ratingDraft;
                    return (
                      <span
                        className={`portal-ticket-rating-star${shown >= value ? " is-filled" : shown >= value - 0.5 ? " is-half" : ""}`}
                        key={value}
                      >
                        <span aria-hidden="true">★</span>
                        <button
                          type="button"
                          className="portal-ticket-rating-half is-left"
                          disabled={busy}
                          aria-label={`Оценить на ${value - 0.5}`}
                          aria-pressed={ratingDraft === value - 0.5}
                          onMouseEnter={() => setRatingHover(value - 0.5)}
                          onFocus={() => setRatingHover(value - 0.5)}
                          onClick={() => setRatingDraft(value - 0.5)}
                        />
                        <button
                          type="button"
                          className="portal-ticket-rating-half is-right"
                          disabled={busy}
                          aria-label={`Оценить на ${value}`}
                          aria-pressed={ratingDraft === value}
                          onMouseEnter={() => setRatingHover(value)}
                          onFocus={() => setRatingHover(value)}
                          onClick={() => setRatingDraft(value)}
                        />
                      </span>
                    );
                  })}
                </div>
                <output className={isNewDesign ? "sr-only" : undefined} aria-live="polite">
                  {ratingHover ?? ratingDraft} / 5
                </output>
                <label className={isNewDesign ? "sr-only" : "portal-ticket-rating-comment-label"} htmlFor="portal-ticket-rating-comment">Комментарий к ответу (необязательно)</label>
                <textarea
                  id="portal-ticket-rating-comment"
                  className="portal-ticket-rating-comment"
                  maxLength={10_000}
                  placeholder={isNewDesign ? "Оставьте комментарий" : undefined}
                  value={ratingCommentDraft}
                  onChange={event => setRatingCommentDraft(event.target.value)}
                  disabled={busy}
                />
                {ratingError && <p className="portal-rating-error" role="alert">{ratingError}</p>}
                <div className="portal-ticket-rating-actions">
                  {!isNewDesign && <button
                    type="button"
                    className="secondary-button"
                    disabled={busy}
                    onClick={() => setRatingOpen(false)}
                  >
                    Отмена
                  </button>}
                  <button
                    type="button"
                    className="primary-button"
                    disabled={busy}
                    onClick={() => {
                      setRatingError("");
                      void action(() => repository.rate(ticket.id, ratingDraft, ratingCommentDraft))
                        .then(() => {
                          setRatingOpen(false);
                          setRatingSuccessOpen(true);
                        })
                        .catch((reason) => setRatingError(reason instanceof Error ? reason.message : "Не удалось отправить оценку."));
                    }}
                  >
                    {isNewDesign ? "Отправить" : "Отправить оценку"}
                  </button>
                </div>
              </div>
            </PortalDialog>
            <PortalDialog
              open={ratingSuccessOpen}
              title=""
              onClose={() => setRatingSuccessOpen(false)}
            >
              <div className="portal-rating-success">
                <h2>Спасибо за вашу оценку!</h2>
                <button
                  className="primary-button"
                  onClick={() => setRatingSuccessOpen(false)}
                  type="button"
                >
                  ОК
                </button>
              </div>
            </PortalDialog>
          </PortalTicketLayout>
        ) : (
          <section className="panel">
            <h2>Заявка не найдена</h2>
            <PortalLink href="/client/tickets">Вернуться к списку</PortalLink>
          </section>
        )}
      </div>
    </PortalState>
  );
}

function ExpandableHistoryMessage({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  if (!needsHistoryMessageExpansion(text)) return <MessageText text={text} />;

  return expanded ? (
    <>
      <MessageText text={text} />
      <button
        className="client-chat-expand"
        type="button"
        aria-expanded="true"
        onClick={() => setExpanded(false)}
      >
        Свернуть…
      </button>
    </>
  ) : (
    <button
      className="client-chat-expand"
      type="button"
      aria-expanded="false"
      onClick={() => setExpanded(true)}
    >
      Развернуть
    </button>
  );
}

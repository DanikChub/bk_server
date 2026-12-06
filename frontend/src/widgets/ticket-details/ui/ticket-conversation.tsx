import { Download, Pencil, Trash2, UserRound } from "lucide-react";
import type { Attachment, TicketMessage } from "@/entities/ticket/model/detail";
import type { TicketSession } from "@/shared/lib/access/ticket-access";
import {
  canEditTicketMessage,
  canDeleteTicketMessage,
} from "@/shared/lib/access/ticket-access";
import { NewDesignIcon } from "@/shared/ui/design-icon/new-design-icon";
import { ticketHistoryFilesZipHref } from "@/shared/lib/ticket-files";
import { MessageText } from "./message-text";
export function TicketConversation({
  messages,
  ticketId,
  session,
  onDownload,
  onDelete,
  onEdit,
  busy = false,
}: {
  session: TicketSession;
  ticketId?: string;
  messages: TicketMessage[];
  onDownload: (file: Attachment) => void;
  onDelete: (id: string) => void;
  onEdit: (id: string) => void;
  busy?: boolean;
}) {
  const day = (value: string) =>
    new Date(value).toLocaleDateString("ru-RU", {
      timeZone: "Europe/Moscow",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  return (
    <div
      className="ticket-conversation"
      role="log"
      aria-label="Переписка по заявке"
    >
      {messages.map((message, index) => {
        const showDay =
          index === 0 ||
          day(message.createdAt) !== day(messages[index - 1].createdAt);
        return (
          <div key={message.id}>
            {showDay && (
              <div className="conversation-date">
                <span>{day(message.createdAt)}</span>
              </div>
            )}
            {message.kind === "event" ? (
              <div className="conversation-event">
                <span>
                  <MessageText text={message.text} />
                </span>
                {canDeleteTicketMessage(session, message) && (
                  <button
                    disabled={busy}
                    className="event-delete"
                    aria-label="Удалить запись истории"
                    onClick={() => onDelete(message.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            ) : (
              <article
                className={`conversation-message conversation-message--${message.kind}`}
              >
                <div className="conversation-author">
                  <span className="conversation-avatar">
                    <UserRound size={19} />
                  </span>
                  <div>
                    <strong>{message.author}</strong>
                    <small>
                      {new Date(message.createdAt).toLocaleString("ru-RU", {
                        timeZone: "Europe/Moscow",
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                      {message.kind === "internal" && " · Только сотрудникам"}
                    </small>
                  </div>
                  {(canEditTicketMessage(session, message) ||
                    canDeleteTicketMessage(session, message)) && (
                    <div className="conversation-actions">
                      {canEditTicketMessage(session, message) && (
                        <button
                          disabled={busy}
                          title="Редактировать сообщение"
                          aria-label="Редактировать сообщение"
                          onClick={() => onEdit(message.id)}
                        >
                          <Pencil size={12} />
                        </button>
                      )}
                      {canDeleteTicketMessage(session, message) && (
                        <button
                          disabled={busy}
                          title="Удалить сообщение"
                          aria-label="Удалить сообщение"
                          onClick={() => onDelete(message.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div className="conversation-bubble">
                  <MessageText text={message.text} />
                  {message.attachments.length > 0 && (
                    <div className="message-attachments">
                      {message.attachments.map((file) => (
                        <button key={file.id} onClick={() => onDownload(file)}>
                          <Download size={13} />
                          {file.name}
                          <small>{Math.ceil(file.size / 1024)} КБ</small>
                        </button>
                      ))}
                      {ticketId && message.id !== "initial" && (
                        <a
                          className="conversation-download-all"
                          href={ticketHistoryFilesZipHref(ticketId, message.id)}
                        >
                          <Download size={13} /> Скачать все
                        </a>
                      )}
                    </div>
                  )}
                  {message.read === true && (
                    <span className="message-read" aria-label="Прочитано">
                      <NewDesignIcon file="6a77e.svg" />
                    </span>
                  )}
                </div>
              </article>
            )}
          </div>
        );
      })}
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  PortalState,
  usePortal,
} from "@/entities/client-portal/model/portal-provider";
import type {
  PortalCalendarData,
  PortalEvent,
} from "@/entities/client-portal/model/types";
import { PortalDialog } from "./portal-dialog";
import { PortalTitle } from "./portal-common";
import { PortalLink, usePortalDesign } from "@/shared/lib/client-design";
import "./calendar-page.css";

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function Calendar() {
  const { data, repository, reload } = usePortal();
  const isNewDesign = usePortalDesign() === "new";
  const today = localDate(new Date());
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [calendar, setCalendar] = useState<PortalCalendarData | null>(null);
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
  const loading = loadedMonth !== month;
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [savingEvent, setSavingEvent] = useState(false);
  const [createError, setCreateError] = useState("");
  const [yearText, monthText] = month.split("-");
  const year = Number(yearText);
  const monthNumber = Number(monthText);
  const first = new Date(year, monthNumber - 1, 1);
  const dayOffset = (first.getDay() + 6) % 7;
  const dayCount = new Date(year, monthNumber, 0).getDate();
  const monthCalendar = loadedMonth === month ? calendar : null;
  const days = Array.from(
    { length: Math.ceil((dayOffset + dayCount) / 7) * 7 },
    (_, index) => new Date(year, monthNumber - 1, index - dayOffset + 1),
  );
  const ownEventIds = useMemo(
    () => new Set(data?.events.map((event) => event.id) ?? []),
    [data?.events],
  );
  const selectedDate = new Date(`${selected}T12:00:00`);
  const selectedDateText = selectedDate.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const events =
    monthCalendar?.events.filter((event) => event.date === selected) ?? [];

  useEffect(() => {
    const controller = new AbortController();
    repository
      .loadCalendar(month, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setCalendar(result);
          setLoadError("");
        }
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setCalendar(null);
          setLoadError(
            cause instanceof Error
              ? cause.message
              : "Не удалось загрузить календарь.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadedMonth(month);
      });
    return () => controller.abort();
  }, [month, repository, loadAttempt]);

  async function complete(event: PortalEvent, completed: boolean) {
    try {
      await repository.setEventCompleted(event.id, completed);
      setCalendar(
        (current) =>
          current && {
            ...current,
            events: current.events.map((item) =>
              item.id === event.id ? { ...item, completed } : item,
            ),
          },
      );
      await reload();
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Не удалось обновить событие.",
      );
    }
  }

  function showToday() {
    const current = localDate(new Date());
    setSelected(current);
    setMonth(current.slice(0, 7));
  }

  function showDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    setSelected(value);
    setMonth(value.slice(0, 7));
  }

  async function createEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingEvent) return;
    if (!draftTitle.trim()) {
      setCreateError("Укажите название события.");
      return;
    }
    setSavingEvent(true);
    setCreateError("");
    try {
      const created = await repository.createEvent({
        title: draftTitle.trim(),
        description: draftDescription.trim(),
        eventDate: new Date(`${selected}T00:00:00`).toISOString(),
      });
      setCalendar(
        (current) =>
          current && {
            ...current,
            events: [...current.events, created],
          },
      );
      setDraftTitle("");
      setDraftDescription("");
      setCreateOpen(false);
      await reload();
    } catch (cause) {
      setCreateError(
        cause instanceof Error ? cause.message : "Не удалось создать событие.",
      );
    } finally {
      setSavingEvent(false);
    }
  }

  return (
    <div className={`portal-calendar-page${isNewDesign ? " portal-calendar-page--new" : ""}`}>
      {isNewDesign ? <div className="portal-ticket-heading-new">
        <PortalTitle>Мой календарь</PortalTitle>
        <nav className="portal-ticket-breadcrumb" aria-label="Навигационная цепочка">
          <PortalLink href="/client">Главная</PortalLink>
          <span aria-hidden="true">/</span><span aria-current="page">Мой календарь</span>
        </nav>
      </div> : <PortalTitle>Мой календарь</PortalTitle>}
      <div className="portal-calendar-controls">
        <button className="secondary-button" onClick={showToday}>
          Сегодня
        </button>
        <label className="portal-calendar-date-control">
          <span>{selectedDateText}</span>
          <input
            type="date"
            aria-label="Дата календаря"
            value={selected}
            onChange={(event) => showDate(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="primary-button portal-calendar-create"
          onClick={() => setCreateOpen(true)}
        >
          Создать событие
        </button>
        {isNewDesign && <span className="portal-calendar-date-badge">{selectedDateText}</span>}
      </div>
      <div className="portal-calendar">
        <section>
          <div className="portal-calendar-grid">
            {["пн", "вт", "ср", "чт", "пт", "сб", "вс"].map((day, index) => (
              <div
                className={`portal-calendar-weekday ${index > 4 ? "is-weekend" : ""}`}
                key={day}
              >
                {day}
              </div>
            ))}
            {days.map((day) => {
              const key = localDate(day);
              const dayEvents =
                monthCalendar?.events.filter((event) => event.date === key) ??
                [];
              const outsideMonth = day.getMonth() !== monthNumber - 1;
              return (
                <button
                  key={key}
                  className={`portal-calendar-day ${outsideMonth ? "is-outside" : ""} ${[0, 6].includes(day.getDay()) ? "is-weekend" : ""} ${selected === key ? "is-selected" : ""}`}
                  aria-label={`${day.toLocaleDateString("ru-RU")}, событий: ${dayEvents.length}`}
                  aria-pressed={selected === key}
                  disabled={outsideMonth}
                  onClick={() => setSelected(key)}
                >
                  <span>{day.getDate()}</span>
                  <div>
                    {dayEvents.slice(0, 4).map((event) => (
                      <span
                        key={event.id}
                        title={event.title}
                        aria-hidden="true"
                        className={`portal-calendar-marker ${event.completed ? "is-completed" : ""} ${event.important ? "is-important" : ""}`}
                      >
                        {event.important ? "!" : ""}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
        <section className="portal-calendar-events">
          <header className="portal-calendar-selected">
            <div>
              <strong>{selectedDateText}</strong>
              <small>
                Календарных дней · {monthCalendar?.summary.countDays ?? "—"}
                <span>
                  Рабочих дней · {monthCalendar?.summary.countWorkdays ?? "—"}
                </span>
                <span>
                  Праздничных дней ·{" "}
                  {monthCalendar?.summary.countHolidays ?? "—"}
                </span>
              </small>
            </div>
            {!isNewDesign && <span className="portal-calendar-date-badge">{selectedDateText}</span>}
          </header>
          {!isNewDesign && <hr />}
          {loading && <p role="status">Загрузка календаря…</p>}
          <div className="portal-calendar-event-list">
            {events.length
              ? events.map((event) => {
                  const canComplete = ownEventIds.has(event.id);
                  const ticketId = isNewDesign && data?.tickets.some((ticket) => ticket.id === event.ticketId)
                    ? event.ticketId
                    : undefined;
                  return (
                    <label key={event.id}>
                      <input
                        type="checkbox"
                        checked={event.completed}
                        disabled={!canComplete}
                        onChange={(change) =>
                          complete(event, change.target.checked)
                        }
                      />
                      <span>
                        {event.title}
                        {ticketId && (
                          <>
                            {" (Событие по "}
                            <PortalLink className="portal-accent-link" href={`/client/ticket?id=${encodeURIComponent(ticketId)}`}>
                              заявке {ticketId}
                            </PortalLink>
                            { ")" }
                          </>
                        )}
                      </span>
                    </label>
                  );
                })
              : !loading && !loadError && (
                  <p className="portal-empty">На этот день событий нет.</p>
                )}
          </div>
          {!loading && loadError && (
            <div className="portal-error" role="alert">
              <p>{loadError}</p>
              <button type="button" className="secondary-button" onClick={() => {
                setLoadedMonth(null);
                setLoadAttempt((attempt) => attempt + 1);
              }}>Повторить загрузку календаря</button>
            </div>
          )}
          {error && (
            <p role="alert" className="portal-error">
              {error}
            </p>
          )}
        </section>
      </div>
      <PortalDialog
        open={createOpen}
        title="Добавить событие"
        onClose={() => {
          if (!savingEvent) {
            setCreateError("");
            setCreateOpen(false);
          }
        }}
        className="portal-create-event-dialog"
      >
        <form onSubmit={createEvent}>
          <label>
            Заголовок
            <input
              autoFocus
              required
              maxLength={500}
              value={draftTitle}
              onChange={(event) => setDraftTitle(event.target.value)}
            />
          </label>
          <label>
            Описание
            <textarea
              maxLength={10_000}
              value={draftDescription}
              onChange={(event) => setDraftDescription(event.target.value)}
            />
          </label>
          <label>
            Дата события
            <input
              type="date"
              required
              value={selected}
              onChange={(event) => showDate(event.target.value)}
            />
          </label>
          {createError && (
            <p role="alert" className="portal-error">
              {createError}
            </p>
          )}
          <footer>
            <button
              type="button"
              className="secondary-button"
              disabled={savingEvent}
              onClick={() => {
                setCreateError("");
                setCreateOpen(false);
              }}
            >
              Отмена
            </button>
            <button
              type="submit"
              className="primary-button"
              disabled={savingEvent}
            >
              {savingEvent ? "Сохранение…" : "Сохранить"}
            </button>
          </footer>
        </form>
      </PortalDialog>
    </div>
  );
}

export function ClientCalendarPage() {
  return (
    <PortalState>
      <Calendar />
    </PortalState>
  );
}

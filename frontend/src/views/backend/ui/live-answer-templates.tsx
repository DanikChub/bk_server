"use client";

import { useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { PageHeading } from "@/shared/ui/page-heading/page-heading";
import { nestBackend, useApi } from "./live-staff";
import { RichTextEditor } from "./rich-text-editor";
import { answerTemplatePreview } from "../model/answer-template-preview";
import "./live-answer-templates.css";

type TemplateRow = {
  Id?: string;
  Title?: string | null;
  Description?: string | null;
  IsActive?: boolean;
  CreationTime?: string;
};
type ListResult = { items: TemplateRow[]; totalCount: number };
type Session = { permissions: string[] };
const PAGE_SIZES = [10, 25, 50, 75, 100];

export function LiveAnswerTemplates() {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "active" | "inactive">("all");
  const [editing, setEditing] = useState<TemplateRow | null>(null);
  const [notice, setNotice] = useState("");
  const params = new URLSearchParams({
    skipCount: String(page * pageSize),
    maxResultCount: String(pageSize),
    sorting: "Title asc",
    filter,
  });
  if (search) params.set("search", search);
  const { data, error, reload } = useApi<ListResult>(
    `answer-templates?${params.toString()}`,
    "nest",
  );
  const { data: session } = useApi<Session>("me");
  const grants = new Set(session?.permissions ?? []);
  const canCreate = grants.has("AnswerTemplate.Create");
  const canEdit = grants.has("AnswerTemplate.Edit");
  const canDelete = grants.has("AnswerTemplate.Delete");
  const exportParams = new URLSearchParams({ filter, search });

  function runSearch(event: FormEvent) {
    event.preventDefault();
    setPage(0);
    setSearch(searchText.trim());
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get("Title") ?? "").trim();
    const description = String(form.get("Description") ?? "");
    const parsed = new DOMParser().parseFromString(description, "text/html");
    if (
      !title ||
      (!parsed.body.textContent?.trim() && !parsed.body.querySelector("img"))
    ) {
      setNotice("Заполните название и текст шаблона.");
      return;
    }
    try {
      const body = {
        Title: title,
        Description: description,
        IsActive: form.get("IsActive") === "on",
      };
      await nestBackend(
        `answer-templates${editing?.Id ? `/${editing.Id}` : ""}`,
        editing?.Id ? "PUT" : "POST",
        body,
      );
      setEditing(null);
      setNotice("Шаблон сохранён.");
      reload();
    } catch (saveError) {
      setNotice(
        saveError instanceof Error
          ? saveError.message
          : "Не удалось сохранить шаблон.",
      );
    }
  }

  async function remove(row: TemplateRow) {
    if (!window.confirm(`Удалить шаблон «${row.Title ?? ""}»?`)) return;
    try {
      await nestBackend(`answer-templates/${row.Id}`, "DELETE");
      setNotice("Шаблон удалён.");
      reload();
    } catch (removeError) {
      setNotice(
        removeError instanceof Error
          ? removeError.message
          : "Не удалось удалить шаблон.",
      );
    }
  }

  const count = data?.totalCount ?? 0;
  const pageCount = Math.max(1, Math.ceil(count / pageSize));
  return (
    <div className="live-answer-templates">
      <PageHeading
        title="Шаблоны ответов"
        breadcrumbs={[
          { label: "Администрирование" },
          { label: "Шаблоны ответов" },
        ]}
      />
      <section className="panel answer-template-panel">
        <div className="answer-template-toolbar">
          <div className="answer-template-actions">
            <a
              className="answer-template-excel"
              href={`/api/nest/answer-templates/export?${exportParams}`}
            >
              <span
                className="answer-template-icon answer-template-icon-excel"
                aria-hidden="true"
              />
              Открыть в Excel
            </a>
            {canCreate && (
              <button
                className="primary-button"
                onClick={() => setEditing({ IsActive: true })}
              >
                Добавить шаблон
              </button>
            )}
          </div>
          <div className="answer-template-search-tools">
            <div className="answer-template-filter-wrap">
              <button
                className="answer-template-filter"
                aria-label="Фильтр по статусу"
                aria-expanded={filterOpen}
                onClick={() => setFilterOpen((value) => !value)}
              >
                <span
                  className="answer-template-icon answer-template-icon-filter"
                  aria-hidden="true"
                />
              </button>
              {filterOpen && (
                <div
                  className="answer-template-filter-menu"
                  role="group"
                  aria-label="Статус шаблонов"
                >
                  {(
                    [
                      ["all", "Все статусы"],
                      ["active", "Активные"],
                      ["inactive", "Неактивные"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      aria-pressed={filter === value}
                      onClick={() => {
                        setFilter(value);
                        setPage(0);
                        setFilterOpen(false);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <form className="answer-template-search" onSubmit={runSearch}>
              <label>
                <span
                  className="answer-template-icon answer-template-icon-search"
                  aria-hidden="true"
                />
                <input
                  aria-label="Поиск шаблонов"
                  placeholder="Поиск"
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                />
              </label>
              <button type="submit">Найти</button>
            </form>
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="answer-template-table-scroll">
          <table className="answer-template-table">
            <colgroup>
              <col className="status-col" />
              <col className="title-col" />
              <col className="description-col" />
              <col className="date-col" />
              <col className="edit-col" />
            </colgroup>
            <thead>
              <tr>
                <th>Статус</th>
                <th>Название шаблона</th>
                <th>Текст ответа</th>
                <th>Дата создания</th>
                <th aria-label="Редактировать" />
              </tr>
            </thead>
            <tbody>
              {data?.items.map((row) => (
                <tr key={row.Id ?? row.Title}>
                  <td>
                    <span
                      className={`answer-template-status ${row.IsActive === false ? "is-inactive" : "is-active"}`}
                      role="img"
                      aria-label={
                        row.IsActive === false ? "Неактивен" : "Активен"
                      }
                      title={row.IsActive === false ? "Неактивен" : "Активен"}
                    />
                  </td>
                  <td title={row.Title ?? ""}>{row.Title ?? ""}</td>
                  <td
                    className="answer-template-description"
                    title={answerTemplatePreview(row.Description)}
                  >
                    {answerTemplatePreview(row.Description)}
                  </td>
                  <td>
                    {row.CreationTime
                      ? new Date(row.CreationTime).toLocaleDateString("ru-RU", {
                          timeZone: "Europe/Moscow",
                        })
                      : "—"}
                  </td>
                  <td className="answer-template-action-cell">
                    <div className="answer-template-row-actions">
                      {canEdit && (
                        <button
                          className="answer-template-row-action"
                          aria-label={`Изменить ${row.Title ?? "шаблон"}`}
                          onClick={() => setEditing(row)}
                        >
                          <span
                            className="answer-template-icon answer-template-icon-edit"
                            aria-hidden="true"
                          />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          className={`answer-template-delete-action ${canEdit ? "" : "is-always-visible"}`}
                          aria-label={`Удалить ${row.Title ?? "шаблон"}`}
                          title="Удалить"
                          onClick={() => void remove(row)}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data && !data.items.length && (
            <p className="answer-template-empty">
              Шаблонов по этому запросу нет.
            </p>
          )}
        </div>
        <footer className="answer-template-footer">
          <label>
            Показать{" "}
            <select
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setPage(0);
              }}
              aria-label="Количество записей на странице"
            >
              {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
            </select>{" "}
            записей
          </label>
          <nav
            aria-label="Страницы шаблонов"
            className="answer-template-pagination"
          >
            <button
              aria-label="Первая страница"
              disabled={page === 0}
              onClick={() => setPage(0)}
            >
              «
            </button>
            <button
              aria-label="Предыдущая страница"
              disabled={page === 0}
              onClick={() => setPage((value) => Math.max(0, value - 1))}
            >
              ‹
            </button>
            {Array.from({ length: Math.min(pageCount, 5) }, (_, index) => {
              const start = Math.min(
                Math.max(0, page - 2),
                pageCount - Math.min(pageCount, 5),
              );
              const itemPage = start + index;
              return (
                <button
                  key={itemPage}
                  aria-current={page === itemPage ? "page" : undefined}
                  onClick={() => setPage(itemPage)}
                >
                  {itemPage + 1}
                </button>
              );
            })}
            <button
              aria-label="Следующая страница"
              disabled={page + 1 >= pageCount}
              onClick={() =>
                setPage((value) => Math.min(pageCount - 1, value + 1))
              }
            >
              ›
            </button>
            <button
              aria-label="Последняя страница"
              disabled={page + 1 >= pageCount}
              onClick={() => setPage(pageCount - 1)}
            >
              »
            </button>
          </nav>
        </footer>
        <p role="status" className="answer-template-notice">
          {notice}
        </p>
      </section>
      {editing && (
        <div
          className="answer-template-dialog-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setEditing(null);
          }}
        >
          <section
            className="answer-template-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="answer-template-dialog-title"
          >
            <h2 id="answer-template-dialog-title">
              {editing.Id ? "Редактировать шаблон" : "Добавить шаблон"}
            </h2>
            <form onSubmit={save}>
              <label>
                Название
                <input
                  name="Title"
                  defaultValue={editing.Title ?? ""}
                  required
                />
              </label>
              <label>
                Текст ответа
                <input
                  type="hidden"
                  name="Description"
                  value={String(editing.Description ?? "")}
                />
                <RichTextEditor
                  initialValue={String(editing.Description ?? "")}
                  toolbarVariant="summernote"
                  onChange={(value) =>
                    setEditing((current) =>
                      current ? { ...current, Description: value } : current,
                    )
                  }
                />
              </label>
              <label className="answer-template-active-toggle">
                <input
                  type="checkbox"
                  name="IsActive"
                  defaultChecked={editing.IsActive !== false}
                />{" "}
                Активный шаблон
              </label>
              <div className="answer-template-dialog-actions">
                <button className="primary-button" type="submit">
                  Сохранить
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => setEditing(null)}
                >
                  Отмена
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { backend } from "@/entities/client-portal/api/http-repository";
import { PageHeading } from "@/shared/ui/page-heading/page-heading";
import { nestBackend, useApi } from "./live-staff";
import { RichTextEditor } from "./rich-text-editor";

type Row = Record<string, unknown>;
type Catalog = {
  title: string;
  permission: string;
  fields: readonly (readonly [string, string])[];
  requiredFields?: readonly string[];
  maxLengths?: Record<string, number>;
};

const catalogs: Record<string, Catalog> = {
  "answer-templates": {
    title: "Шаблоны ответов",
    permission: "AnswerTemplate",
    requiredFields: ["Title", "Description"],
    fields: [
      ["Title", "Название"],
      ["Description", "Текст"],
    ],
  },
  "ticket-sections": {
    title: "Разделы заявок",
    permission: "TicketSection",
    requiredFields: ["Name"],
    fields: [["Name", "Название"]],
  },
  "service-packages": {
    title: "Пакеты услуг",
    permission: "ContractStatus",
    fields: [
      ["Name", "Название"],
      ["Style", "Стиль"],
    ],
  },
  "contract-statuses": {
    title: "Статусы договоров",
    permission: "ContractStatus",
    requiredFields: ["Title", "Code"],
    maxLengths: { Title: 20, Code: 20 },
    fields: [
      ["Title", "Название"],
      ["Code", "Код"],
    ],
  },
  tags: {
    title: "Теги",
    permission: "Ticket",
    fields: [["Name", "Название"]],
  },
};

export function LiveCatalog({ catalog }: { catalog: keyof typeof catalogs }) {
  const config = catalogs[catalog];
  const isServicePackageCatalog = catalog === "service-packages";
  const isTicketSectionCatalog = catalog === "ticket-sections";
  const isAnswerTemplateCatalog = catalog === "answer-templates";
  const isContractStatusCatalog = catalog === "contract-statuses";
  const usesNestCatalog =
    isServicePackageCatalog || isTicketSectionCatalog || isContractStatusCatalog;
  const path = isServicePackageCatalog
    ? "service-packages"
    : isTicketSectionCatalog
      ? "ticket-sections"
      : isContractStatusCatalog
        ? "contract-statuses"
      : `catalogs/${catalog}`;
  const [page, setPage] = useState(0);
  const sectionPageSize = 10;
  const listPath = isTicketSectionCatalog
    ? `${path}/management?skipCount=${page * sectionPageSize}&maxResultCount=${sectionPageSize}&sorting=Name%20asc`
    : isContractStatusCatalog
      ? `${path}?skipCount=${page * sectionPageSize}&maxResultCount=${sectionPageSize}&sorting=Title%20asc`
    : isServicePackageCatalog
      ? `${path}?skipCount=0&maxResultCount=100`
      : isAnswerTemplateCatalog
        ? `${path}?skipCount=${page * sectionPageSize}&maxResultCount=${sectionPageSize}&sorting=Title%20asc`
        : path;
  const { data, error, reload } = useApi<{ items: Row[]; totalCount: number }>(
    listPath,
    usesNestCatalog ? "nest" : "legacy",
  );
  const { data: session } = useApi<{ permissions: string[] }>("me");
  const [editing, setEditing] = useState<Row | null>(null);
  const [notice, setNotice] = useState("");
  const fieldValue = (row: Row, field: string) =>
    row[usesNestCatalog ? field[0].toLowerCase() + field.slice(1) : field];
  const permissionSet = new Set(session?.permissions ?? []);
  const canCreate = permissionSet.has(`${config.permission}.Create`);
  const canEdit = permissionSet.has(`${config.permission}.Edit`);
  const canDelete = permissionSet.has(`${config.permission}.Delete`);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const missingRequiredField = (config.requiredFields ?? []).some((field) => {
      const value = String(form.get(field) ?? "");
      if (field === "Description" && isAnswerTemplateCatalog) {
        const document = new DOMParser().parseFromString(value, "text/html");
        return (
          !document.body.textContent?.trim() &&
          !document.body.querySelector("img")
        );
      }
      return value.trim() === "";
    });
    if (missingRequiredField) {
      setNotice("Заполните обязательные поля.");
      return;
    }
    const values = Object.fromEntries(
      config.fields.map(([field]) => [field, form.get(field)]),
    );
    try {
      if (usesNestCatalog) {
        const nestValues = isServicePackageCatalog
          ? { name: values.Name, style: values.Style }
          : isContractStatusCatalog
            ? { title: values.Title, code: values.Code }
            : { name: values.Name };
        const editingId = editing?.id ?? editing?.Id;
        await nestBackend(
          path + (editingId ? `/${editingId}` : ""),
          editingId ? "PUT" : "POST",
          nestValues,
        );
      } else {
        await backend(
          path + (editing?.Id ? `/${editing.Id}` : ""),
          editing?.Id ? "PATCH" : "POST",
          values,
        );
      }
      setEditing(null);
      setNotice("Сохранено");
      reload();
    } catch (saveError) {
      setNotice(
        saveError instanceof Error
          ? saveError.message
          : "Не удалось сохранить запись.",
      );
    }
  }

  async function remove(row: Row) {
    const title = String(fieldValue(row, config.fields[0][0]) ?? "");
    if (!window.confirm(`Удалить «${title}»?`)) return;
    try {
      if (usesNestCatalog) {
        await nestBackend(`${path}/${row.id ?? row.Id}`, "DELETE");
      } else {
        await backend(`${path}/${row.Id}`, "DELETE");
      }
      setNotice("Удалено");
      reload();
    } catch (deleteError) {
      setNotice(
        deleteError instanceof Error
          ? deleteError.message
          : "Не удалось удалить запись.",
      );
    }
  }

  return (
    <div>
      <PageHeading
        title={config.title}
        breadcrumbs={[{ label: "Администрирование" }, { label: config.title }]}
      />
      <section className="panel">
        {error && <p role="alert">{error}</p>}
        {canCreate && (
          <button className="primary-button" onClick={() => setEditing({})}>
            Добавить
          </button>
        )}
        {editing && (
          <form key={String(editing.Id ?? editing.id ?? "new")} onSubmit={save}>
            {config.fields.map(([field, label]) => (
              <label key={field}>
                {label}
                {field === "Description" ? (
                  isAnswerTemplateCatalog ? (
                    <>
                      <input
                        type="hidden"
                        name={field}
                        value={String(fieldValue(editing, field) ?? "")}
                      />
                      <RichTextEditor
                        key={String(editing.Id ?? editing.id ?? "new")}
                        initialValue={String(fieldValue(editing, field) ?? "")}
                        onChange={(value) =>
                          setEditing((current) =>
                            current
                              ? { ...current, Description: value }
                              : current,
                          )
                        }
                      />
                    </>
                  ) : (
                    <textarea
                      name={field}
                      defaultValue={String(fieldValue(editing, field) ?? "")}
                      rows={6}
                      required={config.requiredFields?.includes(field)}
                    />
                  )
                ) : (
                  <input
                    name={field}
                    defaultValue={String(fieldValue(editing, field) ?? "")}
                    required={config.requiredFields?.includes(field)}
                    maxLength={config.maxLengths?.[field]}
                  />
                )}
              </label>
            ))}
            <button className="primary-button">Сохранить</button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setEditing(null)}
            >
              Отмена
            </button>
          </form>
        )}
        <table className="data-table">
          <thead>
            <tr>
              {config.fields.map(([field, title]) => (
                <th key={field}>{title}</th>
              ))}
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((row) => (
              <tr key={String(row.Id ?? row.id)}>
                {config.fields.map(([field]) => (
                  <td key={field}>{String(fieldValue(row, field) ?? "")}</td>
                ))}
                <td>
                  {canEdit && (
                    <button
                      className="secondary-button"
                      onClick={() => setEditing(row)}
                    >
                      Изменить
                    </button>
                  )}
                  {canDelete && (
                    <button
                      className="secondary-button"
                      onClick={() => void remove(row)}
                    >
                      Удалить
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {(isTicketSectionCatalog || isAnswerTemplateCatalog || isContractStatusCatalog) && data && (
          <div className="table-footer">
            <button
              disabled={!page}
              onClick={() => setPage((value) => value - 1)}
            >
              Назад
            </button>
            <span>Страница {page + 1}</span>
            <button
              disabled={(page + 1) * sectionPageSize >= data.totalCount}
              onClick={() => setPage((value) => value + 1)}
            >
              Далее
            </button>
          </div>
        )}
        {data && !data.items.length && <p>Записей пока нет.</p>}
        <p role="status">{notice}</p>
      </section>
    </div>
  );
}

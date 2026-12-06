"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  nestBackend,
  nestBackendForm,
  useApi,
} from "@/views/backend/ui/live-staff";
import { PageHeading } from "@/shared/ui/page-heading/page-heading";

type Story = {
  Id: string;
  CoverImageUrl: string | null;
  OrderIndex: number;
  GroupName: string;
  Name: string;
  Status: number;
  CreationTime: string;
};
type Slide = {
  Id: string;
  StoryId: string;
  ImageUrl: string | null;
  OrderIndex: number;
  CreationTime: string;
};
type Page<T> = { items: T[]; totalCount: number };
const stamp = (x: string) =>
  new Date(x).toLocaleString("ru-RU", {
    dateStyle: "short",
    timeStyle: "short",
  });
function usePermission() {
  const { data } = useApi<{
    permissions: string[];
    roles: string[];
    tenantId: string | null;
  }>("me");
  const admin = Boolean(data?.roles.includes("admin") && !data.tenantId);
  return (p: string) =>
    admin ||
    Boolean(
      data?.permissions.includes("StoriesManagement") &&
      data.permissions.includes(`StoriesManagement.${p}`),
    );
}
function ImageUpload({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <label className="story-image-upload">
      {label}
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="URL изображения"
      />
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setBusy(true);
          setError("");
          try {
            const body = new FormData();
            body.append("file", file);
            const result = await nestBackendForm<{ url: string }>(
              "assets/stories",
              body,
            );
            onChange(result.url);
          } catch (err) {
            setError(
              err instanceof Error ? err.message : "Загрузка не удалась",
            );
          } finally {
            setBusy(false);
            e.currentTarget.value = "";
          }
        }}
      />
      {busy && <small>Загружаем…</small>}
      {error && <small role="alert">{error}</small>}
      {value && <img src={value} alt="Предпросмотр" />}
    </label>
  );
}
function StoryDialog({
  story,
  onClose,
  onSaved,
}: {
  story?: Story;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [cover, setCover] = useState(story?.CoverImageUrl ?? "");
  return (
    <div className="story-dialog-backdrop">
      <form
        className="story-dialog panel"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          const form = new FormData(e.currentTarget);
          const body = {
            CoverImageUrl: cover,
            GroupName: String(form.get("group")),
            Name: String(form.get("name")),
            OrderIndex: Number(form.get("order")),
            Status: Number(form.get("status")),
          };
          try {
            await nestBackend(
              story ? `stories/${story.Id}` : "stories",
              story ? "PATCH" : "POST",
              body,
            );
            onSaved();
            onClose();
          } catch (err) {
            setError(
              err instanceof Error ? err.message : "Не удалось сохранить",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2>{story ? "Редактировать историю" : "Новая история"}</h2>
        <label>
          Группа
          <select
            name="group"
            defaultValue={story?.GroupName ?? "News"}
            required
          >
            <option value="News">Новости</option>
            <option value="Services">Услуги</option>
          </select>
        </label>
        <label>
          Название
          <input
            name="name"
            defaultValue={story?.Name ?? ""}
            required
            maxLength={256}
          />
        </label>
        <ImageUpload label="Обложка" value={cover} onChange={setCover} />
        <label>
          Порядок
          <input
            name="order"
            type="number"
            defaultValue={story?.OrderIndex ?? 1}
            required
          />
        </label>
        <label>
          Статус
          <select name="status" defaultValue={story?.Status ?? 0}>
            <option value="1">Активная</option>
            <option value="0">Архив</option>
          </select>
        </label>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" className="secondary-button" onClick={onClose}>
            Отмена
          </button>
          <button className="primary-button" disabled={busy}>
            {busy ? "Сохраняем…" : "Сохранить"}
          </button>
        </footer>
      </form>
    </div>
  );
}
function SlideDialog({
  storyId,
  slide,
  onClose,
  onSaved,
}: {
  storyId: string;
  slide?: Slide;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [image, setImage] = useState(slide?.ImageUrl ?? "");
  return (
    <div className="story-dialog-backdrop">
      <form
        className="story-dialog panel"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          const form = new FormData(e.currentTarget);
          try {
            await nestBackend(
              slide
                ? `stories/${storyId}/slides/${slide.Id}`
                : `stories/${storyId}/slides`,
              slide ? "PATCH" : "POST",
              { ImageUrl: image, OrderIndex: Number(form.get("order")) },
            );
            onSaved();
            onClose();
          } catch (err) {
            setError(
              err instanceof Error ? err.message : "Не удалось сохранить",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2>{slide ? "Редактировать слайд" : "Новый слайд"}</h2>
        <ImageUpload label="Изображение" value={image} onChange={setImage} />
        <label>
          Порядок
          <input
            name="order"
            type="number"
            defaultValue={slide?.OrderIndex ?? 1}
            required
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" className="secondary-button" onClick={onClose}>
            Отмена
          </button>
          <button className="primary-button" disabled={busy}>
            {busy ? "Сохраняем…" : "Сохранить"}
          </button>
        </footer>
      </form>
    </div>
  );
}
export function StoriesManager() {
  const [page, setPage] = useState(0),
    [dialog, setDialog] = useState<Story | false | undefined>(undefined),
    [message, setMessage] = useState("");
  const allowed = usePermission(),
    canCreate = allowed("Create"),
    canEdit = allowed("Edit"),
    canDelete = allowed("Delete");
  const { data, error, reload } = useApi<Page<Story>>(
    `stories/management?skipCount=${page * 10}&maxResultCount=10&Sorting=groupName%20asc`,
    "nest",
  );
  async function remove(story: Story) {
    if (!window.confirm(`Удалить историю «${story.GroupName}» и её слайды?`))
      return;
    try {
      await nestBackend(`stories/${story.Id}`, "DELETE");
      setMessage("История удалена");
      reload();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Не удалось удалить");
    }
  }
  return (
    <div>
      <PageHeading
        title="Истории"
        breadcrumbs={[{ label: "Истории" }]}
        actions={
          canCreate ? (
            <button className="primary-button" onClick={() => setDialog(false)}>
              ＋ Новая история
            </button>
          ) : undefined
        }
      />
      <section className="panel">
        {message && <p role="status">{message}</p>}
        {error ? (
          <p role="alert">{error}</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Действия</th>
                  <th>Группа</th>
                  <th>Название</th>
                  <th>Создана</th>
                  <th>Статус</th>
                  <th>Порядок</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((s) => (
                  <tr key={s.Id}>
                    <td>
                      <div className="story-actions">
                        <Link
                          className="secondary-button"
                          href={`/stories/${s.Id}/slides`}
                        >
                          Слайды
                        </Link>
                        {canEdit && (
                          <button
                            className="secondary-button"
                            onClick={() => setDialog(s)}
                          >
                            Изменить
                          </button>
                        )}
                        {canDelete && (
                          <button
                            className="secondary-button"
                            onClick={() => void remove(s)}
                          >
                            Удалить
                          </button>
                        )}
                      </div>
                    </td>
                    <td>{s.GroupName}</td>
                    <td>{s.Name}</td>
                    <td>{stamp(s.CreationTime)}</td>
                    <td>{s.Status === 1 ? "Активная" : "Архив"}</td>
                    <td>{s.OrderIndex}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && !data.items.length && <p>Истории не найдены.</p>}
        <div className="table-footer">
          <button disabled={!page} onClick={() => setPage((p) => p - 1)}>
            Назад
          </button>
          <span>
            {data ? `${data.totalCount} историй` : "Загрузка…"} · страница{" "}
            {page + 1}
          </span>
          <button
            disabled={!data || (page + 1) * 10 >= data.totalCount}
            onClick={() => setPage((p) => p + 1)}
          >
            Далее
          </button>
        </div>
      </section>
      {dialog !== undefined && (
        <StoryDialog
          story={dialog || undefined}
          onClose={() => setDialog(undefined)}
          onSaved={() => {
            setMessage("История сохранена");
            reload();
          }}
        />
      )}
    </div>
  );
}
export function StorySlidesManager({ storyId }: { storyId: string }) {
  const router = useRouter();
  const pageSize = 10;
  const [page, setPage] = useState(0);
  const [dialog, setDialog] = useState<Slide | false | undefined>(undefined);
  const [message, setMessage] = useState("");
  const allowed = usePermission();
  const canCreate = allowed("Create");
  const canEdit = allowed("Edit");
  const canDelete = allowed("Delete");
  const story = useApi<Story>(`stories/${storyId}`, "nest");
  const query = new URLSearchParams({
    skipCount: String(page * pageSize),
    maxResultCount: String(pageSize),
    sorting: "imageUrl asc",
  });
  const { data, error, reload } = useApi<Page<Slide>>(
    `stories/management/${storyId}/sliders?${query.toString()}`,
    "nest",
  );

  async function remove(slide: Slide) {
    if (!window.confirm(`Удалить слайд «${slide.ImageUrl}»?`)) return;
    try {
      await nestBackend(`stories/${storyId}/slides/${slide.Id}`, "DELETE");
      setMessage("Слайд удалён");
      if (page > 0 && data?.items.length === 1) setPage((value) => value - 1);
      else reload();
    } catch (reason) {
      setMessage(
        reason instanceof Error ? reason.message : "Не удалось удалить слайд",
      );
    }
  }

  return (
    <div>
      <PageHeading
        title="Слайды истории"
        breadcrumbs={[
          { label: "Истории", href: "/stories" },
          { label: story.data?.Name ?? "Загрузка…" },
        ]}
        actions={
          <>
            <button
              className="secondary-button"
              onClick={() => router.push("/stories")}
            >
              К списку
            </button>
            {canCreate && (
              <button
                className="primary-button"
                onClick={() => setDialog(false)}
              >
                ＋ Новый слайд
              </button>
            )}
          </>
        }
      />
      <section className="panel">
        {message && <p role="status">{message}</p>}
        {error ? (
          <p role="alert">{error}</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Действия</th>
                  <th>Изображение</th>
                  <th>Порядок</th>
                  <th>Создан</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((slide) => (
                  <tr key={slide.Id}>
                    <td>
                      <div className="story-actions">
                        {canEdit && (
                          <button
                            className="secondary-button"
                            onClick={() => setDialog(slide)}
                          >
                            Изменить
                          </button>
                        )}
                        {canDelete && (
                          <button
                            className="secondary-button"
                            onClick={() => void remove(slide)}
                          >
                            Удалить
                          </button>
                        )}
                      </div>
                    </td>
                    <td>
                      {slide.ImageUrl ? (
                        <a
                          href={slide.ImageUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {slide.ImageUrl}
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{slide.OrderIndex}</td>
                    <td>{stamp(slide.CreationTime)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && !data.items.length && <p>Слайды не добавлены.</p>}
        <div className="table-footer">
          <button
            disabled={!page}
            onClick={() => setPage((value) => value - 1)}
          >
            Назад
          </button>
          <span>
            {data ? `${data.totalCount} слайдов` : "Загрузка…"} · страница{" "}
            {page + 1}
          </span>
          <button
            disabled={!data || (page + 1) * pageSize >= data.totalCount}
            onClick={() => setPage((value) => value + 1)}
          >
            Далее
          </button>
        </div>
      </section>
      {dialog !== undefined && (
        <SlideDialog
          storyId={storyId}
          slide={dialog || undefined}
          onClose={() => setDialog(undefined)}
          onSaved={() => {
            reload();
            setMessage("Слайд сохранён");
          }}
        />
      )}
    </div>
  );
}

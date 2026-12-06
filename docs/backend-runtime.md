# Новый сервер

Реализация: `frontend/src/server`. HTTP: Next.js Route Handlers в Node.js;
PostgreSQL через параметризованные запросы `pg`, описание 69 таблиц через Drizzle.
Схемой управляют SQL-миграции, включая существующие функции и триггеры.
React получает данные через `/api/v1`; секреты, SQL и S3 находятся на сервере.

## Локальный запуск

Из `frontend`:

```powershell
npm ci
# Настроить frontend/.env.local по корневому .env.example.
# DATABASE_URL должен указывать на PostgreSQL с уже перенесённой схемой.
npm run db:migrate
npm run db:bootstrap
npm run dev
```

В отдельном процессе из `frontend`: `npm run worker`.
Bootstrap создаёт статусы и роль администратора. Новый администратор создаётся
только при явном задании `BOOTSTRAP_ADMIN_USERNAME` и `BOOTSTRAP_ADMIN_PASSWORD`;
существующие пользователи и пароли не перезаписываются.
Не выполнять `database/init.sql` повторно поверх рабочей базы.

Для production: `npm run build`, затем `npm start` и отдельный worker.
Нужен HTTPS reverse proxy, `APP_URL` с точным публичным origin и резервное
копирование БД/хранилища. Для контейнеров подготовлен `compose.yaml`:

```powershell
# Заполнить корневой .env по .env.example, включая пароли и DATABASE_URL.
# Для уже существующей БД обновить runtime-таблицы старого Next API до запуска.
docker compose run --rm worker npm run db:migrate
docker compose up -d --build
docker compose run --rm worker npm run db:bootstrap
```

При первом запуске пустого volume PostgreSQL автоматически применяет исходную
схему и SQL-файлы `004`–`006`. Существующую базу не пересоздавать: для неё перед
`up` выполнить legacy `db:migrate`, как показано выше. Nest контейнеры запускаются
отдельно: `backend-migrate` проверяет legacy schema, применяет Prisma/backend
миграции и идемпотентно добавляет семь стандартных статусов заявок, затем
`backend` поднимает API и health check. Если базу впервые наполняют данными из
SQL Server, завершите `db:import-legacy -- --phase=all --execute` до запуска
compose: мигратор добавляет только отсутствующие по точному имени статусы и не
перезаписывает импортированные значения. Next.js вызывает его по
внутреннему адресу `http://backend:3002/api`; наружу опубликован только Next.js.
Внутри compose адреса БД и брокера — `postgres:5432` и `rabbitmq:5672`.
Интеграции Nest (S3, контентный API и производственный календарь) читают настройки
из того же корневого env-файла.

## Перенос в NestJS

Nest API живёт в `backend/` и использует общую PostgreSQL с legacy Next API.
Для локального запуска создать `backend/.env` по `backend/.env.example`, указать
подготовленную БД и выполнить:

```powershell
cd backend
npm ci
npm run db:migrate
npm run db:seed-ticket-statuses
npm run start:dev
```

Для legacy базы сначала выполните полный `db:import-legacy -- --phase=all
--execute`, затем seed. Эта команда добавляет только отсутствующие по точному
имени статусы, поэтому импортированные ID и настройки сохраняются.

Для отдельной локальной PostgreSQL-базы используйте
`backend/tools/local-postgres.ps1 start`. Скрипт применяет legacy baseline,
SQL runtime migrations `004`–`006` и backend Prisma migrations; при повторном
запуске runtime SQL безопасно накатывается повторно.

Compose собирает `backend/Dockerfile` в два варианта: production API и одноразовый
migrator с проверенной копией legacy catalog baseline. Мигратор выполняется при
каждом `docker compose up -d --build`; Prisma ledger пропускает уже применённые
миграции. Не запускать его вручную параллельно с deploy.

## Модули и маршруты

Все маршруты `/api/v1` требуют сессии. Права проверяются заново по текущим grants
БД, tenant и владению записью. Изменяющие запросы проверяют Origin; тела ограничены
по размеру, параметры сортировки выбираются из разрешённого списка.

| Маршрут | Возможности |
| --- | --- |
| `/api/auth/*` | Сессии, Identity V2/V3, блокировка, TOTP/email MFA, сброс пароля по одноразовой ссылке |
| `/api/v1/tickets` | Заявки, фильтры, пагинация, собственные черновики |
| `/tickets/:id/...` | Ответы, внутренние записи, статусы, исполнители, тип/раздел, лимиты, избранное, рейтинг, прочтение, теги, PDF |
| `/tickets/:id/files` | Вложения, скачивание отдельного файла и ZIP |
| `/tickets/:id/history/:historyId` | Редактирование и удаление записей |
| `/contracts` | Договоры, пакеты с отдельными датами, лимиты, статистика, теги |
| `/customers` | Организации, реквизиты, контакты, менеджеры, журнал, статистика, удаление связанных профилей и отзыв доступа |
| `/users`, `/employees`, `/roles` | Identity, профили, роли/grants, активность и пароли |
| `/catalogs/:name` | Разрешённые справочники и шаблоны ответов |
| `/events`, `/notifications` | События и персональные уведомления |
| `/stories`, `/assets/stories`, `/profile/avatar` | Истории, слайды и изображения |
| `/portal` | Составной кабинет клиента, профиль, события, запрос продления договора |
| `/reports/:kind` | XLSX заявок, договоров, организаций, профилей и статистики |
| `/content`, `/legacy-content`, `/external-resource` | Адаптеры контентных провайдеров и внешней авторизации |
| `/jobs` | Очередь и повтор выполнения задач для администратора |
| `/api/health`, `/api/ready` | Живость процесса и готовность базы |

Точные допустимые методы/поля находятся в route.ts и Zod-схемах соответствующего
модуля. Это новый контракт API, а не побайтовое воспроизведение автогенерируемого ABP API.
Старые `/custom-account/AuthorizeResource` и `/SignOff` имеют адаптеры.

## Файлы, транзакции, worker

Сохранены ключи объектов `host/{id}` и `tenants/{tenantId}/{id}`.
Загрузка проверяет доступ к заявке/сообщению. Multipart-команды с полем `data`
(JSON) и `files` объединяют создание заявки/ответа/продления и файлов в одну
транзакцию; при откате удаляются загруженные объекты без закоммиченных метаданных.
Скачивание потоковое, ZIP собирается на сервере. Лимит загрузки — 50 МБ.
Имена S3 bucket нормализуются по алгоритму старого `S3BlobNamingNormalizer`.
`S3_CREATE_CONTAINER_IF_NOT_EXISTS` по умолчанию включён, как в старом сервере;
при первой записи создаётся отсутствующий bucket.
Аватары сотрудников хранятся отдельно в `S3_EMPLOYEE_AVATAR_BUCKET`; для чтения
существующих файлов укажите имя старого контейнера `kv-avatar-emploees` (или его
значение из `S3:Containers:kv-avatar-emploees:Name`). Их ключ — GUID файла без
префикса, а worker удаляет заменённые аватары из этого же контейнера.

Для переноса аватаров из старого файлового режима используйте каталог
`<UploadedFilePath или каталог приложения>\LocalAvatarUploads` и выполните из
`backend` сначала просмотр, затем копирование:

```powershell
npm run db:migrate-local-employee-avatars -- --source-dir="D:\old-server\LocalAvatarUploads"
npm run db:migrate-local-employee-avatars -- --source-dir="D:\old-server\LocalAvatarUploads" --execute
```

Команда выбирает GUID-файлы, на которые ссылаются `EmployeeProfiles`, и сохраняет
их в `S3_EMPLOYEE_AVATAR_BUCKET` под теми же корневыми GUID-ключами. Существующие
объекты пропускаются только при совпадении размера; объекты с другим размером не
перезаписываются. Для выполнения нужны доступы к целевой PostgreSQL и S3; старый
сервер должен быть остановлен либо аватары не должны меняться во время копирования.
`missingLocal`, `missingMetadata`, `conflicts` и `failed` требуют разбора до cutover.

Для полного переноса файлов из всех legacy filesystem-контейнеров используйте
унифицированную команду из каталога `backend`. Она сопоставляет файлы с текущими
ссылками PostgreSQL, копирует только GUID-объекты и сохраняет старый tenant
scope: публичные файлы и root-ticket attachments используют tenant автора
(`UploadedFiles.CreatorId`), а history attachments — tenant связанной заявки,
поскольку legacy staff upload явно переключал `CurrentTenant` на ticket tenant.
Story URLs `/api/content/stories/{guid}` относятся к host-контейнеру. Сначала выполните
dry-run (это режим по умолчанию), затем копирование:

```powershell
npm run db:migrate-local-server-blobs -- --source-root="D:\old-server"
npm run db:migrate-local-server-blobs -- --source-root="D:\old-server" --execute
```

Если старые прямые клиенты вызывали `UploadTicketHistoryAttachmentAsync` с
tenant ID, отличным от tenant заявки, приложите проверенный оператором scope
override. Старый API не сохранял переданный ID в `UploadedFiles`, поэтому такой
scope невозможно восстановить только запросом PostgreSQL. Формат файла:

```json
{
  "overrides": [
    {
      "id": "00000000-0000-0000-0000-000000000001",
      "container": "attachments",
      "tenantId": "00000000-0000-0000-0000-000000000002"
    }
  ]
}
```

Передайте файл и в dry-run, и при выполнении:

```powershell
npm run db:migrate-local-server-blobs -- --source-root="D:\old-server" --scope-overrides="D:\migration\blob-scopes.json"
npm run db:migrate-local-server-blobs -- --source-root="D:\old-server" --scope-overrides="D:\migration\blob-scopes.json" --execute
```

CLI печатает число override по контейнеру и tenant scope.
Override адресуется парой контейнер/ID, принимается только для существующей
ссылки PostgreSQL, отклоняет повторные записи и не снимает ошибки отсутствующих
метаданных. Для `stories` и `employee-avatar` допустим только `tenantId: null`.
Dry-run с этим файлом всё равно обязателен: проверьте число файлов по tenant
scope перед `--execute`.

Команда ожидает `LocalUploads`, `LocalTicketsUploads`, `LocalStoriesUploads` и
`LocalAvatarUploads` внутри `--source-root`, подключается к целевой PostgreSQL и
целевому S3. Для существующих объектов она сравнивает размер и байты, совпавшие
объекты пропускает, различающиеся не перезаписывает. Она возвращает ненулевой
код при отсутствующих локальных файлах/метаданных, неизвестном tenant scope,
конфликтах или ошибках; исходные каталоги не удаляются. Если `CreatorId` у
публичного файла/root-ticket attachment отсутствует или его Identity-пользователь
удалён, либо у history attachment отсутствует связанная заявка, scope исходного
S3 ключа из файловой системы восстановить нельзя: строку нужно разобрать вручную
до cutover; после подтверждения правильного scope укажите эту ссылку в override
файле. Employee-only команда выше сохранена для старых инсталляций и
переносит лишь аватары сотрудников.

Worker обрабатывает PostgreSQL outbox с блокировкой и повторными попытками,
пересчитывает активность организаций по расписанию, публикует события RabbitMQ,
при настроенной входящей очереди принимает события tenant с дедупликацией.
Неизвестные/некорректные сообщения сохраняются для разбора оператором.
Календарь кешируется в PostgreSQL; расписание использует Europe/Moscow по умолчанию.

OIDC provider обслуживает `/connect/*`; discovery включает RFC 8628 device
authorization. Дополнительные legacy/external applications задаются оператором
в `OIDC_ADDITIONAL_CLIENTS_JSON` как JSON-массив metadata клиентов. Для каждого
клиента укажите уникальные `client_id`, `redirect_uris` (обязательное поле
провайдера), явный непустой `grant_types` из поддержанных `authorization_code`,
`implicit` и `urn:ietf:params:oauth:grant-type:device_code`, а также остальные
поля `oidc-provider` (например, `token_endpoint_auth_method`, `client_secret`,
`scope`). Не помещайте секреты в репозиторий: задавайте JSON через secret store
или защищённую переменную окружения; после проверки callback URL и разрешённых
grant types перенесите/ротируйте секреты старых клиентов. Приложения из
`OpenIddictApplications` автоматически не импортируются: сначала составьте
реестр по исходной базе и конфигурациям хостов, затем явно заполните runtime
конфигурацию. Не добавляйте `password` grant: новый provider его не поддерживает.
Локальный HTTP-тест проходит выдачу device code, ввод user code, вход, consent и
обмен на токен для явно зарегистрированного device клиента.

## Проверки и границы готовности

```powershell
# Из корня, нужен установленный PostgreSQL 17:
.\database\tools\verify-backend.ps1 -Port 55445 -WithHttp
# Из frontend:
npm run typecheck
npm run lint
npm test
npm run build
```

Скрипт создаёт отдельный временный кластер, применяет исходную схему и новую
миграцию, выполняет интеграционные тесты и останавливает кластер. Не использует
рабочую БД. S3 в этих тестах заменён локальным HTTP-сервером.

Проверено 2026-11-15: production build, TypeScript, ESLint, 45 существующих
frontend-тестов и 19 backend-тестов прошли. Отдельная HTTP-проверка production
сервера прошла: вход, сессии, CSRF, валидация, tenant-права, скрытая история,
PDF и отзыв сессии при выходе. Повторное применение runtime SQL также проверено.

Перенос ещё нельзя называть полностью эквивалентным старому серверу:

- Реестр `legacy-operations.json` содержит 495 объявленных методов; индивидуальная
  сверка всех методов, Razor/JS и унаследованных ABP API ещё не завершена.
- Legacy SQL Server importer покрыт 14 фазами `db:import-legacy`; его полный проход
  на реальной исходной базе ещё не запускался и требует отдельной сверки результатов.
- OpenIddict/OAuth/OIDC endpoints теперь подключаются в Nest на `/connect/*`;
  discovery и JWKS публикуются, authorization code/legacy implicit flows
  зарегистрированы для `Server_Web` и `Server_PublicWeb`, code flow — для
  `Server_Swagger`. Состояние кодов и токенов хранится в PostgreSQL, вход
  проходит через общую Identity-проверку, а claims повторно проверяют актуальность
  пользователя. Перед production запуском нужно настроить постоянные
  `OIDC_ISSUER`, `OIDC_JWKS_JSON`, `OIDC_COOKIE_KEY` и два новых client secret из
  secret store; старые значения из appsettings намеренно не используются.
  Authorization Code + PKCE, обмен кода, UserInfo и replay rejection прошли как
  локальный HTTP test, так и через Nest с durable adapter на disposable PostgreSQL
  (93 unit + 48 integration). Production client configuration и реальные клиенты
  ещё не прогонялись. Нужны проверки audience/permissions parity,
  logout/revocation связки с закрытием Identity-сессий и совместимости старых
  клиентов с новым issuer. Внешний JWT-переход реализован отдельно; login поддерживает TOTP и email MFA
  через outbox. Сброс пароля по одноразовой ссылке реализован в NestJS; нужны
  production SMTP и публичный HTTPS `APP_URL`. Настройка/отключение 2FA,
  recovery-коды и подтверждение email/телефона ещё не реализованы.
  Для технических Identity email `@kv.system` требуется подтверждённая доставка
  email MFA на контактный адрес профиля.
- PDF имеет новое текстовое представление; точное старое печатное оформление
  и все административные интерфейсы ещё требуют сверки.
- Реальные S3, RabbitMQ, производственный календарь и контентные провайдеры
  требуют проверки с конфигурацией установки. Секреты из исходников не копировались.
- Восстановление старого обратимо зашифрованного пароля требует явно заданных
  параметров ABP encryption. Новое хранение обратимых паролей по умолчанию выключено.
- Production переключение и миграция рабочих данных этим изменением не выполнены.

Исправленные отличия: черновики закрыты от чужих пользователей даже при старом
`IsPublic=true`; удаление организации явно отзывает доступ; обновление активности
обрабатывает всю выборку; календарь поддерживает переход между годами.

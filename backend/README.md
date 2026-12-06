# NestJS backend: первый этап переноса

## Читаемость кода

Исходники оформляются через Prettier с шириной строки 90 символов. Декораторы
полей и методов располагаются на отдельных строках, между методами есть пустая
строка. HTTP-контракты авторизации имеют именованные типы в
`src/auth/auth.responses.ts`, чтобы IDE не показывала огромные анонимные типы.
Настройки редактора находятся в `.editorconfig`, правила сопровождения — в
`AGENTS.md`.

```powershell
npm run format
npm run format:check
```

Устройство Prisma, модели и работа с миграциями описаны в
[docs/prisma-adoption.md](docs/prisma-adoption.md).

## Исторический импорт из SQL Server

Импорт запускается отдельно от web-процесса. Поддержаны фазы `regions`,
`tenants`, `customer-profiles`, `ticket-statuses`, `ticket-type`,
`contract-statuses`, `service-packages`, `tickets`, `contracts`, `files` и
`ticket-attachments`, `ticket-history` и `ticket-history-attachments`. Для фаз, читающих старую базу, задайте
`LEGACY_SQLSERVER_CONNECTION_STRING`, затем сначала просмотрите план без записи:

```powershell
npm run db:import-legacy -- --phase=regions
npm run db:import-legacy -- --phase=tenants
npm run db:import-legacy -- --phase=customer-profiles
npm run db:import-legacy -- --phase=ticket-statuses
npm run db:import-legacy -- --phase=ticket-type
npm run db:import-legacy -- --phase=contract-statuses
npm run db:import-legacy -- --phase=service-packages
npm run db:import-legacy -- --phase=tickets --batch-size=10000
npm run db:import-legacy -- --phase=contracts
npm run db:import-legacy -- --phase=files
npm run db:import-legacy -- --phase=ticket-attachments --batch-size=10000
npm run db:import-legacy -- --phase=ticket-history --batch-size=8000
npm run db:import-legacy -- --phase=ticket-history-attachments --batch-size=8000
```

После проверки планов отдельных фаз полный проход в порядке старого
`MigrateAsync` запускается одной командой:

```powershell
npm run db:import-legacy -- --phase=all --execute
```

`all` требует `--execute`, потому что последующие фазы используют строки,
созданные предыдущими. Запуск безопасно повторить после исправления ошибки:
фазы пропускают уже перенесённые записи.

После импорта (или после `db:migrate` на пустой БД) добавьте отсутствующие
стандартные статусы заявок до запуска API:

```powershell
npm run db:seed-ticket-statuses
```

Команда безопасна для повторного запуска и не меняет одноимённые статусы,
загруженные из старой БД. Для импорта сначала выполните все фазы, затем seed:
это сохраняет старые ID, публичность и пользовательские значения справочника.

Для записи добавьте `--execute`. Регионы, tenants, ticket statuses и service
packages пропускают существующие имена; миграция tenants также пропускает
существующую глобальную учётную запись директора. Contract statuses пропускают
существующие коды, а ticket type `New` использует legacy ID. Фазы печатают
итоговые счётчики. Импорт заявок проходит по возрастанию legacy ID пакетами,
сохраняет ID, автора, tenant, статус и даты; старый `AssignedTo` связывается с
`CustomerUserProfileId`, а `ResponsibleId` сотрудника остаётся пустым. После импорта
identity sequence приводится к `MAX(legacy HDTickets.Id) + 1`; dry-run только
показывает планируемый номер. Размер пакета задаётся через `--batch-size`.
Фаза `contracts` сопоставляет организацию по DisplayName+Address, пакет по Name,
а статус выбирает по ContractCreated и сроку договора; запись контракта вместе с
ContractServicePackages выполняется атомарно.
Фаза `files` переносит метаданные из `MediaFiles` в `UploadedFiles`, связывает
CreatorId с найденной учётной записью и воспроизводит старое выделение имени
файла из DisplayName. Байты объекта, как и в исходной `MigrateFileAsync`, не
копируются.
Фаза `ticket-attachments` сопоставляет вложение с UploadedFiles по времени
создания и имени storage-файла, создаёт TicketAttachments и увеличивает
AttachmentsCount в одной транзакции. Несопоставленные файлы выводятся отдельным
счётчиком `missingFiles`.
Фаза `ticket-history` переносит комментарий, дату, автора, статус и тип сообщения
из HDTicketStatusHistories. `ticket-history-attachments` сопоставляет историю по
TicketId+Comment и UploadedFiles по Size+минуте времени создания. Она читает все
строки источника с начала диапазона: старый цикл начинал с offset 80 000, а новая
проверка идемпотентности позволяет безопасно обрабатывать весь набор.
Перенос клиентских профилей сохраняет legacy email-псевдоним,
подтверждения и исключает специальную организацию с VendorId=87.
Все 14 операций старого `KvMigrationService.MigrateAsync` перенесены в отдельные
фазы CLI; `--phase=all` выполняет их в исходном порядке. Результат нужно сверить
на подключённой legacy SQL Server базе.
Не используйте значение подключения из старого `appsettings.json`: передавайте
актуальную строку через secret store или переменную процесса и не записывайте её
в логи.

NestJS 11 + TypeScript + Prisma 7.10.1 + PostgreSQL. Обычные запросы авторизации,
профилей, ролей, прав и сессий выполняются через Prisma Client. Исходная схема
приложения, идентификаторы и триггеры сохраняются. Дополнительные сессии,
технические данные и журнал Prisma Migrate находятся в схеме `backend`.

## Вложения ответа на заявку

`POST /api/tickets/:id/reply` принимает JSON или `multipart/form-data`. Для
multipart передаются JSON-поле `data` и повторяющиеся поля `files`. Разрешено до
30 файлов общим размером до 50 МБ на запрос. Метаданные и связь с записью истории
фиксируются в PostgreSQL, байты сохраняются в `S3_ATTACHMENTS_BUCKET`; ключи
совместимы с существующими `host/{fileId}` и
`tenants/{tenantId}/{fileId}` объектами. Для работы загрузки задайте S3-переменные
из `.env.example`. `GET /api/tickets/:id/files/:fileId` скачивает файл;
`GET /api/tickets/:id/files/zip` формирует потоковый архив. Для ZIP можно задать
`scope=ticket`, `scope=history&historyId=<uuid>` или опустить параметры для всех
доступных вложений. Клиенту скрыты вложения удалённых и внутренних записей.
Имена bucket проходят legacy-нормализацию (lowercase, допустимые символы,
ограничение 63 символами и чистка разделителей). По умолчанию первый upload
создаёт отсутствующий bucket, как старый `S3:CreateContainerIfNotExists=true`;
`S3_CREATE_CONTAINER_IF_NOT_EXISTS=false` отключает это поведение.

## Аватары сотрудников

Аватары сотрудников используют отдельный контейнер `S3_EMPLOYEE_AVATAR_BUCKET`,
который при переносе следует направить на прежний контейнер
`kv-avatar-emploees` (или его настроенное в старом сервере имя). Ключ объекта —
сам GUID файла без префикса, как у старого ABP blob container. Задачи удаления
заменённых аватаров используют тот же контейнер и ключ.

## Печать заявки

`GET /api/tickets/:id/pdf` создаёт потоковый PDF на основе того же read model, что
и карточка заявки. Для русского текста используется `assets/open-sans.ttf`; файл
должен присутствовать рядом с рабочей директорией backend при запуске. Доступ к
заявке проверяется до генерации, а tenant получает только публичную историю.

## Кабинет клиента

`GET /api/portal` отдаёт текущему tenant-пользователю профиль и организацию,
доступные заявки с публичной историей/вложениями, договоры с пакетами и
месячными лимитами, а также события. `PATCH /api/portal/profile` обновляет
профиль, `POST /api/portal/events/:id` отмечает собственное событие выполненным
и требует `Calendar.Edit`. `POST /api/portal/avatar` принимает PNG, JPEG или WebP
до 5 МБ; `GET /api/portal/avatar` выдаёт собственный аватар. Сохранены legacy
`S3_PUBLIC_BUCKET` и tenant-ключи `tenants/{tenantId}/{fileId}`; заменённый
аватар удаляется фоновой задачей только после проверки ссылок. Tenant и user
берутся из аутентифицированной сессии. `GET /api/content/articles` и
`GET /api/content/news` проксируют внешний CMS с `CONTENT_API_URL` и
`CONTENT_API_AUTHORIZATION`, сохраняя сортировку, populate и paging контракты.

## Внешний ресурс и выход

`GET /api/custom-account/AuthorizeResource?resId=…&source=…` требует действующую
сессию и настроенные `EXTERNAL_API_KEY`, `EXTERNAL_JWT_SECRET` (не менее 32 байт)
и `EXTERNAL_ALLOWED_ORIGINS` (список HTTPS origins через запятую). Маршрут
сохраняет старый HS512 JWT контракт: claim `UserName`, срок действия шесть часов
и токен в query-параметре `token`. URL назначения допускается только для origin
из allowlist. Ключи задаются окружением; секрет из старого исходника не
переносится. Next.js сохраняет старые адреса `custom-account/AuthorizeResource`
и `custom-account/SignOff`, передавая операции в Nest. Выход отзывает как сессии
Nest, так и совместимые `NextSessions`.

## Локальный запуск на этом компьютере

Из корня репозитория в PowerShell 7:

```powershell
# Поднять отдельную PostgreSQL на 127.0.0.1:55442.
# Первый запуск создаёт БД, применяет SQL и создаёт администратора.
./backend/tools/local-postgres.ps1 start

cd backend
npm run start:dev
```

API: `http://127.0.0.1:3002/api`, проверка: `GET /api/health`.
Логин первого администратора — `admin`; случайный пароль записан в
`backend/.env`, переменная `BOOTSTRAP_PASSWORD`. Файл игнорируется Git.
Пароль не выводится в логи. Для просмотра своих локальных реквизитов:

```powershell
Get-Content backend/.env | Select-String '^BOOTSTRAP_'
```

Остановка/статус БД из корня:

```powershell
./backend/tools/local-postgres.ps1 status
./backend/tools/local-postgres.ps1 stop
```

API останавливается Ctrl+C. Данные сохраняются в игнорируемой
`backend/.local/postgres-dev/data`. Скрипт не трогает другие кластеры, слушает
только loopback и использует SCRAM-пароль. Это окружение разработки:
`backend_local` является владельцем собственного кластера. Для размещения
приложения следует создать отдельного runtime-пользователя с нужными DML-правами.
Если PostgreSQL установлен в другом каталоге, передайте `-PostgresBin`.
Существующий `.env` при первой настройке скрипт не перезаписывает.

## Своя PostgreSQL

Нужен Node.js 22.12+ и PostgreSQL. Поддерживаются новая пустая БД и ранее созданная
схема из `../database/init.sql`.
Проверено на Node.js 24 и PostgreSQL 18.4.

```powershell
cd backend
npm ci
Copy-Item .env.example .env
# Указать DATABASE_URL, точные CORS_ORIGINS и остальные параметры в .env.
npm run db:migrate
# Если БД новая либо ещё не импортирован справочник из старого сервера:
npm run db:seed-ticket-statuses
# Только для первой настройки пустой базы учётных записей:
# задать BOOTSTRAP_USERNAME, BOOTSTRAP_EMAIL, BOOTSTRAP_PASSWORD в .env.
npm run auth:bootstrap
npm run build
npm start
```

Bootstrap откажется менять существующие host-учётные записи. При запуске HTTP
схема автоматически не создаётся. `db:migrate` применяет Prisma Migrate. Для
существующей схемы сначала проверяет её полный каталог по исходному эталону,
добавляет недостающую auth-инфраструктуру и отмечает `0_legacy` применённой.
Данные пользователей сохраняются. Несовпадение исходной структуры блокирует
автоматическое принятие baseline. Пустая БД получает начальную миграцию целиком,
включая шесть исходных функций и шесть триггеров. Исходные SQL-файлы в `database/`
не изменяются.

## Prisma: модели, просмотр данных, изменения

```powershell
cd backend
npm run prisma:studio
```

Prisma Studio открывает таблицы для просмотра и редактирования. Схема с понятными
именами моделей и полей — `prisma/schema.prisma`, подключение — `prisma.config.ts`,
Nest-провайдер — `src/database/prisma.service.ts`.

```powershell
# Проверить описание моделей и состояние миграций:
npm run prisma:validate
npm run prisma:status

# После редактирования schema.prisma создать миграцию на БД разработки:
npm run prisma:migrate -- --name describe_change
npm run prisma:generate
```

На тестовом/рабочем сервере используются готовые миграции через `npm run db:migrate`.
Для создания миграций нужна отдельная БД разработки и доступ для shadow database.
Baseline после применения не редактируется: дальнейшие изменения получают свои
миграции. `prisma:pull` обновляет модели по готовой БД, если структура менялась
внешними инструментами. `build`, `start:dev` и тестовые команды генерируют клиент
автоматически; содержимое `src/generated/` не хранится в Git.

## Реализованные маршруты

Все адреса начинаются с `/api`. Кроме `health`, `auth/login` и публичных
`auth/forgot-password`, `auth/reset-password`, требуется
`Authorization: Bearer <token>`. Защита включена глобально: новые маршруты тоже
защищены по умолчанию. Сессии живут в PostgreSQL, их перезапуск API не сбрасывает.

| Метод и маршрут                                                   | Назначение / требуемое право                                                          |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `GET /health`                                                     | Проверка БД и наличия схемы                                                           |
| `POST /auth/login`                                                | Вход: `userName`, `password`, необязательный `tenantId`                               |
| `POST /auth/forgot-password`                                      | Публичный запрос ссылки; одинаковый ответ для найденного и неизвестного пользователя  |
| `POST /auth/reset-password`                                       | Публичное одноразовое восстановление по токену из HTTPS-ссылки                        |
| `GET /auth/contact-email`                                         | Текущий контактный email и признак подтверждения                                      |
| `POST /auth/contact-email/confirmation`                           | Отправить код на текущий контактный email пользователя                                |
| `POST /auth/contact-email/confirm`                                | Подтвердить текущий контактный email одноразовым кодом                                |
| `GET /auth/two-factor`                                            | Состояние authenticator и числа оставшихся recovery-кодов                             |
| `POST /auth/two-factor/setup`                                     | Создать секрет authenticator и otpauth URI                                            |
| `POST /auth/two-factor/enable`                                    | Проверить TOTP, включить 2FA и выдать recovery-коды                                   |
| `POST /auth/two-factor/disable`                                   | Выключить 2FA после проверки TOTP                                                     |
| `POST /auth/two-factor/recovery-codes`                            | Перевыпустить recovery-коды после проверки TOTP                                       |
| `GET /auth/me`                                                    | Текущий пользователь, роли, права, профиль и организация                              |
| `GET /auth/permissions`                                           | Эффективные права текущего пользователя                                               |
| `POST /auth/register`                                             | Создание клиента сотрудником: `EmployeeManagement.Create`, только host                |
| `GET /customers`                                                  | Страница компаний: поиск, фильтры, сортировка, пагинация; `CustomerManagement.Get`    |
| `GET /customers/:id`                                              | Карточка компании; tenant видит только собственную компанию                           |
| `GET /customers/:id/events`                                       | История событий по заявкам компании; `CustomerManagement.Get`                         |
| `GET /customers/:id/contracts`                                    | Договоры компании с фильтрами, сортировкой и пакетами услуг; `CustomerManagement.Get` |
| `GET /customers/:id/service-packages`                             | Пакеты из неистёкших договоров компании; `CustomerManagement.Get`                     |
| `GET /customers/:id/contracts/:contractId/service-packages`       | Пакеты неистёкшего договора с tenant-проверкой; `CustomerManagement.Get`              |
| `GET /customers/:id/statistics`                                   | Месячная статистика договорных заявок и ограничений; `CustomerManagement.Get`         |
| `GET /customers/:id/contracts/:contractId/statistics/constraints` | Месячные ограничения договора; требует сессию и проверку tenant-контекста             |
| `POST /customers`                                                 | Транзакционное создание tenant, профиля компании, статусов и первого пользователя     |
| `PUT /customers/:id`                                              | Изменение полей компании и ответственного; `CustomerManagement.Edit`                  |
| `PUT /customers/:id/contact`                                      | Привязка/отвязка контактного профиля компании; `CustomerManagement.Edit`              |
| `POST /auth/logout`                                               | Отзыв текущей сессии                                                                  |
| `POST /auth/logout-all`                                           | Отзыв всех сессий пользователя                                                        |
| `POST /auth/change-password`                                      | `currentPassword`, `newPassword`; все сессии отзываются                               |
| `GET /access/permissions`                                         | Каталог разрешений для текущей стороны host/tenant                                    |
| `GET /access/roles?tenantId=…`                                    | Роли: `AbpIdentity.Roles`; tenant не может читать чужую организацию                   |
| `POST /access/roles`                                              | Создание роли: `AbpIdentity.Roles.Create`                                             |
| `GET/PUT /access/roles/:id/permissions`                           | Прямые гранты роли: `AbpIdentity.Roles.ManagePermissions`                             |
| `GET/PUT /access/users/:id/permissions`                           | Прямые гранты пользователя: `AbpIdentity.Users.ManagePermissions`                     |
| `PUT /access/users/:id/roles`                                     | Замена ролей: `AbpIdentity.Users.Update`                                              |
| `PUT /access/users/:id/active`                                    | Блокировка/разблокировка: `UserManagement.Delete`, только host                        |
| `PUT /access/users/:id/password`                                  | Административный сброс: `EmployeeManagement.Edit`, проверяется организация            |

Примеры тел запросов:

```json
{ "userName": "admin", "password": "<BOOTSTRAP_PASSWORD из .env>" }
```

```json
{
  "tenantId": "<UUID существующей организации>",
  "login": "client1",
  "password": "client-password",
  "email": "client@example.com",
  "firstName": "Иван",
  "lastName": "Иванов",
  "middleName": "Иванович",
  "phoneNumber": "+79990000000",
  "jobPost": "Бухгалтер"
}
```

Создание нового клиента принимает профиль компании и данные первого пользователя
в одном запросе. Маршрут требует одновременно `CustomerManagement.Create` и
`EmployeeManagement.Create` (оба host-only). Первое лицо получает tenant-роль
«Клиент» и начальные разрешения; профиль контакта связывается с компанией.
Tenant, профиль, четыре стандартных статуса договора, пользователь, grants и
security log создаются одной транзакцией. Любая ошибка откатывает весь набор.

```json
{
  "shortName": "ООО Альфа",
  "longName": "Общество с ограниченной ответственностью Альфа",
  "address": "Москва",
  "displayName": "Альфа",
  "regionId": "<UUID региона, необязательно>",
  "responsibleManagerId": "<UUID сотрудника, необязательно>",
  "adminEmail": "director@example.com",
  "adminLogin": "alpha-director",
  "adminPassword": "<пароль из формы>",
  "adminFullName": "Иванов Иван Иванович",
  "adminJobPost": "Директор"
}
```

```json
{ "name": "Ticket.Create", "granted": true }
```

```json
{ "roleIds": ["<UUID роли той же организации>"] }
```

```json
{ "active": false }
```

Вход возвращает `{ tokenType, token, expiresAt, user }`.
Пользователь не может передать себе роли, права или организацию в теле
регистрации сверх разрешённого DTO. `tenantId` во входе выбирает пространство
логинов; после входа организация берётся из сессии и БД. Для host-пользователя
`tenantId` не передаётся. Для клиента указывается UUID его организации.
Вход по email учётной записи также поддерживается.

Неизвестные поля DTO отклоняются. CORS разрешает только перечисленные origins.
Токен передаётся заголовком, cookies не используются: не хранить его в URL.
При подключении фронта предпочтительно держать токен в серверной сессии Next
либо в памяти клиента; выбор транспорта фронта — следующий этап.

## Соответствие исходной реализации

- `CustomerUserProfilesAppService.CreateWithIdentityUserAsync`: атомарное создание
  `AbpUsers` + `CustomerUserProfiles`, одинаковый UUID, роль «Клиент», 11 исходных
  разрешений. Identity email — `login@kv.system`, контактный email — в профиле,
  как в старом коде. `POST /customers` теперь атомарно создаёт tenant, профиль
  компании, стандартные статусы договоров, первого пользователя и его связь с
  компанией. Список, карточка, редактирование и удаление компаний остаются
  следующими задачами модуля управления клиентами. На пустой локальной БД пока
  создан только host-администратор; демонстрационные компании не выдумываются.
- `UsersAppService.BlockUserAsync/UnBlockUserAsync`: активность хранится в
  исходном `AbpUsers.IsActive`; новая сессия проверяет это на каждом запросе.
- Сохранены имена и стороны 92 разрешений из C# и 11 грантов роли клиента.
  `tools/import-permissions.mjs` генерирует каталог с хешами исходников; тест
  обнаружит изменения C#. Включены 10 встроенных разрешений ABP Identity 8.0.4.
- Гранты `U` и `R` объединяются, как в ABP. Грант роли хранит её имя, грант
  пользователя — UUID. Удаление прямого `U` не отменяет разрешение через `R`.
  Имя роли `admin` само по себе не даёт обхода проверок. Права читаются из БД
  на каждом запросе, а назначения ролей проверяются на принадлежность организации.
- Пароли читаются/пишутся в формате ASP.NET Identity V2/V3. Устаревший хеш
  обновляется после успешного входа. Смена/сброс меняют `SecurityStamp` и отзывают
  сессии. Настройки наследуются `T → G → значения исходного проекта`.
- В `ServerWebModule` минимальная длина явно установлена в 1, требования цифр,
  спецсимволов и заглавной буквы отключены; требование строчной буквы осталось
  стандартным `true`. Здесь это сохранено. Уникальность email — `true` из
  `AbpIdentityDomainModule`, блокировка по умолчанию — 5 попыток на 300 секунд.
- События входа, выхода, смены пароля и административных изменений пишутся в
  `AbpSecurityLogs` без паролей и токенов. В БД хранится только SHA-256 токена
  новой сессии. Неверные попытки сохраняются транзакционно, включая блокировку.

Имена встроенных прав и значения настроек сверены с исходниками
[IdentityPermissions 8.0.4](https://github.com/abpframework/abp/blob/8.0.4/modules/identity/src/Volo.Abp.Identity.Application.Contracts/Volo/Abp/Identity/IdentityPermissions.cs),
[AbpIdentitySettingDefinitionProvider](https://github.com/abpframework/abp/blob/8.0.4/modules/identity/src/Volo.Abp.Identity.Domain/Volo/Abp/Identity/AbpIdentitySettingDefinitionProvider.cs),
[AbpIdentityDomainModule](https://github.com/abpframework/abp/blob/8.0.4/modules/identity/src/Volo.Abp.Identity.Domain/Volo/Abp/Identity/AbpIdentityDomainModule.cs).

## Границы этого этапа

Это основа для собственного веб-приложения, не замена всего ABP/OpenIddict.
Публичная саморегистрация ABP, OIDC/SSO и сторонние логины пока не перенесены.
Вход с включённым 2FA поддерживает Identity-совместимый TOTP, одноразовые
ASP.NET Identity recovery-коды и email-код через outbox. Настройка, включение и
отключение authenticator, проверка и перевыпуск recovery-кодов доступны через
`/api/auth/two-factor/*`; recovery-код погашается один раз и хранится в формате
`AbpUserTokens`. Интеграционный тест проверяет полный цикл. Подтверждение
контактного email доступно через `/api/auth/contact-email/confirmation` и
`/api/auth/contact-email/confirm`; коды хранятся хешированными в token store,
действуют 30 минут и доставляются через outbox. Для клиентских и сотруднических
аккаунтов адрес берётся из профиля, для host-учётных записей — из подтверждённого
не технического `Identity.Email`. Email MFA отправляет код только на такой
подтверждённый адрес. Подтверждение телефона ещё не перенесено. Самостоятельный сброс пароля
доступен через `POST /api/auth/forgot-password` и `/api/auth/reset-password`:
токен хешируется, действует 30 минут и используется один раз, сессии Nest и
legacy отзываются. Письмо восстановления отправляется на контакт из профиля.
Для отправки reset-ссылок нужны SMTP-настройки и публичный `APP_URL` по HTTPS.
`ShouldChangePasswordOnNextLogin` и периодическое истечение пароля по настройкам
ABP ограничивают сессию входом в профиль, сменой пароля и выходом. При отсутствии
`LastPasswordChangeTime` используется `CreationTime` как UTC, по исходному ABP.
Остальные бизнес-модули пока не реализованы.

В старом профиле дополнительно сохранялся обратимо зашифрованный пароль для
выдачи сотруднику. Здесь эта отдельная функция не реализована: сохраняется
совместимый Identity-хеш; устаревшее поле `EncryptedPassword` удаляется при
смене/сбросе пароля. Старые cookie, токены OpenIddict и внешние JWT не принимаются
в качестве новой сессии. Для них нужен отдельный этап интеграции.

Исходный .NET-код и SQL-baseline не менялись. Фронт пока использует существующие
демо-адаптеры: подключение экрана входа к этому API — следующий небольшой шаг.
Пример конфигурации готов для frontend на портах 3000/3001 и API на 3002.
Если API доступен только через reverse proxy, задайте `TRUSTED_PROXIES` списком
его IP-адресов или CIDR-сетей через запятую. По умолчанию список пуст, и
`X-Forwarded-For` не используется; не добавляйте сети, откуда клиент может
подключиться напрямую. Лимит входов — 30 в минуту на определённый таким образом
IP, счётчик хранится в PostgreSQL и переживает перезапуск процесса.

## Проверки

```powershell
cd backend
npm run build
npm test
# Из корня репозитория: отдельный временный кластер, без существующих данных.
./backend/tools/test-local.ps1
```

Интеграционные проверки используют отдельные пустые `backend_test_*` БД,
проверяют принятие исходного SQL-baseline и развёртывание Prisma с нуля, затем поднимают настоящий
HTTP API на случайном loopback-порту. Проверяются две организации, отказ
чужому tenant, роли/гранты, административная регистрация, смена пароля,
блокировки, обязательная смена, выход и отзыв сессий. Проверяются также
транзакционное создание клиента и первого пользователя, контрактные статусы,
grants роли «Клиент», связь контактного профиля и полный rollback при ошибке
создания профиля.

Для CI с собственной пустой БД задайте `BACKEND_TEST_DATABASE_URL` и выполните
`npm run test:integration`. Тест откажется работать с непустой БД или именем,
не начинающимся с `backend_test_`. Скрипт Windows останавливает свой временный
сервер в `finally`, логи остаются в игнорируемой `.local`.

Дополнительный, необязательный инструмент `tools/IdentityOracle` на .NET 8
проверяет совместимость хешей в обоих направлениях. Для работы самого API .NET
не нужен. Сгенерированные им несекретные тестовые примеры находятся в
`test/dotnet-password-fixtures.json` и проверяются обычным `npm test`.

Для сохранения старого BK parser API доступны `GET /api/bk-content/articles` и
`GET /api/bk-content/news`. Они требуют сессию и используют `BK_API_URL` (по
умолчанию `https://bk.kv34.ru/api/v1/`), `BK_ARTICLE_KEY` и `BK_NEWS_KEY` из
корневого `.env`. Запросы принимают ABP `skipCount`/`maxResultCount` и alias
`skip`/`take`; размер провайдерской страницы ограничен 50. Новый UI `/api/content/*`
остаётся отдельным Strapi-контрактом и требует `CONTENT_API_URL` /
`CONTENT_API_AUTHORIZATION`.

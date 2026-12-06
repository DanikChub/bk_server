# Полный перенос KV.Server

Дата обследования: 2026-11-15. Источник: локальный KV.Server.

## Цель и границы обследования

Цель — перенести всю прикладную функциональность, включая кабинет клиента,
интерфейс сотрудников, административные операции, интеграции и фоновые процессы.
Существующие frontend-моки не являются спецификацией бизнес-правил.

Это карта объёма после повторного структурного обследования и чтения ключевых
реализаций, а не заявление о завершённом построчном аудите или проверенной
эквивалентности поведения. Старое приложение и внешние интеграции не запускались.
Перенос таблиц не означает перенос функций приложения или рабочих данных.

В Application обнаружено 36 файлов сервисов (по именам *AppService.cs/*Service.cs),
в двух Web-проектах — 77 Razor Page Models, в Application.Contracts/Permissions —
19 провайдеров разрешений. Эти числа описывают файлы, не количество сценариев.

## Где искать правила

| Источник | Что необходимо учесть |
|---|---|
| Application | Запросы, команды, фильтры, статистика, файлы, интеграции |
| Application.Contracts | DTO, валидация, интерфейсы, определения разрешений |
| Domain и Domain.Shared | Сущности, методы изменения состояния, enum, константы, seeders |
| Web/Pages и PublicWeb/Pages | Составные операции, загрузка файлов, проверки, выбор договоров, печать |
| Web/PublicWeb wwwroot и cshtml | Клиентские условия, формы, действия, роли, отображение и сериализация |
| WebModule/PublicWebModule | Авторизация, OpenIddict, cookie, настройки, лимиты форм, автогенерация API |
| HttpApi | Отдельные маршруты и потоковая выдача файлов |
| EntityFrameworkCore | Схема, связи, defaults, raw SQL, функции, триггеры |
| Web/BackgroundJobs | Планировщик и пересчёт активности организаций |
| Application/SubscribeEventHandlers | Реакция на создание и удаление tenant |
| Migration | Импорт из более ранней системы, включая файлы и соответствие идентификаторов |
| modules | Темы, меню, toolbar и ограничения видимости |
| HttpApi.Client | Контракты потребителей API |
| test | Существующие проверки; сами по себе не доказывают полное покрытие |

## Карта модулей переноса

| Модуль | Обязательное покрытие | Основные источники |
|---|---|---|
| Identity и доступ | Вход/выход, пользователи, роли, grants, блокировка/разблокировка, пароли, tenant-контекст, административные экраны | Users, Employees, Permissions, WebModule, PublicWebModule, OpenIddictDataSeedContributor |
| Организации | Профиль, реквизиты, регион, контакты, ответственные менеджеры, активность, создание/удаление tenant и связанного профиля | Customers, TenantProfile, Regions, SubscribeEventHandlers |
| Пользователи клиентов | Создание Identity + профиля, коллеги, дни рождения, роли, аватары, смена/сброс пароля | CustomerUserProfilesAppService, CustomerUserManagerAppService, UsersAppService, Pages/Users |
| Сотрудники | Создание/редактирование, роли, активность, аватары, поиск, назначение на заявки | EmployeeProfileAppService, Pages/Employees |
| Договоры | CRUD, реквизиты, сроки, черновик/архив, статусы, плательщик, теги | Contracts, Domain/Contracts, Pages/Contracts, Pages/Customers |
| Пакеты услуг | Справочник и связи с договором, отдельные даты пакетов, активные/неактивные пакеты, кеши | CrudServicePackageService, ContractsAppService, SQL-триггеры |
| Лимиты и статистика | Настройки лимитов, списания, месячные агрегаты по типам/разделам, статистика клиента и договора | ConstraintAppService, TicketHoursSpentHistoryAppService, CrudCustomerAppService, SQL-функции |
| Заявки сотрудников | Списки и фильтры, пагинация/сортировка, детали, создание/редактирование/удаление, назначения, смена типа/раздела/статуса, теги, сроки, прочтение | TicketsAppService, Ticket, Pages/Tickets |
| Заявки клиентов | Создание, черновики и отправка, выбор действующего договора, списки, детали, рейтинг, прочтение | TicketsPublicAppService, PublicWeb/Pages/Tickets |
| История и переписка | Ответы, внутренние записи, шаблоны, статусы, редактирование/удаление истории, недозвон, списания вместе с ответом | TicketHistoryAppService, TicketMessageAppService, TicketHistoryType, Details Page Models |
| Избранное | Раздельные персональные списки клиента и специалиста | TicketFavoriteAppService |
| Вложения | Загрузка к заявке/истории, метаданные, доступ tenant, скачивание по одному/ZIP/все файлы, public/private варианты | TicketFileAppService, HttpApi/Controllers, BlobStorage |
| Печать и отчёты | PDF/печатные представления заявки; XLSX заявок, договоров, клиентов, пользователей, статистики, профилей клиентов | ExcelTableAppService, RazorPartialToStringRenderer, TicketFileAppService, PreviewTicketPrintModal |
| События | Создание и выборка по заявке, периоду, текущему пользователю; журнал клиента | EventAppService, CrudCustomerAppService, CalendarEvent |
| Производственный календарь | Внешний API, рабочие/выходные/праздничные дни, кеширование | WorkCalendarAppService |
| Уведомления | Фильтры по пользователю/категории/прочтению, счётчики, детали, отметка прочтения | NotificationAppService, Pages/Inbox |
| Истории и слайды | CRUD историй/слайдов, группы и активность, загрузка и выдача изображений, клиентская выборка | StoriesManagementAppService, StoriesClientAppService |
| Библиотека и новости | Старый BkOpenApi и Posts API: контракты, пагинация, преобразование данных, авторизация провайдера | Bk/Articles, Bk/News, Posts, OpenAPIs/BKParser.yaml |
| Внешняя авторизация | Выдача JWT и переход во внешний ресурс, logout и OIDC-взаимодействие | PublicWeb/Controllers/AccountController |
| Фоновые процессы | Расписание обновления активности организаций по договорам, пакетная обработка, повторные попытки и наблюдаемость новой реализации | UpdateCustomerStatusWorker, UpdateCustomerStatusJob |
| Справочники/bootstrap | Статусы заявок, договоров, типы, разделы, категории лимитов, роли/разрешения, приложения/scopes | ContractSeederContributor, EF HasData, OpenIddictDataSeedContributor, CreateClientRoleAsync |
| Исторический импорт | Регионы, организации, профили, заявки, история, договоры, пакеты, файлы, вложения, статусы, восстановление sequence | Migration/KvMigrationService и Extensions |

## Неявное поведение ABP

Нужна явная реализация tenant-изоляции, soft delete, аудита, unit of work,
транзакций, проверки permission grants и их области действия. Наличие TenantId
или IsDeleted в таблице само по себе этого не обеспечивает.

Проверять нужно эффективное правило операции: атрибут класса/метода, правила
Razor/JS, наследуемый CRUD, текущий tenant и владение конкретной записью.
В ряде сервисов фильтр IMultiTenant намеренно отключается.

Cookie-сессия покрывает вход в собственный интерфейс, но не заменяет автоматически
старый OAuth/OIDC-сервер и JWT-контракт внешнего ресурса. До замены нужно определить
используемые клиенты, grant types, scopes, claims и сценарии logout.

## Подтверждённые особенности для отдельных решений

- Seed статусов находится в Domain/Contracts/ContractSeederContributor.cs:
  New, InProgress, WaitingForSpecialistResponse, MoreDetails, Draft, Answered, Renewed.
  SQL-baseline таблиц не заменяет этот runtime-seeder.
- Ticket.UpdateStatus добавляет историю только при фактическом изменении статуса.
- Создание заявки в Compose Page Model дополнительно загружает вложения и выбирает
  последующий маршрут в зависимости от IsPublic статуса.
- CreateAdminTicketHistoryAsync объединяет ответ, шаблон, внутреннюю видимость,
  изменение статуса и списание; эти эффекты требуют согласованной транзакции.
- UpdateCustomerStatusJob считает организацию активной по наличию неудалённого
  договора с `ContractFinishDate >= now`; начало действия и код статуса не влияют.
  Next.js background worker (`frontend/src/server/jobs/worker.ts`) запускает
  set-based пересчёт при старте и по `UPDATE_CUSTOMER_STATUS_CRON` (по умолчанию
  ежедневно в 00:00 `BUSINESS_TIMEZONE`). Интеграция проверяет будущую дату начала,
  статус `complete`, просроченный и soft-deleted договоры, завершение job и 105
  дополнительных организаций сверх старого batch-размера. Это намеренно обновляет
  все организации: legacy job вызывает `Take(100).Skip(skip)`, поэтому после первой
  сотни `Skip` применяется к уже ограниченной последовательности и последующие
  страницы пусты. Старое поведение фактически оставляло остальные организации без
  пересчёта; новая реализация сохраняет правило активности, но исправляет batch-дефект.
- WorkCalendarAppService запрашивает календарь только за год `startDate`, даже
  если конец периода уже в следующем году. Nest и Next compatibility adapter
  сохраняют это поведение и C#-формулу cache expiration; unit и disposable
  PostgreSQL integration покрывают year boundary, повторное использование кэша
  и срок истечения.
- GetEmployeePasswordAsync/GetUserPasswordAsync расшифровывают сохранённый пароль.
  Эта функция должна быть явно учтена; замена на выдачу временного пароля/сброс
  является изменением поведения, которое нельзя скрыть при переносе.
- AccountController подписывает токен с ключом в исходнике и передаёт token в URL.
  Секрет в документацию не копируется. Новый контракт требует отдельного решения
  по совместимости и хранению ключа в конфигурации.
- Особенности SQL-триггеров и расхождения миграций уже описаны в database/README.md.
  Исправления необходимо оформлять отдельно от механического переноса схемы.
- Наличие обоих API-клиентов новостей/библиотеки не доказывает использование обоих
  в рабочей установке: проверить точки вызова и конфигурацию до удаления любого.
- Исторический импорт — отдельная утилита, но входит в общий реестр полного переноса;
  отсутствие потребности в повторном запуске не следует предполагать автоматически.

## Архитектурные требования и выбор стека

Базовый выбор сохраняется: TypeScript, PostgreSQL, Drizzle + pg, SQL-миграции,
Zod, Next.js для интерфейса/HTTP, S3-совместимое хранилище и отдельный worker.
Полнота определяется покрытием сценариев, а не наличием отдельного HTTP-фреймворка.

Разделить domain/application, инфраструктуру и HTTP-адаптеры; worker должен
использовать те же прикладные сервисы. Не размещать бизнес-правила внутри React
или route.ts. Отдельно решить замену OIDC-провайдера, транспорт событий и
совместимость старых внешних API. Очередь PostgreSQL сама по себе не является
заменой RabbitMQ-контрактов. Смена любого внешнего контракта должна быть явной.

## Как доказывать полноту

Для каждого сценария заполнить: исходный файл/метод, входные данные, эффективные
права, tenant-область, фильтры, изменения БД/файлов, события, транзакционные границы,
новый API/сервис, тест и статус переноса. Нужны и разрешённые, и запрещённые случаи,
включая чужую организацию, скрытые сообщения и удалённые записи.

Этапы: инвентаризация операций → инфраструктура/Identity/bootstrap → организации,
пользователи и договоры → заявки и все связанные эффекты → файлы/отчёты →
интеграции/фоновые задачи/импорт → сквозная сверка двух кабинетов.
Очередность не сокращает общий объём.

До объявления полной готовности требуется отдельно пройти все Page Models,
cshtml/JS, контракты API и используемые функции ABP; проверить рабочие данные,
конфигурацию внешних систем и поведение на тестовой базе. Текущее обследование
создало карту, но не закрывает эти проверки.

## Перенос исторических данных: текущий этап

Старый `MigrationHostedService` запускает импорт автоматически при старте отдельного
процесса и читает SQL Server через `hdContentContext`; старое приложение затем
пишет в PostgreSQL. В новом стеке эта работа отделена от web startup и вызывается
оператором через `backend/src/cli.ts import-legacy`. Фазы `regions`, `tenants`,
`customer-profiles`, `ticket-statuses`, `ticket-type`, `contract-statuses`,
`service-packages`, `tickets`, `contracts`, `files`, `ticket-attachments`,
`ticket-history` и `ticket-history-attachments` по умолчанию работают как
dry-run; реальные записи требуют `--execute`. Подключение source для фаз,
читающих старую базу, задаётся через `LEGACY_SQLSERVER_CONNECTION_STRING`,
target — обычный `DATABASE_URL`. Код подключения берётся из окружения/secret store, не из старого
закоммиченного sample `appsettings.json`.

Перенесены `MigrateRegionAsync`, `MigrateTenantsAsync`,
`MigrateCustomerUserProfileAsync`, `MigrateTicketStatusAsync`, фаза фиксированного типа `New`,
`MigrateTicketsAsync`, `MigrateAutoIncrementFixAsync`, `MigrateContractStatusAsync`,
`MigrateServicePackageAsync`, `MigrateContractAndContractServiceAsync`,
`MigrateFileAsync`, `MigrateTicketAttachmentAsync`, `MigrateTicketHistoryAsync` и
`MigrateTicketHistoryAttachmentAsync` — все 14 из 14 шагов
`KvMigrationService.MigrateAsync`.
CLI phases can be previewed individually with dry-run. `--phase=all` runs the full
sequence in source order and requires `--execute` because dependent phases need
rows from earlier phases; the phase operations are rerun-safe after interruption.
История переносит comment, creation time, author, ticket, статус и тип сообщения;
history attachments сопоставляют source MediaFiles к UploadedFiles по Size и
минуте Created, а историю — по TicketId+Comment. Новый обработчик читает весь
source диапазон и опирается на rerun skip; старый цикл начинался с offset 80 000.
TicketAttachment phase сопоставляет source media
с UploadedFiles по CreationTime+FileName, создаёт связь и увеличивает
AttachmentsCount атомарно; файлы без загруженных метаданных учитываются как
`missingFiles`. File phase переносит
метаданные `MediaFiles` в `UploadedFiles`, включая автора и восстановленное
OriginalFileName; исходная `MigrateFileAsync` также не копировала байты объектов.
Импорт заявок
читает `HDTickets` keyset-пакетами по возрастанию ID, переносит старый AssignedTo
в текущий FK `CustomerUserProfileId` и восстанавливает `Tickets_Id_seq` на
`MAX(HDTickets.Id) + 1` (в dry-run только сообщает значение). Tenant
phase переносит связанный набор AbpTenant, TenantProfile, директорскую учётную
запись и роль admin. Для исходного Contact
profile она связывает запись с созданным директором: старая реализация задавала
случайный IdentityUserId без создания соответствующего AbpUser, что нарушает
target FK. Customer profiles match existing rows by identity username, resolve
tenant by exact address and INN, preserve the special vendor 87 skip, password,
phone confirmation, date/job/email fields, and use the old `@kv.system` identity
email convention. Источник SQL Server в текущем окружении недоступен; его чтение нужно
проверить на подключённой старой базе.

Уточнение проверок импорта: source часть теста пока заменена фейковыми строками,
а target PostgreSQL проверяется на реальной disposable схеме через adapter.
Dry-run/insert/rerun skip покрыты на disposable PostgreSQL для регионов,
организаций и связанных Identity/profile/role rows, дополнительных клиентских
профилей, статусов договоров и заявок, пакетов, фиксированного типа заявки,
импорта заявок, исправления identity sequence, contract/package связи, file metadata,
TicketAttachment, TicketHistory и TicketHistoryAttachment.
Подключение к рабочему SQL Server и чтение
legacy-таблиц ещё не проверены.

Проверка после переноса customer profiles: backend unit 48/48 и disposable
PostgreSQL integration 41/41; typecheck, format:check и build успешны. Live SQL
Server остаётся непроверенным.

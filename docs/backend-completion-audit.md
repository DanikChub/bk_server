# Аудит завершённости бэкенда

Дата последней сверки: 5 декабря 2026. Основание: повторное чтение Application, составных операций
Razor Pages и новой реализации `frontend/src/server`. Это статическая сверка
конкретных сценариев плюс ранее выполненные интеграционные проверки. Она не
является заявлением о построчной проверке всего KV.Server.

## Вывод

Обновление 5 декабря: таблица B01–B12 ниже ведёт найденные сценарии и незакрытые
различия; актуальные изменения и проверки описаны в `backend-parity-progress.md`.
Последний запуск на disposable PostgreSQL прошёл 113/113 unit и 50/50 HTTP
integration. Это не доказывает полную функциональную эквивалентность всего
KV.Server.
Остаются внешний OIDC-контракт, production-репетиция уже реализованного SQL Server
importer, реальные почтовые настройки, доступность библиотеки и проверка рабочих
данных.

5 декабря: клиентский `/portal` snapshot больше не загружает историю и файлы всех
заявок. Nest и Next compatibility API отдают переписку через scoped
`GET /portal/tickets/:id/conversation`; запрос сначала проверяет tenant visibility,
а затем читает одну заявку и её публичные сообщения/вложения. PostgreSQL HTTP
integration проверяет отдельные вложения, исключение внутреннего ответа и 404 для
чужой заявки. Полная пагинация списка заявок и browser/Figma-паритет остаются
открытыми.

В `legacy-operations.json` 495 объявленных методов, включая технические методы
и ложные для API совпадения вроде `base`. Это не 495 endpoint и не процент
готовности. Статусы `requires-parity-review` нельзя автоматически закрыть по
наличию модуля с похожим названием.

## Исходные находки B01–B12 (состояние до исправлений)

| ID | Источник KV.Server | Что есть сейчас / чего нет | Что закрывает пункт |
| --- | --- | --- | --- |
| B01 | Web/Pages/Tickets/Details.cshtml.cs:252–291; PublicWeb/Pages/Tickets/Details.cshtml.cs:243–270 | Закрыто по ответу: Nest создаёт уведомление владельцу заявки только при отличии владельца от автора и сохраняет его в reply-транзакции; текст ответа не включается в уведомление, URL ведёт в новый кабинет. WriteMessagePreviewModal также перенесён с исходным поведением — уведомление владельцу о новом сообщении. | Disposable PostgreSQL проверяет адресата/title/URL/creator для обоих producer-сценариев и отсутствие уведомления при ответе автора самому себе. Fault-injection trigger отклоняет insert уведомления и подтверждает HTTP 500 без сохранённого TicketHistory; обе записи атомарно откатываются. |
| B02 | TicketsAppService.GetTicketsListAsync:126; CrudContractService.GetListAsync:62; Web Tickets/Index:85 и Contracts/Index:68 | Nest списки tickets/contracts принимают `managerId` и объединяют `TenantProfiles.ResponsibleManagerId` с `TenantProfileManagers`. Новый Contract UI отправляет выбранный менеджерский фильтр. Legacy DataTable `SearchParams` не передают `ManagerId`, поэтому он не ограничивал обычный список. Ticket Excel теперь добавляет текущего менеджера из роли к активным параметрам фильтра; Contract Excel передаёт все фильтры активного списка, включая выбранного менеджера. Фильтр остаётся параметром запроса, не гарантией API-доступа. Ticket NEW Figma `194:16368` сверена; исправлен показ `CreationTime` без времени, как в legacy `Index.js`. | Disposable PostgreSQL проверяет manager list для ticket/contracts по обеим связям и отсутствию совпадений, а также XLSX contracts для обоих вариантов назначения и активного `searchName`. Frontend report-export unit проверяет перенос фильтров в export URL; `tickets-list.test.mjs` проверяет формат `DD.MM.YYYY`. Остаются responsive/interactive состояния Ticket UI, authenticated browser comparison, экспортов и более широкий аудит прав. |
| B03 | TicketsAppService.UpdateTicketAsync:393 | Устаревший вывод исправлен: Nest `PUT /tickets/:id` принимает полный `UpdateTicketDto`, требует `Ticket` + `Ticket.Edit`, проверяет связанные type/status/section и видимость заявки, рассчитывает SLA до атомарного обновления DTO. Disposable PostgreSQL integration проверяет все DTO-поля, `LastModifierId`, точный двухчасовой deadline в ±5 секунд с детерминированным календарём и 403 для client PUT. Это application API, а не активный Razor UI workflow: `EditModal.OnPost` в legacy закомментирован и ничего не сохраняет; текущий staff UI редактирует subject/description/type отдельными командами. | Остаются реальный production-календарь/праздники, визуальная сверка штатных edit controls и поиск внешнего caller полного DTO. Утверждение, что операция отсутствует, опровергнуто. |
| B04 | Web/Pages/Tickets/Details.cshtml.cs:296 | Правая панель отправляет event (если заполнен), статус, раздел, исполнителя, тип и лимит строго по очереди отдельными HTTP-командами. Сценарий не транзакционный: предыдущие команды остаются сохранёнными, если следующая падает. UI повторяет порядок и разрешения операций; лимит требует `Ticket` и `Ticket.Edit`. | Frontend unit проверяет payload и порядок всех шести команд, остановку на первой ошибке и сохранение ранее завершённых шагов; отдельные backend integration проверки покрывают команды и grants. Повторный запуск disposable PostgreSQL integration для общей регрессии. |
| B05 | TicketHistoryAppService.CreateAdminTicketHistoryAsync:165; TicketHoursSpentHistoryAppService.ToListDisplayConstraintTypesContractId | Ответ сотрудника со списанием создаёт ContractSetting после записи списания, если месяц глобально последней настройки отличается от текущего; Max наследуется из последней глобальной настройки, без фильтра по договору/типу. Nest повторяет порядок, global lookup и сравнение только номера месяца. Integration runner теперь применяет production runtime migrations 004–006. В runtime 005 триггер пересчитывает оба старых/новых type/section counter по CreationTime; ручное уменьшение Nest оставлено только для ticket без ContractId с legacy fallback-договором, иначе старый счётчик уменьшался дважды. Создание настройки запускает refresh и формирует текущий MaxCount. Runtime 005 также пересчитывает месячный Sum после soft-delete TicketHistory, тогда как исходный legacy spent-trigger этого не делает: это зафиксированное расхождение миграции, а не заявленный паритет. Legacy display отдельно агрегирует по имени типа и при совпадении удаляет последний элемент списка, поэтому interleaved-типы могут оставить дубли с частичными суммами; Nest повторяет это поведение. | Полный runner на baseline + migrations 004–006: 106/106 unit и 49/49 HTTP integration. Проверены rollover (Max=17 и scoped aggregate), смена типа и раздела (старый счётчик 1→0, новый 0→1), prior-year ticket остаётся в своём CreationTime group после смены типа/раздела, no-ContractId ticket уменьшает только активный fallback type group и не создаёт новый, soft-delete истории в runtime (Sum=5 против baseline Sum=8), сохранение всех трёх monthly-stat rows при soft-delete договора и legacy display duplicates `[3, 6]`. Открыты inactive-only fallback, прочие caller пути, визуальная/Figma-сверка и решение о совместимости runtime 005 с legacy Sum при soft-delete. |
| B06 | TicketFileAppService.GetDownloadZipByTicketIdAsync, GetDownloadZipByTicketHistoryIdAsync, GetDownloadAllFileInZipByTicketIdAsync и public/private варианты | Nest `/tickets/:id/files/zip` поддерживает `scope=ticket`, `scope=history&historyId=...` и `scope=all` (также default); staff/client UI подключают архив заявки и отдельное сообщение. `ticket` mode выдаёт только исходные вложения; старый PublicWeb `DownloadFileTicketZip` фактически вызывает all-files метод. Имя архива истории — `attachments_yyyy_MM_dd_HH_mm.zip`, архива заявки — `{ticketId}_yyyy_MM_dd_HH_mm.zip`; оба имени восстановлены в Nest. | Disposable PostgreSQL + HTTP/S3 integration проверяет точный набор entries для ticket/history/all, исключение internal-истории у клиента, fail-fast для истории и legacy zero-byte entry для отсутствующего объекта в all mode; проверены шаблоны Content-Disposition по scope. Полная Figma-сверка кнопок и браузерные состояния остаются открытыми. |
| B07 | StoriesManagementAppService.DeleteStoryAsync:116, DeleteSlideAsync:141, GetSlidersListAsync:187, GetSliderBySliderIdAsync | CRUD/list parity and worker behavior verified: Story/Slide tables use server pagination at 10 rows; the slide screen calls the paged GetSlidersList route and sorts ImageUrl ascending; lowerCamelCase and PascalCase sort keys are accepted. Story/slide delete and image replacement enqueue post-commit cleanup; the worker checks current URL/ID references before deleting the S3 object and retries failures. Disposable PostgreSQL + HTTP S3 integration now verifies that an image shared by a cover and slide survives removal of one reference, is deleted after the last reference, and a 500 response releases the job lease, records the failure/backoff, then succeeds on retry. Figma/browser walkthrough remains open. | Compare manager screen states and interactions with the Figma source. |
| B08 | EmployeeProfileAppService.UploadEmployeeAvatarAsync/GetAvatarByEmployeeIdAsync; CustomerUserProfilesAppService.UploadAvatarAsync | Nest реализует employee-avatar upload/read по EmployeeProfile ID и Identity ID, клиентские profile-ID routes и старый ABP customer-avatar endpoint `POST /api/app/customer-user-profiles/upload-avatar/:profileId`. Последний требует только вход, принимает multipart `request`, отключает tenant-фильтр при lookup, пишет blob в caller CurrentTenant key и не удаляет прежний файл; тест проверяет tenant upload без edit grants и host upload профиля tenant-пользователя. Отдельный Figma-driven customer editor route остаётся scoped по URL tenant и валидирует PNG/JPEG/WebP до 5 MB. Employee upload требует `EmployeeProfileManagement.Edit`, как C# `EmployeeProfilePermissions.Profiles.Edit`; обычные employee GET сохраняют текущий tenant filter, а `EmployeeAvatarController` явно переключается в host tenant. Интеграция также проверяет замену и cleanup обычных uploads, upload tenant-клиентом своего профиля и отказ по чужому tenant path. Профильные lookup/create-by-existing-Identity endpoints и старые размеры страницы сотрудников перенесены. | Совместимость двух employee avatar scopes и legacy customer-upload semantics проверена через HTTP + PostgreSQL/S3 adapter. Fault injection для scoped customer upload проверяет компенсацию после DB metadata failure и durable cleanup job после отказа S3 PUT и компенсационного DELETE; отдельный worker integration повторяет public tenant-object job после DELETE failure и подтверждает backoff, снятие lease и последующее удаление. Старая операция намеренно не ставит cleanup job. Остаются реальный S3, cross-tenant матрица остальных customer GET/upload route, контроль лимитов и визуальное сравнение employee/customer profile screens с Figma. |
| B09 | ContractsAppService.GetListActiveServicePackagesByTenantIdAsync:146, GetListNotActiveServicePackagesByTenantIdAsync:171; CrudContractService.UpdateDetailsAsync:192 | Active/inactive catalogs preserve legacy soft-delete/date semantics. Active packages deduplicate by name without a specified order; C# `GroupBy(Name)` treats SQL `NULL` separately from the empty string; inactive packages subtract only the IDs left by that grouping, so a linked duplicate name can appear inactive. HTTP integration verifies duplicate names, null/empty names, package replacement dates, null/missing-contract no-ops, and trigger-maintained Contract/TenantProfile projections on add, replacement and final unlink. | Verify remaining package-link count/duplicate data edges, independent dates, range boundaries, all callers and related counters/Figma states; retain one server-backed projection for each caller. |
| B10 | TagsAppService: class-level Ticket plus method-level Ticket.Get/Create/Delete | В Nest совпадают grants каждого legacy метода. Найдено и устранено дополнительное Nest ограничение: старый сервис не загружает/проверяет Ticket при изменении TicketTag, поскольку связь не tenant-aware; пользователь с class-level Ticket и Ticket.Create мог привязать тег к заявке другого tenant, даже без Ticket.Get. Nest теперь сохраняет это legacy поведение после проверки grants. Остальные application/page операции всё ещё требуют полного grant-to-caller прохода. | PostgreSQL integration проверяет, что tenant с Ticket и Ticket.Create, но без Ticket.Get, не видит чужую заявку через details API, однако создаёт для неё tag link как старый TagsAppService. Продолжить таблицу прав для остальных сервисов. |
| B11 | NotificationAppService.GetNotificationStatusInfosListAsync и GetListAsync | Закрыто: Nest возвращает персональные Count, legacy list DTO с категорией и автором, фильтры/сортировки, detail и owner-scoped read. | Disposable PostgreSQL проверяет категории/статусы, unread/read/all counts, список и поиск, count по status ID, сохранение Seen и 404 для чужого уведомления; визуальное сравнение Figma остаётся открытым. |
| B12 | TicketStatusAppService.GetTicketStatusByCreatorIdAndTenantAsync / GetMyTicketStatusByResponsibleIdAsync / GetTicketFavoriteInfoAsync | Закрыто по backend count-контрактам: Nest реализует три раздельные legacy операции и учитывает public/private статус, host assigned/non-Answered ветку, tenant-wide ветку и персональное избранное. Ранее сформулированный пробел про единый statusCounts не соответствовал исходным API. Клиентский экран NEW теперь показывает общее число заявок и бейджи для шести категорий, вычисленные из tenant-scoped snapshot; визуальная проверка подтвердила расположение badge у «Мои заявки» и «Требует уточнения». Сотруднический Figma frame показывает число текущего фильтра в заголовке; отдельного списка специалистов на нём нет (он показан в макете администратора), но не показывает бейджи на вкладках; заголовок нового экрана теперь повторяет выбранный tab и `totalCount`. Остаётся живой browser walkthrough и сверка остальных состояний списка. | PostgreSQL integration сравнивает creator, host/tenant responsible и client/specialist favorite counts с прямыми запросами к БД; UI/Figma states остаются открытыми. |

Указанные пути источников начинаются с `KV.Server/src/KV.Server.Application/`,
кроме явно названных Web/PublicWeb. Номера строк — ориентиры текущей копии.
Это подтверждённый минимум оставшейся работы, не исчерпывающий список.

## Отдельные незакрытые блоки

### Identity и внешняя авторизация

Работают собственные cookie-сессии, старые Identity V2/V3 пароли, блокировка,
TOTP, административный сброс и обязательная смена пароля. Это не замена всего
ABP Account/OpenIddict. OIDC provider подключён с durable state и legacy client
registration, но его end-to-end client parity, logout/revocation и audience
остаются открытыми. NestJS реализует TOTP/email MFA при входе и самостоятельное
восстановление пароля; Next.js recovery-маршруты проксируют оба запроса в Nest.
SMTP-передача через общий outbox уже проверялась на тестовом сервере, но боевые
настройки ещё не переданы. Email MFA для customer-user с техническим
`Identity.Email` вида `@kv.system` маршрутизируется на подтверждённый контактный
email профиля; integration регрессия проверяет доставку и отсутствие письма на
технический адрес. Подтверждение email, настройка/отключение 2FA и recovery-коды
реализованы; отдельного phone-code contract в локальном исходнике не найдено,
а `RequireConfirmedPhoneNumber` выключен. Остаётся согласовать/проверить боевые
почтовые настройки. Нужно сопоставить
приложения/scopes/grants/claims, используемые старой установкой, и для каждого
нужного контракта реализовать совместимость или явно согласованную замену.
Проверить старое обратимое хранение
пароля на реальных параметрах encryption, не придумывать ключи/IV.

### Интеграции

Реальный S3 и доставка двух tenant.created событий через RabbitMQ подтверждены
на стенде. Disposable PostgreSQL fault-injection также проверяет точную семантику
старого `TenantCreatedDistributedEventHandler`: ошибка вставки профиля откатывает
только savepoint, логируется и поглощается, inbox фиксирует доставку, повтор
считается дублем. Это намеренный legacy behavior, не retry: исходный C# handler
ловит исключения и возвращается. Для `tenant.deleted` FK failure, напротив,
откатывает inbox и допускает повтор после удаления зависимой заявки. Проверены
повторы story/avatar S3 cleanup с backoff на disposable стенде. Worker queue также
проверяет живой lease, истёкший lease и конкурентный claim после состояния
оставленной задачи: ровно один из двух workers получает её после истечения lease.
Live RabbitMQ проверял только успешные доставки. Нужны восстановление очереди
и production failure replay. Disposable PostgreSQL integration проверяет два
пути после внешнего эффекта: запись `CompletedAt` отклоняется и job уходит на
retry либо состояние моделирует остановленный процесс с действующим lease.
В обоих случаях повторное идемпотентное удаление завершается успешно; во втором
job становится доступна после истечения lease (96/96 backend integration tests,
5 декабря 2026). Принудительное завершение отдельного OS-процесса не запускалось.

Производственный календарь не настроен на стенде: `POST /tickets/:id/type`
обращается к production-calendar.ru при промахе в `backend.work_calendar_cache`
и без `WORK_CALENDAR_TOKEN` возвращает 503. Проверить SLA на реальном ответе
провайдера, выходные/праздники, границы года и недоступность API. Интеграционный
тест подставляет только кэш календаря, не выдавая тестовые данные за проверку
внешнего провайдера. Дополнительно перенесены старые методы `GetCountDaysAsync`
и `GetHolidaysAsync` в Nest `GET /api/calendars/count-days` и
`GET /api/calendars/holidays`; первый требует `Calendar.Get`, второй — входа.
Проверены HTTP-контракты на тестовых датах, в том числе работающая суббота,
разделение выходных и будничных праздников и округление `Convert.ToInt32`.
Настоящий production-calendar и его границы года ещё не проверены.

Оба источника статей/новостей и JWT-переход во внешний ресурс имеют адаптеры,
но ещё требуют проверки пагинации, DTO, claims, подписи, срока действия и logout.
Пользователь отдельно разрешил перенос ровно пяти календарных/контентных настроек
в закрытый конфиг демосервера. В Git их нет. Проверка: старый календарь возвращает
403 из-за отсутствия оплаченной подписки; оба источника библиотеки — timeout.
Добавлен явный альтернативный провайдер `WORK_CALENDAR_PROVIDER=isdayoff`,
без автоматической подмены недоступного календаря обычными выходными.

### Исторический импорт и рабочие данные

Статус уточнён 4 декабря: `KvMigrationService` портирован в операторский Nest CLI
`import-legacy` как 13 упорядоченных фаз для 14 исходных операций. Доступны dry-run,
execute guard для полного прохода, пакетная обработка, повторный запуск и repair
ticket identity sequence. Disposable PostgreSQL tests проверяют каждую фазу,
связи и повторный импорт. Полный проход на реальном SQL Server и контрольные итоги
реального источника ещё не выполнены, поэтому перенос данных не подтверждён.

Новый `migrate` применяет Prisma migrations к одной общей PostgreSQL схеме,
`bootstrap` создаёт только начального host администратора/роль/grants. Старый
`ServerDbMigrationService` дополнительно мигрировал и seed-ил БД каждого tenant,
если были заданы отдельные connection strings; текущий shared-schema target этого
не поддерживает. `TenantProfileSeederContributor` был пустым, а статусные записи
`ContractSeederContributor` приходят из импортируемого TicketStatuses каталога.
`OpenIddictDataSeedContributor` создавал OAuth/OIDC scope и приложения; protocol
server теперь подключён через Nest, но импорт OpenIddict clients/grants и проверка
реальных token flows ещё не выполнены.
Отдельно определить судьбу tenants со своими БД и сравнить количество, ключи,
sequence, внешние ссылки, файлы и агрегаты до/после. Не запускать `init.sql`
поверх рабочей БД.

### Экспорты, чтение и объёмы

PDF/XLSX/ZIP проверены на демо. PDF — новое текстовое представление, не точная
старая печатная форма. Нужны сравнение колонок/периодов/фильтров, больших выгрузок
и состава файлов. Клиентский snapshot всё ещё загружает все доступные строки
заявок и договоров организации; серверная пагинация этих списков, конкурентные
изменения и повтор отправки после потери ответа остаются открытыми.

Снимок кабинета клиента перенесён в `GET /portal` NestJS и compatibility
`GET /api/v1/portal`: профиль и организация, сводные строки заявок, договоры с
пакетами/месячными лимитами и события. История и файлы заявки выдаются отдельным
scoped `GET /portal/tickets/:id/conversation` только при открытии карточки.
Клиентский репозиторий также отправляет редактирование профиля, отметку события,
загрузку/чтение tenant-аватара и материалы библиотеки через NestJS. Токены CMS
нужно передать в окружение развёртывания.

## Порядок завершения

1. B01–B05 и B10: побочные действия ответа, область менеджера, полное редактирование,
   составные операции, расчёты и права. Эти различия влияют на поведение ежедневно.
2. B06–B09 и B11–B12: полнота файлов, историй/слайдов, профилей, пакетов и счётчиков.
3. Identity/внешние контракты и рабочие данные; реальные доступы к провайдерам.
4. Интеграционная регрессия, конкурентность, сбои и проверка рабочих объёмов.
5. Только затем фиксировать завершение серверной части. Figma сверять отдельным
   UI-проходом; необходимые для экранов данные/действия должны иметь готовый API.

## Когда можно сказать «бэкенд полностью завершён»

- Для каждого бизнес-сценария старого Application + Razor/Page Models + domain
  указан новый сервис/API, права, tenant-область, валидация, побочные эффекты,
  транзакция и проверка. Технические методы отделены от пользовательских сценариев.
- Каждый пропуск закрыт; каждое намеренное изменение старого поведения явно
  зафиксировано и согласовано. Нет молча исчезнувших функций и фиктивно успешных API.
- Позитивные/негативные проверки охватывают клиента, коллегу, другого tenant,
  специалиста, менеджера, руководителя и администратора с реальными grants.
- Расчёты договоров, пакетов, лимитов, SLA и статистики совпадают на контрольных
  наборах, включая границы дат, удаление и повтор операций.
- Реальные интеграции и необходимые внешние auth-контракты проверены; worker
  восстанавливается после ошибок без потери обязательных бизнес-эффектов.
- Рабочие данные/файлы проходят репетицию переноса с проверкой количества,
  связей и контрольных итогов; понятен возврат на прежнюю версию.
- Production-образ проходит ту же проверку, что и исходники; build/typecheck/lint
  и релевантные тесты проходят; резервная копия действительно восстанавливается.

Количество зелёных тестов и smoke-сценариев само по себе не доказывает полноту:
каждый результат подтверждает только покрытые им контракты и пути.


## 4 декабря 2026 — staff-календарь и создание событий по Figma

Добавил `/calendar` по экрану Figma `471:16612`: месячная сетка, переключение
месяцев, карточки событий по дням и отдельное состояние формы с периодом,
названием, текстом и организацией (`471:15930` и `471:16612`). Создание идёт в
Nest `POST /events`; клиентская часть календаря по-прежнему отдельна.
Организации загружаются только для host-пользователя с правом создания;
селектор следует страницам API до `totalCount`, включает inactive и исключает
deleted. Tenant-пользователя сервер ограничивает его организацией.
Figma показывает диапазон дат, а старый `CalendarEvent` хранит один
`EventDate`, поэтому UI сейчас создаёт отдельное событие на каждый день периода.
Это пока вывод по дизайну, не подтверждённое legacy-правило; проверить исходное
ожидание multi-day событий и authenticated screenshot остаётся. Проверки после
изменений: frontend typecheck, ESLint изменённых файлов, 56/56 frontend tests,
production Next build с маршрутом `/calendar`; backend typecheck и
`format:check`; disposable backend runner — 96/96 unit и 48/48 PostgreSQL
integration, включая диапазон дат, tenant и отрицательные диапазоны.
Frontend `test:backend` после добавления постраничной загрузки: 49 passed,
32 database-dependent skipped; отдельная проверка собирает 2505 организаций из
трёх страниц, сохраняет inactive и отменяет запросы при закрытии страницы.

Создание периода перенесено в Nest `POST /events/range`: сервер валидирует
порядок дат и лимит 366 дней, применяет те же tenant/ticket/permission правила,
записывает все дни одним `INSERT` внутри транзакции. Это устраняет частично
созданные серии при сбое БД. Disposable PostgreSQL integration проверяет три
точные даты, tenant и отрицательные диапазоны.

## 4 декабря 2026 — поля создания сотрудника по Figma

Список сотрудников теперь ведёт на отдельный `/employees/new`, а не раскрывает
форму внутри таблицы. Вёрстку собрал по полученному screenshot Figma `463:15479`:
строки с горизонтальными разделителями, загрузка фото, поля ФИО/отдела/подписи,
личный и рабочий телефон, email, даты, одна роль, логин и временный пароль.
Карточка сотрудника позволяет менять эти поля; FIO использует исходное разбиение
по буквальным пробелам, как `EditEmployee.cshtml.cs`. Текущий пароль запрашивается
по кнопке только при `EmployeeProfileManagement.Create`; сохранение и загрузка
фото доступны только с `EmployeeProfileManagement.Edit`.

Отдел и даты сохраняются в `EmployeeProfile.ExtraProperties`, личный телефон —
в `AbpUsers.PhoneNumber`, рабочий — в `EmployeeProfiles.Phone`; редактирование
добавляет/удаляет только собственные ключи и сохраняет остальные свойства.
Каталог и XLSX берут отдел из профиля.

Проверки: backend/frontend typecheck, frontend lint, unit 93/93, disposable
PostgreSQL HTTP integration 48/48 и backend `format:check` прошли. Проверены
создание, список, XLSX, карточка, редактирование/очистка даты и сохранение новых
полей. Остались browser screenshot приложения, responsive состояния и правило
того, влияют ли даты приёма/увольнения на активность профиля.

Текущий инвентарь: 495 операций-источников, 377 `partial`, 107 `not-audited`,
11 `not-applicable`, 0 `complete`. Покрытие аудита — 388/495 (78,4%); это не
процент завершённого продукта, поскольку для `partial` ещё не подтверждён весь
паритет сценариев, прав, интерфейса и эксплуатации.

## 3 декабря 2026 — даты связи пакета с договором

Проверил `CreateContractServicePackageAsync`: C# записывает переданные start/end
как есть и не сверяет их порядок. Nest раньше блокировал связь с обратным
диапазоном. Убрал лишнюю проверку; PostgreSQL HTTP integration подтверждает
сохранение обеих точных дат. Также сверил чтение: старые активные пакеты клиента
фильтруются по сроку договора, не по датам связи пакета. Unit 91/91 и integration
47/47 прошли через disposable runner; форматирование проверено.

## 3 декабря 2026 — замена пакета услуги в договоре

Сверил `CrudContractService.UpdateDetailsAsync`: отсутствие `ServicePackageId` —
no-op, а при замене старый код удаляет первую связь и создаёт новую с датами
договора. Nest раньше удалял связь при `null` и делал delete до проверки нового
пакета без транзакции. Теперь `null` ничего не меняет, целевой пакет проверяется
до записи, а удаление/создание проходят атомарно. PostgreSQL HTTP integration
проверяет null, неизвестный ID с сохранением прежней связи, замену и даты.
`backend/tools/test-local.ps1 -Port 55527`: unit 91/91, integration 47/47;
`backend npm run format:check` проходит.

## 3 декабря 2026 — уточнение soft-delete для каталога пакетов

Пересмотрел прежнее предположение о soft-delete в активном каталоге. Хотя C#
методы явно фильтруют только TenantId, `Contract` наследует `FullAuditedEntity`,
а исходники отключают только `IMultiTenant`; стандартный ABP `ISoftDelete` остаётся
включён. Поэтому вернул `IsDeleted=false` в tenant active/inactive catalog queries.
Дополнительно проверил два `CrudCustomerAppService` active-package маршрута: оба
скрывают soft-deleted договор и его пакет. Исправленный disposable runner прошёл:
`backend/tools/test-local.ps1 -Port 55530`, unit 91/91 и integration 47/47 без
пропусков. Предыдущий прогон проверял ошибочное ожидание, его результат по
tenant catalog сценарию не использовать.

## 3 декабря 2026 — крайние состояния редактирования черновика заявки

Проверил tenant portal contract metadata по старому `EditCompose`: когда все
договоры истекли, API возвращает `draftContractsExpired=true` и не выбирает
единственный ID; когда остаётся один действующий договор, API возвращает его ID
и флаг истечения выключен. PostgreSQL HTTP integration временно меняет состояние
договоров и восстанавливает исходные даты/soft-delete значения в `finally`.
`backend/tools/test-local.ps1 -Port 55525`: unit 91/91, PostgreSQL integration
47/47 без пропусков. Осталась визуальная сверка состояния формы по Figma.

## 3 декабря 2026 — PDF-пакеты в печатной карточке заявки

Сверил `DetailsPreview.cshtml` с Nest PDF renderer. Пакеты услуг теперь берутся
из сериализованного снимка `Ticket.ServicePackages`, как в старом шаблоне; пустой
валидный массив использует первый активный пакет клиента (уникальный по имени),
а пустое поле и повреждённый JSON сохраняют отдельные legacy-сообщения.
Unit-проверки покрывают снимок, fallback, отсутствие и некорректный JSON.
Backend suite: 91/91; typecheck и `format:check` прошли. Точная верстка PDF и
визуальная сверка с Figma остаются открытыми.

## 3 декабря 2026 — производственный календарь на границе года

Сверил C# `WorkCalendarAppService`, Nest calendar service и Next compatibility
adapter. Нашёл и устранил расхождения: Next раньше загружал каждый год диапазона
и обе новые реализации кэшировали до следующего 1 января. Теперь все пути
выбирают только год `startDate`; TTL совпадает с C# формулой: текущее время плюс
интервал от `startDate` до 1 января следующего года. Backend unit 90/90 и frontend
disposable PostgreSQL integration 78/78 без пропусков проверяют границу года,
provider year, mapping, cache reuse и expiration. Backend/frontend typecheck,
backend `format:check`, frontend lint и `git diff --check` прошли. Настройка
реального provider token и визуальная Figma-сверка остаются открытыми.

## 3 декабря 2026 — ZIP-вложения заявок

Продолжена сверка legacy ZIP-операций. Имена записей используют исходный
`UploadedFile.FileName`; для архива всех файлов Nest сохраняет legacy-поведение
при ошибке чтения объекта: добавляет пустую запись с исходным именем и продолжает
архив. ZIP выбранной заявки и ZIP истории остаются fail-fast. Disposable
PostgreSQL integration проверяет имена файлов, видимость внутренних сообщений и
нулевой размер `missing.txt`, у которого есть метаданные/связь, но нет S3-объекта.
Проверки: 88/88 backend unit, 47/47 PostgreSQL integration, backend typecheck и
`format:check`; `git diff --check` прошёл (только предупреждения о переводах строк).
В матрице 495 source-method записей; ни одна не считается полностью подтверждённым
паритетом. Это не готовый процент миграции: список содержит методы-кандидаты,
а строки `partial` требуют дальнейшей сверки callers, прав, UI/Figma и runtime.

Профиль клиента по Identity ID и специалисты: старые `/api/v1/users/:id/profile`
GET/POST/PATCH теперь проксируются в Nest. Реализованы чтение и создание
`CustomerUserProfiles` по `IdentityUserId`, а PATCH синхронно меняет поля
`AbpUsers` и профиля в одной транзакции. Создание сериализовано блокировкой Identity
строки и сохраняет старую схему `Id = IdentityUserId`, tenant берётся у пользователя.
Отдельный `GET /users/specialists` воспроизводит `GetSpecialistsAsync`: host
CustomerUserProfiles, включая неактивных, с исключением удалённых identity users.
`GET /specialists` остаётся отдельным EmployeeProfiles directory для назначения
заявок, фильтрует неактивных и теперь обслуживается Nest вместо Next SQL. Проверки:
14/14 unit и 28/28 integration, backend/frontend typechecks, backend format:check.
Открыты точные DTO-навигационные данные и разница прав глобально авторизованных
Application методов с разрешениями legacy Next API.

## 2 декабря 2026 — пользовательский каталог и обновлённая матрица

`UsersAppService` из C# разобран по всем шести методам и добавлен в генератор
матрицы паритета. `LiveUsers` теперь передаёт фильтры по ФИО, должности,
организации и дате актуализации; поддерживает «Мои пользователи» через
`SearchResponsibleManagerId`, старую сортировку по ФИО и размеры страниц
10/25/50/75/100. Дата проверяется как ISO и сравнивается по UTC-дню, включая
проверки соседнего дня и некорректного ввода. `BlockUserAsync` и
`UnBlockUserAsync` используют ID профиля и корректно находят связанный Identity
ID даже при несовпадающих UUID.

Открытые отличия зафиксированы в `docs/identity-parity-audit.md`: Nest
ограничивает host-каталог host-пользователями, тогда как C# отключал
multi-tenancy; у `DeleteUserAsync` и `GetUserByIdAsync` отсутствуют явные
методные grants; блокировка в Nest дополнительно отзывает сессии и пишет
security log; нужно сравнить роли/гранты по умолчанию в C# Create и целевом
создании. Узлы списка, карточки и создания пользователя в Figma визуально ещё
не сверены.

Матрица содержит 495 операций: 129 `partial`, 366 `not-audited`. Проверено:
14/14 backend unit, 29/29 disposable PostgreSQL integration и 47/47 frontend
тестов; backend/frontend TypeScript, frontend ESLint и backend format checks.
Figma MCP `get_design_context` по-прежнему отвечает Starter rate limit, хотя
`whoami` показывает Pro/Dev; до восстановления чтения макетов визуальный паритет
не подтверждён.

## 2 декабря 2026 — управление ролями

Добавлена страница `/roles`: список ролей в своей области, создание, переименование,
удаление и редактирование grants по группам разрешений. Добавлен Nest endpoint
`PUT /access/roles/:id/permissions/replace`, атомарно заменяющий полный набор
явных grants с проверкой каталога, tenant-side и статических ролей; исходный
одиночный `PUT /access/roles/:id/permissions` сохранён. Экран доступен в
административной навигации по `AbpIdentity.Roles`; создание и карточка сотрудника
теперь выбирают роли из API через multi-select. Прямые `U` grants доступны отдельным
редактором на карточках сотрудников и пользователей клиентов; атомарная замена
`PUT /access/users/:id/permissions/replace` не меняет grants ролей.

Интеграция проверяет создание и замену grants роли/пользователя, эффективное
обновление permissions клиента, невалидное разрешение с сохранением старых grants
после отката, host-only permission на tenant-роли и запрет изменения системной
admin-роли. Проходят 14/14 unit, 29/29 PostgreSQL integration, 47/47 frontend tests,
оба TypeScript checks, ESLint и backend format. Figma-визуальная сверка и сравнение
всех встроенных ABP Identity краёв остаются открытыми.

## 2 декабря 2026 — активность договоров

Фильтр списка договоров `SearchByActive` сверен по `CrudContractService`: значение
`active` выбирает код статуса `complete`, любое другое непустое значение — все
остальные статусы; если передан `SearchStatusId`, старый LINQ применяет его после
фильтра активности, поэтому явный статус приоритетен. Селектор активности добавлен
в экран договоров; Nest сохранён с тем же приоритетом. Два unit-теста и HTTP
integration-проверки active/inactive/приоритета проходят. Frontend typecheck, lint
и 47 тестов прошли.

Сортировка `servicePackageName` реализована через первый linked package в порядке
составного ключа `ContractServicePackages`, затем сортировку имени и server-side
pagination. UI предлагает оба направления; HTTP integration проверяет asc/desc,
несколько пакетов на договор и договор без пакета. Последующий полный прогон после
очистки тестовых fixtures прошёл 29/29. Порядок `FirstOrDefault()` в SQL Server EF
выведен из ключа связи; исходный C# не задаёт `OrderBy`, поэтому точное поведение
старого SQL provider ещё требует фиксации через `ToQueryString`/SQL trace.

2 декабря перенесён модуль Stories: Nest покрывает management/client endpoints, S3 upload/download, image cleanup jobs и legacy URL proxy. Добавлены staff страницы списка историй и слайдов с CRUD, permission gating и загрузкой картинок; на клиентскую главную возвращены группы News/Services и просмотр слайдов. Integration на отдельной PostgreSQL: 16/16 unit, 29/29 integration; backend typecheck и format check прошли. Сценарии описаны в docs/stories-parity-audit.md. Точное визуальное сравнение с Figma всё ещё невозможно через текущий Figma MCP доступ.

## 3 декабря 2026 — создание договора из карточки клиента

Вкладка «Договоры» профиля клиента получила форму создания, соответствующую старому `Customers/CreateContractModal`: статусы ограничены текущим клиентом, по умолчанию выбирается `in progress`, даты по умолчанию — от текущего дня до того же дня через год; загружаются пакеты услуг, список тегов и пять типов лимитов. POST сохраняет договор, пакет, теги и положительные лимиты отдельными последовательными запросами, как старый обработчик. При частичном отказе UI явно сообщает, что договор уже создан, а дополнительные данные сохранены не полностью.

Матрица обновлена генератором: оба обработчика помечены `partial`, зафиксированы права (`Contract.Create`, `Contract.Edit`, чтение справочников) и неатомарный порядок side effects. `saveContractLegacySequence` вынесен в общий entity helper; 2 unit-проверки подтверждают payload, порядок отдельных POST, фиксированный порядок лимитов, пропуск нулевых лимитов и сохранение ID договора при частичном отказе. Frontend `typecheck` и targeted ESLint прошли. Уже имеющиеся PostgreSQL проверки покрывают отдельные contract/package/tag/limit endpoints; общий сценарий из браузера до PostgreSQL и Figma-визуальная сверка остаются открытыми.

## 3 декабря 2026 — глобальное создание договора

Общий экран `/contracts` приведён к старому `Contracts/CreateContractModal`: клиентский список теперь читается из `tenant-profiles/tenant-profile-list` (unpaged и под `TenantProfileManagement.Get`) и сортируется по ShortName; после выбора клиента форма показывает только его статусы. Пакет по умолчанию — первый в каталоге; теги выбираются из старого справочника множественным выбором вместо свободного текста. Клиентская и общая формы теперь используют один `saveContractLegacySequence`, который отправляет пакет, теги и положительные ограничения в порядке старого обработчика: НПА → закупки → торги → бухучёт → претензии. Вместо ошибочного запроса `take=500` форма получает полный список клиентов.

Целевые 2 unit-теста проходят, frontend `typecheck` и ESLint двух экранов прошли. Оба global `CreateContractModal` обработчика внесены в parity generator; остаются отдельный браузерный/PostgreSQL end-to-end сценарий и Figma визуальная сверка.

3 декабря `whoami` вновь подтвердил Pro и Dev seat, но новый запрос дизайн-контекста узла `429:13735` с screenshot вернул `You've reached the Figma MCP tool call limit on the Starter plan`. Создана новая file session; контекст и screenshot не выданы. Макет клиента остаётся визуально непроверенным.

## 3 декабря 2026 — дубли имён ограничений в статистике клиента

Сверено правило `ContractConstraintsByMonthDtoComparer`: сравнение и хеширование
используют только имя ограничения. В Nest статистика уже объединяет строки по
точному имени, сохраняя первый агрегат из заполненных строк до добавления
нулевых значений. PostgreSQL HTTP integration добавляет два типа `Часы` и
проверяет, что API возвращает одну заполненную строку (`MaxCount=10`, `Sum=4`).
Полный локальный прогон: backend unit 86/86, PostgreSQL integration 47/47;
Figma и покрытие всех вызывающих экранов остаются открытыми.

## 3 декабря 2026 — контрактное поведение при редактировании черновика заявки

Повторная сверка `PublicWeb/Pages/Tickets/EditCompose`: Razor не показывает
список договоров. Он передаёт скрытый ID только при единственном договоре;
при нескольких ID остаётся пустым, и `UpdateTicketDraftAsync` выбирает договор
с самой поздней датой окончания. При автоматическом выборе обновляются месячные
счётчики типа и раздела. В Nest отделил метаданные редактирования черновика от
каталога активных договоров новой заявки; форма черновика не показывает
селектор, передаёт ID только для одного договора, а при пустом ID backend
воспроизводит legacy fallback и счётчики. Сервер по-прежнему проверяет
tenant-владение черновиком и договорами.

PostgreSQL integration теперь проверяет, что договор со статусом `complete` и
будущей датой начала не доступен для новой заявки, но при публикации черновика
с пустым ID становится latest-finish fallback и получает счётчики типа/раздела.
Frontend repository test проверяет отправку `contractId: null` при публикации
черновика. Проверки: backend unit 86/86, PostgreSQL integration 47/47,
backend/frontend typechecks, backend `format:check` и ESLint целевых frontend-файлов.
Отдельно в Figma получен screenshot страницы деталей `139:456`;
следующий запрос формы `123:16337` в той же сессии снова вернул Starter MCP
call-limit, поэтому dedicated edit-state всё ещё ждёт визуального сравнения.

Продолжение переноса договоров: в старом `Customers/EditContract` можно менять
`CreationTime` (“Дата регистрации в ЛК”), а новая карточка договора показывала
дату, но не позволяла редактировать. Добавил поле в карточку, запрос
`PUT /contracts/:id` и Nest DTO/service. API принимает дату опционально: для старых
вызовов без поля сохранённая дата остаётся неизменной. PostgreSQL HTTP integration
проверяет ответ и значение в `Contracts`; сравнение выполняется по московской
календарной дате, так как колонка legacy `timestamp without time zone` хранит
локальное время и UTC-представление сдвинуто на три часа. Проверки после изменения:
backend unit 88/88, PostgreSQL integration 47/47, backend/frontend typechecks;
backend formatting прогнан.

ZIP-вложения: сверка старого `TicketFileAppService` показала, что .NET архив
использует `UploadedFile.FileName` как entry name, а Nest раньше добавлял GUID.
Удалил префикс ID; санитизация разделителей пути сохранена. PostgreSQL HTTP
integration теперь читает центральный каталог ZIP и проверяет точные имена для
архива одной истории и всей заявки, сохраняя проверку отказа клиенту на internal
history. `backend/tools/test-local.ps1`: 88/88 unit, 47/47 integration.

Фоновый пересчёт `UpdateCustomerStatusJob`: старый код активирует организацию,
если существует хотя бы один не удалённый договор с `ContractFinishDate >= now`;
`ContractStartDate` и код статуса не проверяются. Next.js worker использует тот же
предикат и выполняет set-based UPDATE при старте и по ежедневному расписанию
`UPDATE_CUSTOMER_STATUS_CRON` в `BUSINESS_TIMEZONE`. Integration проверяет будущую
дату начала при `complete`, просроченный и soft-deleted договоры, завершение задания
с одним запуском и пересчёт 105 организаций сверх старого batch-размера. В legacy
C# `Take(100).Skip(skip)` применяет Skip после Take, поэтому страницы после первой
ста пусты; новый worker намеренно исправляет эту ошибку и охватывает все организации.
`frontend npm run test:backend` на disposable PostgreSQL: 78/78, без пропусков.

## 3 декабря 2026 — изменение строки списания и display projection

Продолжил незакрытый B05. Проверка подтвердила, что SQL trigger при UPDATE
`TicketHoursSpentHistories.Spent` пересчитывает `ContractConstraintsByMonths.Sum`:
в проверенном сценарии после изменения строки сумма равна 8. Первичная новая
проверка ошибочно ожидала, что endpoint display вернёт ту же сумму. Сверка с
`TicketHoursSpentHistoryAppService.ToListDisplayConstraintTypesContractId` показала
отдельное legacy поведение: при interleaved типе ограничений C# удаляет последний
элемент списка вместо совпавшего; Nest сохраняет этот результат. Integration
теперь закрепляет дублированные значения `[3, 6]` до soft-delete истории, сохранение
месячного агрегата после soft-delete и display-сумму 5 после него.

Проверка через `backend/tools/test-local.ps1 -Port 55534`: unit 91/91,
PostgreSQL integration 47/47; baseline Prisma также создаёт схему и все legacy
triggers. Это закрывает проверку UPDATE spent-row в B05, но не весь раздел
статистики и не оставшиеся сценарии календарных границ, смены типа/раздела и
удаления договора.

## 3 декабря 2026 — ZIP вложений заявки и истории

Пересверил B06 с `TicketFileAppService` и Razor callers. Nest уже поддерживал
режимы `ticket`, `history` и `all`; тест закрепляет, что `ticket` содержит только
корневое вложение заявки, `history` — вложение выбранной записи, `all` — вложения
истории и заявки. Клиенту не выдаётся internal history. Нашёл оставшийся DTO
контракт: C# формирует имя ZIP по режиму (`attachments_yyyy_MM_dd_HH_mm.zip` для
истории, `{ticketId}_yyyy_MM_dd_HH_mm.zip` для заявки), а Nest выдавал случайное
имя. Nest теперь сохраняет legacy шаблоны в UTC; integration проверяет
Content-Disposition и содержимое ZIP по каждому scope. Полный disposable прогон
`backend/tools/test-local.ps1 -Port 55535`: unit 91/91, PostgreSQL integration
47/47; форматирование backend проверено.

## 4 декабря 2026 — менеджерский фильтр заявок и договоров

Сверил B02 с `TicketsAppService.GetTicketsListAsync`, `CrudContractService` и
Web `Tickets/Index.js` / `Contracts/Index.js`. Backend объединяет прямое назначение
`ResponsibleManagerId` и связи `TenantProfileManagers`; integration проверяет обе
связи для ticket и contracts, отсутствие совпадений для чужого manager ID и
согласованность items/totalCount. В старом DataTable `SearchParams` менеджер не
передавался, поэтому hidden Razor `ManagerId` не фильтровал обычный список.
Nest сохранил optional list filter, Contract UI передаёт выбранного менеджера.
Ticket Excel теперь добавляет manager ID из профиля текущего пользователя для
роли «Менеджер Отдела Продаж», не меняя обычный список. Contract Excel передаёт
активные query-фильтры списка. XLSX integration проверяет результаты для прямого
EmployeeProfile и дополнительного CustomerUserProfile менеджера с `searchName`;
frontend report-export unit проверяет сохранение фильтров в URL. Полный disposable
прогон: backend unit 91/91 и PostgreSQL integration 47/47; frontend typecheck,
targeted ESLint и report-export 3/3 прошли. Открыты Figma и браузерная сверка
экранов/экспортов и дальнейший аудит прав.

## Статус инвентаря на 4 декабря 2026

Матрица содержит 495 записей: 370 `partial`, 115 `not-audited`, 10
`not-applicable`, 0 `complete`. Значит, проверено/затронуто 380 из 495 записей
(76,8%), но это покрытие инвентаря, а не процент готового переноса: каждый
`partial` всё ещё содержит незакрытые caller-, Figma-, permission- или runtime-
проверки. Для полного статуса нужно закрыть эти остатки и добавить отдельный
weighted критерий по пользовательским сценариям и экранам.

## 4 декабря 2026 — список клиентов по актуальному Figma

Figma MCP снова выдал screenshot/render 1024×460 и high-fidelity context NEW
`370:934` для исходного фрейма 1920×861.
Сверил клиентскую таблицу и панель действий с `LiveCustomers`: порядок Excel и
создания, icon filter, search control, колонки и ширины, long name вместо short
name, горизонтальные package badges и нумерованная first/previous/next/last
пагинация приведены к макету. «Мои клиенты» и permission-gated удаление оставлены
в списке как существующие действия; Figma кадр их не показывает. Добавлены
локальные точные SVG для Excel/search/filter/active status из текущего Figma
context без использования временных Figma URL. Заголовок форматирует число по
локали `ru-RU`.

Проверки: frontend typecheck прошёл, targeted ESLint прошёл без ошибок,
frontend unit 56/56,
customer-directory query/export unit 3/3 и `git diff --check`. Браузерный screenshot
кодовой реализации ещё не сравнивался. Inactive marker теперь использует точный
локальный SVG из Figma-экрана шаблонов ответов; визуальная проверка локального
рендера и Figma-доказательства для дополнительных действий остаются открытыми.
Макет получен пока для одного экрана,
поэтому массовый Figma проход остаётся следующим крупным этапом.

## 4 декабря 2026 — макет списка шаблонов ответов

Получен high-fidelity context и screenshot NEW `461:14497`. Figma показывает
Excel, создание, фильтр, поиск, статус, название, текст, дату и edit action.
Общая legacy-таблица была существенно беднее, поэтому подключён отдельный экран
`LiveAnswerTemplates` с этими сценариями, backend-фильтрами и XLSX-экспортом.
Тексты остаются HTML и редактируются существующим rich-text editor; create/edit/
delete действия закрыты grants. Точные SVG Figma сохранены локально в
`frontend/public/design/new/answer-template-*.svg`.

Старый `AnswerTemplate` содержит только ID, заголовок и текст. Статус и дату
добавил аддитивно в `backend.answer_template_metadata`; миграция seed-ит старые
записи как активные с датой миграции, а новые записи меняются транзакционно.
Публичная legacy-схема остаётся неизменной, что проверяется отдельным deploy
integration. Следует подтвердить продуктовое правило статуса и дату для старых
шаблонов; сравнение browser screenshot, modal states и error mapping открыто.

## 4 декабря 2026 — список сотрудников по Figma

Получен screenshot/high-fidelity context NEW `461:14896`. Экран переведён с
простого списка сотрудников на Figma-структуру: Excel, создание, фильтр и поиск,
статусный маркер, ФИО, подпись, отдел, телефон, день рождения и 10 записей на
странице. Nest поиск теперь объединяет ФИО, должность, телефон и email;
фильтр применяет активность Identity пользователя. Отдел — дополнительное поле
нового макета, теперь хранится в `EmployeeProfile.ExtraProperties` и выгружается
в XLSX; оно отсутствовало в старой модели EmployeeProfile и DTO.
Локальные точные SVG для Excel/filter/search/active/inactive сохранены как
`frontend/public/design/new/employee-*.svg`.

Открыты сравнение реального browser рендера с Figma, запросные фильтры по
отдельным колонкам и экспортный предел 100 строк текущего UI-link helper.

## 4 декабря 2026 — создание обращения клиента

Сверены `Compose.cshtml`/`Compose.cshtml.cs` с формой нового портала. Исправлен
ранее неполный редактор: markdown-маркеры в textarea заменены общим безопасным
HTML WYSIWYG редактором, используемым и в экранах ответов; теперь доступны
форматирование, списки, таблица, цвет и вставка изображения. Выбор вложений
разрешает любые типы файлов как старый `input[type=file]`, показывает ошибки
при превышении лимита 50 МБ суммарно и предела Nest в 30 файлов. Добавлена
валидация пустого текста при отправке. Матрица теперь содержит 372 `partial`,
113 `not-audited`, 10 `not-applicable`, 0 `complete`: покрытие инвентаря
382/495 (77,2%), что не является процентом завершённого переноса.

Frontend typecheck, targeted ESLint и `git diff --check` прошли. Сквозная
проверка в браузере/Figma и полная сверка error состояний ещё требуются. В
`EditCompose` старый экран не даёт удалить уже сохранённые вложения; новый экран
сохраняет то же поведение, а удаление локально выбранных файлов доступно.

## 4 декабря 2026 — публикация черновика клиента

Сверены оба обработчика `EditCompose.cshtml.cs` с существующей формой Next:
редактирование чужого/не-черновика отклоняется Nest, публикация меняет Draft на
New, обновляет SLA и метаданные, пишет историю и добавляет новые файлы, сохраняя
старые. В legacy Razor прямой POST того же tenant к чужому ID не проверяет
CreatorId в методе приложения; Nest требует совпадения автора и tenant, то есть
закрывает этот путь строже. Это hardening нужно сохранить. Точный выбор
просроченного договора, пустой/единственный ID договора и месячные счётчики уже
покрыты PostgreSQL integration, описанной выше. Остались browser/Figma проверка
и полная сверка статусных/error состояний.

Матрица после аудита: 374 `partial`, 111 `not-audited`, 10 `not-applicable`,
0 `complete`; покрытие инвентаря 384/495 (77,6%).

## 4 декабря 2026 — правила сервиса в форме обращения

Источник `RulesModal.cshtml` содержит пустое тело, заголовок «Правила сервиса»
и кнопки Save/Cancel; обработчик `OnGet` — no-op. Новый портал ранее показывал
придуманные правила и пометку о демонстрационном тексте. Удалил эту заглушку и
восстановил фактический пустой модальный экран и закрывающие действия; реального
текста правил в legacy-репозитории нет.

Матрица: 375 `partial`, 110 `not-audited`, 10 `not-applicable`, 0 `complete`;
385/495 (77,8%) — покрытие инвентаря. Макет модального состояния и поведение
в работающем браузере ещё нужно сверить.

## 4 декабря 2026 — полное обновление заявки через application API

В `docs/backend-completion-audit.md` находился устаревший пункт B03: Nest уже
реализует legacy `TicketsAppService.UpdateTicketAsync` по `PUT /tickets/:id`.
Сверил DTO, grants, ссылки, visibility scope, SLA и транзакционные поля; выяснил,
что штатный Razor `EditModal.OnPost` закомментирован и не сохранял форму.
Усилил PostgreSQL regression: валидный полный PUT клиента отклоняется 403, а
обновление со SLA 2 часа даёт deadline в пределах ±5 секунд с пустым holiday
cache; все поля DTO и `LastModifierId` также проверяются.

`backend/tools/test-local.ps1 -Port 55547` прошёл: unit 91/91, PostgreSQL
integration 47/47. В этой проверке реальный calendar-provider не вызывался; его
production boundary остаётся отдельной задачей.

## 4 декабря 2026 — runtime migration и importer SQL Server

Аудит `ServerDbMigrationService.MigrateAsync` выявил устаревший вывод, будто
`KvMigrationService` не перенесён. Код уже есть: операторский CLI выполняет 13
зависимых фаз для 14 исходных операций; dry-run, явный `--execute`, порядок,
sequence repair и безопасный повтор покрыты unit и PostgreSQL integration.
Остаток — production SQL Server и контрольные итоги реальных данных.

Новый startup разделяет Prisma schema migration и первоначальный host bootstrap,
используя одну PostgreSQL схему с tenant IDs. Старый DbMigrator мог дополнительно
обслуживать отдельные tenant connection strings — эта топология не поддержана и
требует инвентаризации, если она используется. Старый `OpenIddictDataSeedContributor`
создаёт три приложения и scope; прежняя заметка ошибочно считала `Server_App`
из appsettings/test-console четвёртым приложением. OIDC runtime теперь подключён
в Nest, но реальные flows/claims/client compatibility остаются явным пробелом.

Матрица после уточнения: 377 `partial`, 107 `not-audited`, 11
`not-applicable`, 0 `complete`; покрытие инвентаря 388/495 (78,4%).

## 4 декабря 2026 — экспорт списка клиентов

Проверка цепочки `customerDirectoryExportHref` → Nest report выявила, что
backend отбрасывал фильтры региона, пакета, фамилии и ID ответственного,
переданные активным списком. Mapping отчёта сохранён для всех фильтров текущего
UI. PostgreSQL integration проверяет строки XLSX по поиску и менеджеру, включая
случай несовпавшего ID. Backend disposable run прошёл: unit 91/91,
PostgreSQL integration 47/47, `format:check` прошёл. Вопрос строгого паритета
с legacy Excel caller для новых UI-фильтров открыт и отмечен в
`docs/customer-parity-audit.md`.

## 4 декабря 2026 — OIDC runtime и Authorization Code journey

Подключён `oidc-provider` к Nest и PostgreSQL adapter-у. Зарегистрированы
`Server_Web`, `Server_PublicWeb`, `Server_Swagger` с callback URI и flows,
проверенными в `OpenIddictDataSeedContributor`; discovery выдаёт `/connect/*`
адреса относительно заданного issuer. Добавлены custom login/consent interaction,
переиспользующая Identity login policy, и account claims, повторно проверяющие
активность и подтверждения пользователя. Новый runtime требует внешние signing
JWKS, cookie key и client secrets; legacy secret значения не используются.
HTTP flow test проверяет login interaction, S256 PKCE, обмен кода, UserInfo и
отказ replay; конфигурация scopes исправлена по результату этой проверки. TTL
access token 1h, identity token 20m, authorization code 5m и refresh token 14d
сверен с default OpenIddict settings. Disposable PostgreSQL прогон подтвердил
настоящий Nest/provider flow и durable models; весь test-local завершился с
93/93 unit и 48/48 integration, форматирование прошло. Production client
configuration, refresh/revoke/logout, remaining claims, verification endpoint,
отзыв grants после изменений учётки и реальные клиенты остаются открытыми.

## 4 декабря 2026 — Figma: справочник сотрудников и OIDC resource scope

Повторно прочитаны актуальные макеты NEW Figma для списка сотрудников
`461:14896` и создания сотрудника `463:15479`; MCP вернул code context и
скриншоты. В списке макет показывает отдел сотрудника, хотя `EmployeeProfile`
и его legacy DTO не имеют такого поля. Nest directory теперь строит этот столбец
по host `AbpUserOrganizationUnits` → `AbpOrganizationUnits`, исключает удалённые
и tenant-specific подразделения и сортирует несколько названий. PostgreSQL
integration назначает тестовому сотруднику два отдела, включая soft-deleted,
и проверяет, что API возвращает только активный host-отдел.

OIDC consent handler теперь сохраняет запрошенные resource scopes, включая
повторное использование существующего grant. Сверка node-oidc-provider показала,
что `Server` — resource scope: access token для него должен быть JWT с
`aud=Server`, а отдельный opaque token без этого resource нужен для UserInfo.
Unit и настоящая PostgreSQL integration проходят оба пути отдельно, проверяют
PKCE, consent, UserInfo, durable provider models и запрет replay кода.

Проверки: `npm run typecheck`, компиляция backend tests и полный disposable
`backend/tools/test-local.ps1 -Port 55544` прошли: 93/93 unit и 48/48
integration. Общая матрица не получает статус `complete`: browser screenshot
вёрстки Figma, оставшиеся состояния создания сотрудника, реальные OIDC clients,
refresh/revoke/logout и остальные непроверенные сценарии ещё открыты.

## 4 декабря 2026 — Figma: создание договора клиента

Получены screenshot и high-fidelity design context NEW узла `433:15132` под
аккаунтом Pro/Dev. Сверка с legacy `CreateContractModal` показала, что клиентскийпрофиль до этого создавал договор только короткой inline-формой; перенёс flow на
отдельный `/customers/[id]/contracts/new` с customer side panel, пакетом,
статусом по legacy default, тегами, лимитами и кнопкой отмены.

Добавил ввод и Nest persistence payer и `CreationTime`, которые видны в макете;остальные side effects остались раздельными и в исходном порядке:
contract → package → tags → nonzero limits. Панель показывает реквизиты клиента,
пакеты и подведы из API. Вкладка договоров восстанавливается после Cancel.
Подпись даты между началом и выбором пакета неоднозначна; пока трактую её как
`ContractFinishDate` и оставляю пункт открытым.

Проверки на этом изменении: frontend typecheck/lint и production build прошли;frontend backend suite — 49 passed, 32 DB-gated skipped; backend typecheck и
unit — 97/97 passed, в том числе сохранение registration date/payer. Матрица
пересобрана на 495 строк, статусное распределение не меняется: 377 partial,
107 not-audited, 11 not-applicable. Авторизованный browser-to-PostgreSQL проход и
сравнение реального browser screenshot с Figma пока не сделаны.

Проверка 4 декабря: HTTP интеграционный тест создания договора теперь проверяет
плательщика и дату регистрации и в HTTP-ответе, и непосредственно в PostgreSQL;
при PUT плательщик передаётся явно согласно legacy DTO replacement semantics.
Полный `backend/tools/test-local.ps1 -Port 55641` прошёл: 97/97 unit и 48/48
integration. Статусы матрицы не меняются; доказательство записи в PostgreSQL
закрывает только этот сценарий и не переводит весь раздел или перенос в complete.

## 4 декабря 2026 — parity staff Stories

Сверил шесть Razor page models Stories и формы с Nest API и текущим менеджером.
Исправил несовпадения в интерфейсе: группа теперь News/Services, новая история
по умолчанию Archived (enum 0) и с порядком 1, слайд получает порядок 1;
обложка/слайд необязательны, а поле принимает относительные URL загруженных
изображений. Nest теперь сохраняет null URL и принимает создание с пропущенными
необязательными значениями, как legacy DTO. HTTP PostgreSQL test подтверждает
создание истории без обложки.

Проверки: disposable backend — 97/97 unit и 48/48 integration; backend
typecheck/format check; frontend typecheck, targeted ESLint, 56/56 frontend tests
и production build прошли. В матрице все 10 Stories Razor операций переведены из
`not-audited` в `partial`; всего сейчас 387 `partial`, 97 `not-audited`, 11
`not-applicable`, 0 `complete`. Инвентарь рассмотрен на 398/495 (80,4%), включая
11 пунктов `not-applicable`; browser walkthrough и сверка story manager с Figma
остаются открытыми.

## 4 декабря 2026 — экран профиля пользователя клиента

В профиль `/customers/:id/users/:userId` добавлен отдельный режим просмотра по
NEW Figma `407:15032`: сводка пользователя, действия профиля, организации справа
и таблица заявок с поиском/страницами. Заявки запрашиваются по связанному
`IdentityUserId` и организации. Редактирование осталось отдельной формой; для
организационной карточки значения безопасно преобразуются из API DTO. Обновлён
customer parity audit: Figma показывает онлайн-индикатор и оценку пользователя,
но источник и сохранение этих значений в legacy пока не подтверждены — UI не
подделывает их.

Проверки после изменения: frontend typecheck, targeted ESLint и 67/67 frontend
tests; disposable backend 97/97 unit и 48/48 PostgreSQL integration прошли.
HTTP сценарий подтвердил PascalCase DTO, combined tenant/Identity/subject query
и выбранный Figma sort. Production build прошёл, `git diff --check` не нашёл
ошибок форматирования.
Матрица из 495
исходных операций сейчас содержит 395 `partial`, 89 `not-audited`, 11
`not-applicable`, 0 `complete`; рассмотрено 406/495 (82,0%). Этот процент —
покрытие аудита, не готовность переноса; ни одна строка пока не сертифицирована
как полностью совпадающая по логике, UI и эксплуатации. Browser walkthrough и
responsive visual comparison остаются открытыми.

## 4 декабря 2026 — ticket table в профиле пользователя клиента

Прослежен legacy caller `EmployeeDetailsTicket.js` →
`TicketsAppService.GetTicketsListAsync`: он передаёт `IdentityUserId`, применяет
опциональные `TenantId`/search filters, а DataTable открывает 10 строк. В Nest
таблица запрашивает host `/tickets` с tenant + linked identity ID; UI поиск
передаёт тему либо числовой ticket ID отдельными поддержанными legacy-полями.
Добавлена PostgreSQL HTTP проверка совместного сочетания tenant, пользователя,
темы и сортировки.

Figma показывает 6 колонок (статус, номер, тема, метка, дата создания, дата
закрытия) и новые заявки сверху; NEW профиль следует этим макету и порядку
`creationTime desc`. Исходная Razor-страница показывает 5 колонок и задаёт
`code asc`. В ней также есть поле поиска, но `EmployeeDetailsTicket.js` его не
подключает; новый экран делает поиск по теме/номеру рабочим. Оба исходных
расхождения остаются записанными как открытый parity difference, а не
объявлены совпавшими.

Источник профиля не предоставляет online/presence и user-rating fields, и
legacy `DetailsEmployee` не содержит этих операций; это остаётся открытой
проверкой Figma-only данных и поведения. Компонентный query builder проверен
двумя frontend unit tests; после интеграционного сценария запускались typecheck
и targeted ESLint.

## 4 декабря 2026 — distributed tenant lifecycle

Сверены `TenantCreatedDistributedEventHandler` и
`TenantDeletedDistributedEventHandler` с RabbitMQ bridge. Создание вставляет
профиль tenant только при отсутствии; удаление в legacy физически удаляет
`TenantProfile`. Nest consumer теперь также выполняет физическое удаление;
вставка inbox ID и операция находятся в одной PostgreSQL транзакции, поэтому
ошибка restrictive FK не подтверждает сообщение и оставляет возможность
повторной доставки. Отдельная операция `CrudCustomerAppService.DeleteAsync`
остаётся другой: она soft-delete-ит профиль компании и сама не удаляет
`AbpTenant`.

Добавлены два handler-а в генератор матрицы как `partial`. Старый staging-аудит
подтверждает две доставки `tenant.created`, но новая savepoint-обработка ошибок
на стенде не перепроверялась. Handler логирует ошибку вставки и подтверждает
inbox в той же семантике catch-and-log, что и C#; интеграционный тест вызывает
ошибку PostgreSQL через недопустимый NUL в имени и проверяет отсутствие
частично созданного профиля. `TenantProfile` не реализует `IMultiTenant`,
поэтому `ICurrentTenant` не добавляет фильтрации при вставке в общей БД.
Disposable PostgreSQL frontend backend suite прошёл 83/83 без пропусков,
включая логирование ошибки insert с фиксацией inbox, физическое удаление,
rollback inbox при restrictive FK и retry после удаления зависимой заявки;
frontend typecheck прошёл.

Матрица после этого прохода: 397 `partial`, 87 `not-audited`, 11
`not-applicable`, 0 `complete`; рассмотрено 408/495 (82,4%). Это охват аудита,
не процент готовности переноса.

## 4 декабря 2026 — управление статусами договоров

Добавлена отсутствовавшая страница `/contract-statuses` с title-ascending
сортировкой, 10-строчной пагинацией и действиями, ограниченными grants
`ContractStatus.Create/Edit/Delete`. Create/edit сохраняют исходные обязательные
поля `Title` и `Code`, их 20-символьную форму-валидацию, вызывают существующий
Nest CRUD и отображают ошибки; удаление подтверждается до физического DELETE.
Dropdown-ы договора оставлены на отдельном raw-list endpoint
`/catalogs/contract-statuses`.

Integration проверка дополнена сравнением списка Nest `totalCount` и порядка
названий с PostgreSQL `ORDER BY Title`; существующие сценарии проверяют
create/update/delete, а API проверяет permissions. Backend unit suite прошёл
97/97, PostgreSQL integration — 48/48; frontend typecheck и targeted ESLint
прошли. NEW Figma отдельного экрана настройки статусов не содержит, поэтому
матрица остаётся `partial` до проверки модальных состояний и определения
дизайн-эквивалента.

Актуальная матрица: 401 `partial`, 83 `not-audited`, 11 `not-applicable`,
0 `complete`; рассмотрено 412/495 (83,2%). Это охват аудита, не процент
готовности переноса.

## 4 декабря 2026 — источник presence и оценки пользователя

Повторно сверены NEW Figma `407:15032` и legacy customer/profile/ticket source.
`CustomerUserProfile` и `CustomerUserProfileDto` не имеют last-seen или
user-rating данных; legacy `Ticket.Rating` относится к отдельной публичной
оценке заявки и не имеет агрегации по пользователю. Старый ticket details
показывает статический `status_online_false`, а не текущее присутствие.
Figma «Оценить пользователя» (`419:16327`) экспортируется как `<a>` без `href`
или перехода. Не стал выдумывать источник и команду записи; оба элемента
записаны как Figma-only gap с открытым продуктовым контрактом.


Уточнение после сверки Figma: список `398:13640` содержит пять колонок, без рейтинга. `TenantProfileDisplayName` — название клиента, а не activity theme пользователя; этот столбец пока пустой. Профильный рейтинг находится в шапке `407:15032`; по комментарию Figma `1975579298` клик открывает окно комментария `419:16303` с пятью звёздами, комментарием и отправкой. Это отдельная Figma-only функция, сейчас переносится отдельно от ticket rating.

## 5 декабря 2026 — форма создания клиента по Figma

Сверен NEW кадр `370:14382` с `/customers/new` на разрешении 1920×1670.
Геометрия панели подтверждена браузером: x=240, y=203, ширина 1650 px;
обычные поля идут от x=549 до x=1680, вложенные поля контакта от x=761.
Поле «Подведы» теперь совпадает с макетом: поиск по названию через Nest
`GET /customers?searchStr=...`, debounce 250 мс, выбор только существующей
организации; кнопка активна при ровно одном точном совпадении. API хранит ID,
поэтому произвольное введённое название не отправляется. Редактор отдаёт имена
сохранённых связей, чтобы чипы не заменялись UUID при повторном открытии.

Проверки: frontend tests 96/96, typecheck, targeted ESLint и production build; backend unit 104/104 и
PostgreSQL HTTP integration 48/48. Тест расширен на сохранение `subordinateIds`
и round-trip названий. Браузерная проверка вьюпорта проведена на 1280, 950,
650 и 390 px: горизонтального переполнения нет, узкая форма складывается в одну
колонку. Проведён authenticated UI-to-PostgreSQL сценарий на отдельной
одноразовой базе: тестовый host admin вошёл, `POST /api/nest/customers/editor`
вернул `201`, новая карточка открылась, а SQL-проверка подтвердила tenant,
названия, адрес, профиль контакта и его Identity user.

Сквозной прогон выявил пропущенные SQL runtime migrations `004`–`006` в
`backend/tools/local-postgres.ps1`: frontend login падал на отсутствующей
`NextLoginAttempts`. Скрипт теперь идемпотентно накатывает эти миграции после
legacy baseline, в том числе при повторном запуске существующей локальной базы.
Строки матрицы не переведены в `complete`; глобальный статус остаётся
470 `partial`, 25 `not-applicable`, 0 `complete`.

## 5 декабря 2026 — OIDC RP вход и выход клиентского кабинета

Перенесён legacy `OnPostLoginAsync` как полноценный OIDC relying party для
`Server_PublicWeb`. `/api/auth/oidc/start` запускает confidential Authorization
Code flow с S256 PKCE, state и nonce; транзакция хранится в зашифрованной
AES-GCM HttpOnly cookie с 10-минутным TTL. `/signin-oidc` проверяет issuer,
подпись ID token, state, nonce и PKCE через `openid-client`, сверяет UserInfo
subject и только затем создаёт локальную 12-часовую сессию для соответствующего
активного Identity пользователя и tenant. Возврат после входа ограничен
same-origin путями. Клиентский экран больше не отправляет пароль в прямой
локальный login endpoint; он начинает настроенный OIDC flow.

Выход удаляет локальную сессию и передаёт зашифрованный ID-token hint на
RP-initiated logout. State проверяется на `/signout-callback-oidc`; сохранённый
локальный return URL восстанавливается. То же поведение добавлено для legacy
`/custom-account/SignOff`. Следовательно production должен иметь совпадающие
`OIDC_SERVER_PUBLICWEB_ROOT_URL` и внешний origin приложения, действующие
client secret/cookie key, discovery issuer и зарегистрированные callback URI.

Проверки: frontend typecheck, targeted ESLint, `npm test` 99/99 и Next production
build прошли; build включает `/api/auth/oidc/start`, `/signin-oidc` и
`/signout-callback-oidc`. RP protocol test запускает локальный issuer и проходит
discovery, code exchange, S256 verifier, RSA ID-token signature, state/nonce,
UserInfo subject, logout URL; отрицательные сценарии отвергают state/nonce и
UserInfo subject mismatch, а remote HTTP issuer блокируется. Session bridge test
проверяет хэширование сессионного token, tenant scope и отказ для блокированной
учётной записи или tenant. Backend unit suite после исправления Express test
adapter прошёл 104/104, включая проверку Figma login assets и CSP. Остался
сквозной browser→Next route→реальный Nest provider→PostgreSQL session/logout
прогон и production callback-origin verification; до него обе строки входа
остаются `partial`.

## 5 декабря 2026 — компактное создание клиента

В живой таблице клиентов добавлена отдельная кнопка и диалог `CreateCustomerModal`.
Поля и обязательность повторяют Razor-модель; email остаётся логином
администратора, контактный пользователь создаётся без имени/должности, форма
сохраняет отдельный ответ `204` и показывает ошибки/успех. Видимость кнопки
ограничена одновременным наличием `CustomerManagement.Create` и
`EmployeeManagement.Create`; backend guard независимо требует оба разрешения.

Проверки: frontend `npm test` 108/108, typecheck и targeted ESLint прошли.
`backend/tools/test-local.ps1 -Port 55679`: 106/106 unit и 49/49 HTTP
integration. Интеграционный сценарий теперь отдельно подтверждает запрет tenant
пользователю (403), успешный ответ 204, email-as-login/no-name projection,
seed статусов/role/grants/outbox и откат при равенстве email/пароля. Точный
браузерный проход диалога и сравнение старой модалки по геометрии ещё открыты;
NEW Figma отдельный кадр для старого компактного окна не подтверждает, поэтому
матрица оставляет эти строки `partial`.

## 5 декабря 2026 — браузерная проверка компактной модалки

На отдельной БД `consulting_lk_ui_check_v2` и headless Chrome проверен вход
тестового host admin, видимость кнопки и весь успешный путь из UI. Submit
прошёл через Next proxy в Nest, получил `204`; UI закрыл окно, показал «Клиент
создан» и обновил список. PostgreSQL подтвердил организацию, исходное
контактное поле (включая намеренно невалидный email-формат), профиль и Identity
без имени/должности, login=email, четыре договорных статуса, роль `Клиент`, 11
grants и `tenant.created` outbox job. Равный email/пароль остановлен на UI без
сетевого запроса; Escape закрывает окно.

Desktop screenshot на 1920×1670 выявил, что native dialog раскрывался в левом
верхнем углу. Добавлены `position: fixed`, `inset: 0`, `margin: auto`; после
production rebuild окно измерено как `(480, 517.5, 960×635)`. На 390×844 окно
имеет одну колонку и не вызывает горизонтальный overflow. Матрица остаётся
`partial`: точная геометрия старого Bootstrap modal и проверка скрытия кнопки у
не-host/non-admin пользователя ещё открыты. Общие текущие статусы: 469
`partial`, 26 `not-applicable`, 0 `complete`.

## 5 декабря 2026 — частичные разрешения компактного создания

Проверка видимости кнопки выделена в отдельную функцию и покрывает отсутствие
прав, каждое право по отдельности и оба права вместе. HTTP интеграционный тест
создаёт host пользователя только с `CustomerManagement.Create`, подтверждает,
что `EmployeeManagement.Create` не выдано, и получает `403` на прямой POST
`/customers/compact-modal`. Это закрывает серверную проверку частичного набора
прав; точная геометрия старой модалки и визуальная проверка button visibility
для различных ролей остаются открытыми.

## 5 декабря 2026 — tenant scope avatar reads

Повторная сверка `EmployeeProfileAppService.GetAvatarByEmployeeIdAsync` и
`EmployeeAvatarController.Avatar` показала два разных контракта: обычный
Application lookup работает в текущем tenant scope, а legacy controller
явно переключается в host scope. Nest `/employees/:id/avatar` и
`/employees/by-identity/:id/avatar` теперь проверяют tenant пользователя и
возвращают default avatar для чужого tenant; `/employee-avatar/avatar`
сохраняет host-wide поведение только своего отдельного compatibility route.
Интеграция проверяет оба REST URL под tenant session и подтверждает, что
authenticated tenant всё ещё получает host avatar через legacy controller.

Проверки `backend/tools/test-local.ps1 -Port 55681`: 106/106 unit и 49/49 HTTP
integration, включая PostgreSQL runtime migrations и локальный HTTP S3 adapter.
Задача B08 не закрыта: остаются customer avatar edge cases, storage outage/
cleanup failures и Figma сверка профилей.

## 5 декабря 2026 — компенсация ошибки customer avatar

К customer avatar HTTP integration добавлен fault injection: PostgreSQL trigger
отклоняет вставку `UploadedFiles` после успешного S3 PUT. Проверка получает HTTP
500, сверяет, что объект удалён из S3, а прежний `UserAvatarFileId` и байты
аватара остались неизменными. Затем S3 adapter сохраняет объект и возвращает
403, а компенсационный DELETE тоже возвращает 403. Nest теперь включает PUT в
тот же compensation handler: HTTP отвечает 500, старый аватар остаётся активным,
метаданные нового файла отсутствуют, а `file.delete-if-unreferenced` job
сохраняет ID, tenant и контейнер orphan-объекта для повтора. Тест проверяет
контракт задания, но не запускает worker на этом конкретном сценарии.
`backend/tools/test-local.ps1 -Port 55691` прошёл: 106/106 unit и 49/49 HTTP
integration. Открыты прогон именно этого job через worker, реальный S3 и его
восстановление, граница размера файла, legacy storage key и Figma-поведение.

## 5 декабря 2026 — legacy customer avatar endpoint

По `CustomerUserProfilesAppService.UploadAvatarAsync` восстановлен старый
conventional-controller маршрут `POST /api/app/customer-user-profiles/upload-avatar/:profileId`.
Он принимает multipart-поле `request` и только требует authentication, без
EmployeeManagement/UserManagement grant; lookup профиля не фильтрует tenant,
а object key всё ещё использует tenant вызывающего. Маршрут намеренно разделён
с новым customer-user editor upload, который остаётся tenant-scoped и валидирует
изображения. В тесте tenant-пользователь без edit grants загружает произвольные
байты; host-пользователь также загружает tenant profile, подтверждая исходную
область поиска и host blob key. Старый метод не удаляет прежние blobs.

Текущий вариант проверен полным runner на отдельной PostgreSQL/S3 test harness:
106/106 unit и 49/49 HTTP integration прошли после добавления cross-tenant
сценария. Матрица B08 останется `partial` до реальной S3 аварийной
репетиции, проверок прочих avatar routes и Figma-сверки профилей.

## 5 декабря 2026 — worker retry customer-avatar cleanup

Worker integration покрывает `file.delete-if-unreferenced` для tenant public
object: первая попытка после injected S3 DELETE failure освобождает lease,
записывает ошибку и backoff; повторная после восстановления S3 удаляет объект
и закрывает задачу. Nest HTTP integration отдельно подтверждает создание
durable job с тем же payload форматом после отказа PUT и компенсационного
DELETE. Полный disposable PostgreSQL frontend backend suite
`database/tools/verify-backend.ps1 -Port 55693` прошёл 91/91. Первый прогон
обнаружил пропущенный ответ в строгом mock для `POST /tickets/:id/rating`;
маршрут добавлен в fixture, повторный прогон прошёл целиком. Единый сквозной
тест одного job от Nest failure до worker завершения и реальный S3 остаются
открытыми.

## 5 декабря 2026 — ключ customer avatar и текущая матрица

Повторная сверка `DefaultS3BlobNameCalculator`, `S3CompatibleBlobProvider` и
нового `objectKey` подтвердила совпадение формата ключей `host/{id}` и
`tenants/{tenantId}/{id}`; HTTP integration уже проверяет сохранённые ключи для
tenant- и host-caller. Старый сервер и оба новых S3-адаптера теперь имеют
одинаковый default bucket `kv-public`; `S3_PUBLIC_BUCKET` переопределяет его,
если старый сервер использовал кастомное имя. Локальная/production конфигурация
старого кастомного значения и реальное S3 всё ещё требуют проверки перед cutover.
Матрица `docs/migration-parity-matrix.csv` сейчас
содержит 469 `partial`, 26 `not-applicable`, 0 `complete` из 495 source rows.
Это 100% охват инвентаря, но не процент готовой реализации; сценарии не
зачисляются в завершённые без подтверждения полного паритета.

Проверки default и explicit override прошли на обоих адаптерах через локальные
HTTP S3 fixtures: `database/tools/verify-backend.ps1 -Port 55694` — 92/92
frontend backend tests; `backend/tools/test-local.ps1 -Port 55695` — 106/106
unit и 50/50 HTTP integration. Это проверяет выбор bucket и его key path, но
не доступ к реальному старому bucket или production-переменным.

Добавлена `db:migrate-local-server-blobs`: она переносит GUID-файлы из четырёх
legacy filesystem-контейнеров в соответствующие S3 bucket/key scopes. Вложения
сопоставляются по обеим attachment-таблицам, public-файлы — по UploadedFiles за
исключением employee/ticket attachments, а story assets — по URL
`/api/content/stories/{guid}`. Public и root-ticket scope берётся у автора в
`UploadedFiles.CreatorId`; history-attachment scope берётся из tenant связанной
заявки, как в legacy staff upload. Dry-run включён по умолчанию;
execution сравнивает существующие объекты по размеру и байтам и не перезаписывает
конфликты. Backend suite прошёл: 108/108 unit и 50/50 HTTP integration, включая
идемпотентность, четыре key scope, missing metadata/scope/local и same-size byte
conflict. HTTP/PostgreSQL integration также исполняет все четыре inventory SQL
запроса и подтверждает tenant scope customer avatar по CreatorId, host scope
story URL и tenant scope staff history attachment по связанному ticket, даже
когда его создал host user. Реальные legacy каталоги, production PostgreSQL и
S3 ещё не прогонялись.

## 5 декабря 2026 — явный scope override для legacy файлов

Закрыл операционный пробел мигратора файлов: сгенерированный legacy API
`UploadTicketHistoryAttachmentAsync` принимал tenant ID параметром, но не
сохранял его в `UploadedFiles`. Для внешних клиентов, которые могли передавать
scope, отличный от tenant заявки, `db:migrate-local-server-blobs` теперь
принимает JSON `--scope-overrides` с точной парой контейнер/ID и подтверждённым
tenant ID. Override допускается только для файла, на который ссылается целевая
БД; дубликаты, неизвестные ссылки и tenant scope у host-only контейнеров
отклоняются. Отсутствующие file metadata по-прежнему требуют отдельного
разбора. Dry-run и execute используют один и тот же файл, CLI выводит количество
override по контейнеру/scope.

Проверки: `npm run typecheck`; `backend/tools/test-local.ps1 -Port 55703` —
109/109 unit и 50/50 HTTP/PostgreSQL integration. Реальный production
каталог/БД/S3 и определение фактически использованных внешними клиентами
overrides требуют операционной репетиции перед cutover.
## 5 декабря 2026 — фото назначенного эксперта в деталях клиентской заявки

NEW экран `139:456` показывает изображение назначенного эксперта. Ранее портал
передавал имя, должность и телефон, но не `EmployeeProfile.Id`, поэтому карточка
всегда показывала первую букву имени. Nest portal snapshot теперь возвращает
публичный legacy URL `/EmployeeAvatar/Avatar?employeeId=…` только для назначенной
заявки; публичный обработчик сохраняет старое поведение и отдаёт default-avatar,
если пользовательское фото не задано. В клиентской карточке добавлено
оптимизированное same-origin изображение с доступным alt-текстом и прежняя буква
как fallback. Совместимый `/api/v1/portal` snapshot формирует тот же URL.
`PortalService` unit проверяет SQL join и точный URL для назначенного профиля;
фактическое чтение изображения из production object storage остаётся
эксплуатационным smoke-check.


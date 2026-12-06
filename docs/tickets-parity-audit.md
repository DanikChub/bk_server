# Заявки: аудит паритета

## Клиентская переписка: длинные сообщения и события

PublicWeb `Pages/Tickets/Details.cshtml` сворачивает текст сообщения при длине
от 500 символов и показывает действия «Развернуть» / «Свернуть…». В новой
клиентской карточке добавлено то же поведение для обычных сообщений; системные
события остаются развёрнутыми. Тип смены статуса (`TicketHistoryType.StatusUpdate`,
6) в legacy рендерится как обычная реплика; назначение, недозвон и изменение
лимита — как системные строки. Nest и Next compatibility mapping скорректированы.
Исторический HTML продолжает проходить общий sanitizer `MessageText`. Проверены
граница 499/500/501 символов и mapping status/assignment; backend unit 113/113,
frontend 121/121, typecheck обоих проектов и targeted ESLint прошли. Figma
responsive/pixel parity и браузерное взаимодействие остаются открытыми.

## Редактирование заявки сотрудником

GET старого `EditModal` загружал тему, описание и варианты типа, но в POST
вызов `UpdateTicketAsync` был закомментирован — запись не выполнялась. В новой
карточке добавлено редактирование темы через `PATCH /tickets/:id`; начальное
описание редактируется через `PATCH /tickets/:id/description`, а тип, раздел и
назначение меняются отдельными Nest-операциями. Сценарий чтения и сохранения
описания из старого модального окна теперь доступен в переписке заявки.
Для обработчиков раздела, типа и назначения ещё нужно отдельно сверить DTO,
права и состояния интерфейса; для всех этих экранов также остаётся сравнение с
Figma и проверка в браузере.

Панель назначения: Razor загружал `EmployeeProfile`-ы через
`GetAllEmployeeAsync` (`EmployeeProfile.Profiles.Get`), и Nest `/specialists`
возвращает те же employee profile ID с `SpecialistManagement.Get`. Назначение
и снятие значения «Отсутствует» в старой правой панели шли через
`AssignedSpecialistAsync` с `SpecialistManagement.Create`-аналогом и историей
`ResponsibleTicket`; Nest использует тот же `/assign` путь для ручного выбора и
снятия. Раньше UI отправлял все команды правой панели, включая отключённые по
правам поля: например, отказ в назначении прерывал цепочку после уже сохранённых
статуса и раздела. Теперь клиент пропускает команды без соответствующего grant,
не меняя исходный порядок разрешённых команд. Тесты закрепляют порядок,
прерывание при ошибке и выборочную отправку по grants. Старые
`TakeResponsible`/`DropResponsible` и `GiveTicketModal` не имеют кнопок в Razor
разметке; текущий видимый сценарий назначения — правый список специалистов.

## Отдельные сообщения по заявке

Старая `DetailsMessage` использует таблицу `TicketMessages`, отдельную от
`TicketHistory`: показывает ASC-пагинацию по 10 записей с автором/датой/текстом,
позволяет отправить комментарий, после чего возвращает на ту же страницу.
Nest уже имел list/count/create маршруты, но живая карточка не отображала этот
канал. Добавлен раздел `#messages` с историей, пагинацией и формой отправки;
старые ссылки `detailsMessage` и уведомления с `#messages` ведут в него. Автор и
время при записи определяются Nest из сессии, а не из скрытых полей браузера;
сохраняются создание уведомления автору заявки и транзакционные побочные
эффекты. Nest проверяет видимость заявки, тогда как прямой C# метод списка
отключал tenant-фильтр и проверял только `TicketMessage.Get`; эту более строгую
границу доступа нужно оставить явно зафиксированной при финальной проверке
паритета. Визуальные состояния Figma и браузерный проход ещё открыты.

Область: `KV.Server/src/KV.Server.Application/Tickets/`, связанные `Tags`,
DTO/permissions, таблицы `Tickets`, `TicketHistory`, вложения, избранное,
сообщения, часы и события; новый NestJS модуль `backend/src/tickets/`.

## Перенесено в NestJS в текущем проходе

| Старое поведение | Новый маршрут | Паритет |
| --- | --- | --- |
| `TicketsAppService.GetTicketsListAsync` и `TicketsPublicAppService.GetTicketsListAsync`: legacy request filters, paging, sorting, C# list DTO | `GET /tickets` | Nest принимает фильтры по tenant, Identity creator, responsible employee, manager (прямое поле и `TenantProfileManagers`), service package, numeric ID, subject, tag, creator/responsible name, customer short/long name, status/type/section, creation time и due date. Сохранены host precedence для взаимоисключающих строковых фильтров, `SearchCreationTime >=` для staff и `>` для public. `TicketStatusId` сохраняет `inprogressnew`, `infavorite` и фильтр черновика по автору; tenant список остаётся в своей организации и показывает публичные заявки плюс собственные черновики. Пагинация по умолчанию 10, до 1000; это проверено на 12 строках. `Code` формируется с `KB-`; staff DTO выбирает первый tag по ключу и сортировка `lastTagName asc/desc` использует его TagId; public сортировка `servicePackageName asc/desc` использует первый связанный пакет в порядке ключа и повторяет null placement старого списка. Public DTO не заполняет `LastTagName`; обе версии C# не заполняют `ServicePackageName/Style`. Фильтры, DTO и обе сортировки проверены disposable PostgreSQL интеграцией; положительно проверены прямой manager, связь `TenantProfileManagers` и service-package links. Все поля legacy `TicketListItemDto`, включая audited/date/null/full-name значения, сравнены с DB projection по AutoMapper mapping. Открыты остальные dynamic keys и состояния списка из Figma. |
| `TicketsAppService.GetTicketDetailsAsync` / `TicketsPublicAppService.GetTicketDetailsAsync` плюс доступная история, файлы и связанные справочники | `GET /tickets/:id` | Nest возвращает плоские поля `TicketDetailsDto` и вложенную модель для UI. Public CreatorFirst/Last остаются Identity-полями, MiddleName/JobPost берутся из CustomerUserProfile по IdentityUserId. Staff поля берутся из EmployeeProfile по IdentityUserId; если его нет, исходник ищет CustomerUserProfile по `Id == ticket.CreatorId` и присваивает null при отсутствии совпадения. Ответственный, статус/тип/раздел/организация, теги и scalar ServicePackages сверены с AutoMapper. PostgreSQL integration сравнивает staff/client значения с DB и проверяет visibility/internal history. Остались Figma states и полный caller-flow аудит; Nest сохраняет tenant visibility, хотя прямой C# method допускает cross-tenant ID. |
| `TicketsAppService.GetSpecialistByTicketIdAsync` | `GET /tickets/:id` | Staff Razor page вызывал отдельный метод с `SpecialistManagement.Get` перед показом исполнителя. Nest включает профиль в детали заявки; endpoint теперь проверяет это право для staff. Tenant details остаётся tenant-scoped и не требует host permission. Отказ staff без права закреплён unit-тестом; остальной DTO остаётся на сверке. |
| `TicketsPublicAppService.GetSpecialistByTicketIdAsync` | `GET /tickets/:id` | Публичный C# метод требует только аутентификацию и возвращает ответственного сотрудника. Nest tenant details включает профиль после проверки tenant и видимости заявки; межtenant чтение проверяется integration test. Набор EmployeeProfile DTO полей ещё сверяется. |
| `TicketsPublicAppService.CreateTicketAsync`: создать публичную заявку/черновик, получить тип из первого значения legacy списка, рассчитать SLA, сохранить первоначальные вложения | `POST /tickets` | Перенесён кодовый путь Nest и отправка формы клиента: tenant берётся из сессии, договор проверяется на принадлежность и срок, файлы сохраняются транзакционно в том же S3 namespace. C# Compose не отображает поле раздела, поэтому клиентский вызов теперь передаёт `TicketSectionId=null`; ручные C# upsert-счётчики и DB triggers для вставок сохранены. Выбор типа требует проверки порядка списка и Figma |
| `TicketsPublicAppService.UpdateTicketDraftAsync`: изменить только свой черновик, пересчитать SLA, опубликовать и загрузить дополнительные файлы | `POST /tickets/:id/draft` | Nest повторяет legacy переход: черновик всегда переводится в New с Type=6 историей и месячными счётчиками, в том числе при `draft=true`. Уже загруженные файлы C# EditCompose не удаляет; их сохранение проверяет PostgreSQL integration, форма показывает их без действия удаления. `/api/v1` draft alias также проксирует Nest. Остаются визуальная проверка Figma и интеграционный аудит экранных состояний |
| `TicketHistoryAppService.CreateAdminTicketHistoryAsync(CreateAdminTicketHistoryDto)` | `POST /ticket-histories/admin`; staff UI orchestration: `POST /tickets/:id/reply` | Прямой маршрут сохраняет legacy global lookup, единственное право `TicketHistory.Create`, DTO CreatorId, SpecialistMessage/HiddenForClient тип, внутренний маркер, конкатенацию шаблона и текста (в том числе пробел при отсутствующем шаблоне), status Type=6 при изменении, spent-history и global month-only ContractSettings rollover. При любом непустом status ID заявка получает update audit даже при том же status. PostgreSQL integration проверяет шаблонный и missing-template текст, права, internal/type, status changed/same и spent row. Figma состояния, последовательность DB/S3/notification side effects и Razor follow-up `ConstraintTypeValue` ещё сверяются |
| `TicketsPublicAppService.CreateTicketHistoryAsync(CreateTicketHistoryDto)` | `POST /tickets/:id/reply` | Nest создаёт client reply с автором из principal, повторно открывает `Answered` как `Renewed` с прежним именем статуса в Type=6 записи и отправляет уведомление создателю. Публичный legacy метод отключает tenant filter и сам не загружает вложения; файлы добавлял Razor caller через отдельные методы. Nest проверяет видимость заявки и выполняет историю/статус/вложение/уведомление транзакционно. DTO/sequence edge cases и Figma клиентского composer остаются открытыми |
| `TicketHistoryAppService.CreateTicketHistoryAsync(CreateTicketHistoryDto)`: отдельная внутренняя операция добавления истории, не публичный reply | `POST /ticket-histories` | Nest сохраняет отдельную API-операцию с `TicketHistory.Create`; tenant-фильтр отключён, `Ticket.Get` не требуется, как в C#. Тип выводится сравнением `CreatorId` с Identity ID ответственного `CustomerUserProfile` (включая nullable equality); новый ID создаётся на сервере, входные `Type`/`TicketHistoryId` игнорируются. При смене статуса создаётся дополнительная Type=6 запись с null автором и комментарием из исходного текущего статуса; без смены строки статуса нет. Вложения в C# преобразуются в неиспользуемый список и не сохраняются. Disposable PostgreSQL integration проверяет grant, отсутствие `Ticket.Get`, обе ветки статуса, тип, игнорирование вложений/ID/Type и DTO-ответ. Прямой Razor caller не найден; точный AutoMapper DTO и Figma-flow остаются на сверку |
| `TicketsAppService.MakeReadTicketByIdAsync` и `TicketsPublicAppService.MakeReadTicketByIdAsync` | `POST /tickets/:id/read` | Nest принимает обе даты legacy DTO; без body повторяет page caller: client ставит client-маркер записи и истории, назначенный специалист ставит specialist-маркер записи и истории, другой сотрудник не изменяет данные. `/api/v1` проксирует сюда. Проверяются first-read и явные обе даты; конкретные Razor/Figma состояния ещё сверяются |
| `TicketHistoryAppService.MakeReadTicketHistoryByIdAsync` | `POST /tickets/:id/history/:historyId/read` | Nest принимает обе даты legacy DTO; без body отмечает текущую сторону отдельной доступной историей. `/api/v1` проксирует Nest, прежний Next SQL путь удалён. Read-marker API сохраняет tenant visibility; точное соответствие всех старых callers ещё сверяется |
| `TicketHistoryAppService.UpdateTicketHistoryDescriptionAsync` | `PATCH /tickets/:id/history/:historyId` | C# метод требует только `TicketHistory.Edit`, отключает tenant filter и обновляет запись по history ID без проверки заявки. Nest API теперь совпадает; вложенный ticket ID не ограничивает запись. Диалог читает самую свежую запись через отдельный GET (требуется `TicketHistory.Get`) и скрывает edit controls без обеих grants, сохраняя Razor page-level ticket read. Кнопки поддерживают CustomerMessage, SpecialistMessage и HiddenForClient (типы 0, 1, 5); системные события остаются только удаляемыми. PostgreSQL integration снимает `Ticket.Get`, передаёт посторонний ticket ID и подтверждает обновление; состояние rich-text/Figma ещё нужно сверить |
| `TicketsAppService.DeleteTicketHistoryRecordByIdAsync` | `DELETE /tickets/:id/history/:historyId` | C# сервис требует class grant `Ticket` + method grant `Ticket.Delete`, отключает tenant filter и soft-delete-ит только по history ID без чтения родительской заявки. Nest API повторяет этот контракт; Razor/Next по-прежнему скрывает действие без `TicketHistory.Delete` и чтения заявки. PostgreSQL integration снимает оба UI/read grants и подтверждает soft-delete; дополнительный B05 сценарий доказывает, что spent row и ContractConstraintsByMonths.Sum остаются, тогда как история исчезает из списка/display проекции. |
| `TicketsAppService.UpdateTicketDescriptionAsync` | `PATCH /tickets/:id/description` | Частично: требует class-level `Ticket` и method-level `Ticket.Edit`, проверяет доступность заявки и обновляет описание с audit полями. Клиент без `Ticket` получает отказ, сотрудник с обеими permissions может изменить текст |
| `TicketsAppService.AssignedSpecialistAsync` | `POST /tickets/:id/assign` | Частично: проверяет `SpecialistManagement.Create`, меняет `ResponsibleId`, добавляет историю типа `ResponsibleTicket` и использует старое имя исполнителя/статус `InProgress` в истории; живой staff detail переведён на Nest |
| `TicketsAppService.UpdateTicketSectionByTicketIdAsync` | `POST /tickets/:id/section` | Частично: требует `Ticket` + `Ticket.Edit`, проверяет tenant visibility и существование раздела, пишет аудит. Production migration 005 пересчитывает старые и новые section/type groups по CreationTime; Nest не делает второй декремент для contract-backed tickets. Без ContractId legacy fallback находит последний действующий договор tenant-а и вручную уменьшает только старый group, если он существует. PostgreSQL runtime integration проверяет 1→0 и 0→1, а также пропуск более позднего soft-deleted договора. Старый Razor modal при пустом выборе ничего не меняет; новый right menu передаёт `null` для очистки раздела — отличие остаётся открытым |
| `TicketsAppService.UpdateTicketTypeByTicketIdAsync` | `POST /tickets/:id/type` | Частично: требует `Ticket` + `Ticket.Edit`, пересчитывает SLA через производственный календарь и legacy алгоритм. Production migration 005 пересчитывает старые и новые type/section groups по CreationTime; без ContractId сохраняется legacy fallback и ручное уменьшение старого group. Runtime integration проверяет срок, переходы monthly type counts 1→0/0→1, prior-year CreationTime grouping, и fallback без ContractId: уменьшается только старый group активного договора, новый не добавляется триггером. Кэш календаря живёт в `backend.work_calendar_cache`; для cache miss нужен `WORK_CALENDAR_TOKEN`. Остались inactive-only fallback, прочие caller пути и миграционное расхождение soft-delete Sum. |
| `EditTicketSectionModal` / `EditTicketTypeModal` Razor handlers | `POST /tickets/:id/section` и `/tickets/:id/type` | Старые две selector-модалки сведены в selectors правой панели NEW ticket detail. TicketId передаётся по URL вместо hidden field; доступ задают Ticket read/edit grants. Список типов/разделов загружается из authenticated Nest routes. Точные modal states отсутствуют в проверенном NEW Figma detail frame, а пустой раздел теперь очищает значение, тогда как старый modal POST при null был no-op; требуется визуальная и продуктовая сверка. |
| `TicketsAppService.UpdateTicketConstraintByTicketIdAsync` | `POST /tickets/:id/constraint` | Nest проверяет class `Ticket` и method `Ticket.Edit`, как C#, затем выполняет global ID lookup без tenant visibility filter (старый метод отключает `IMultiTenant`). Записывает пустую `SpecialistMessage`, `ChangeLimit` при ненулевом value и `TicketHoursSpentHistory`, включая zero-value запись; constraint category с пустым GUID завершает операцию без записей. PostgreSQL integration проверяет zero/nonzero и cross-tenant вызов tenant-пользователем с обоими grants: отсутствие контракта возвращает 409 после global lookup, а не 404 visibility. Новый UI вынес значение лимита в правую панель и сохраняет его отдельной последовательностью действий; прежний Razor также мог вызывать этот метод после ответа, только при `ConstraintTypeValue != 0`. Figma-компоновка для этого отдельного/послеответного сценария ещё не сверена |
| `TicketsAppService.UpdateTicketStatusByTicketIdAsync` | `POST /tickets/:id/status` | Частично: требует `Ticket` и `Ticket.Edit`, обновляет статус, аудит и историю Type=6 с null автором и legacy текстом; повторный выбор текущего статуса ничего не меняет. Селектор и интеграционные проверки добавлены |
| `TicketsAppService.UpdateTicketAsync` | `PUT /tickets/:id` | Реализован полный DTO и пересчёт `DueDate` по SLA/производственному календарю. Сверка C# DTO + AutoMapper подтверждает маппинг темы, описания, типа, tenant, статуса, раздела, автора, договора и read markers; attachments в C# DTO не имеют matching-поля в `Ticket` и через AutoMapper не сохраняются. Дополненная disposable PostgreSQL integration проверяет эти поля, audit modifier и рассчитанный deadline. Месячные type/section triggers пересчитывают группу нового значения, но не удаляют старую группу; C# `UpdateTicketAsync` вызывает только repository `UpdateAsync`, поэтому Nest сохраняет это же унаследованное поведение. Figma UI полного редактирования и ACL всех callers остаются открытыми |
| `TicketsAppService.GetResponsibleWithTicketCountByPeriodAsync` + `Pages/Tickets/IndexModel.OnGetAsync` | `GET /specialists/workload?start=&end=` + live ticket list | Nest сохраняет строгую границу последних 30 дней для выбора специалистов и считает все их текущие `InProgress` заявки; integration проверяет старую заявку вне периода и отказ tenant-пользователю. Live UI выводит первые 27 специалистов с положительным счётчиком в Figma sidebar; выбор фильтрует список по employee profile ID и `InProgress`. Вкладки идут в legacy-порядке «Мои», New, InProgress, Renewed, Answered, «Все», «Избранные». Подключены server-side фильтры по номеру, клиенту, тегу, типу, разделу, специалисту и дате, серверная сортировка, размеры страницы 10/25/50/75/100 и настройка колонок с хранением по пользователю. Сортировка и размер страницы также сохраняются для текущего пользователя; позиция страницы при перезагрузке сбрасывается. Экспорт сохраняет текущие фильтры и ограничение 100 строк. Остались pixel/state review Figma и проверка восстановления UI-настроек браузерным сценарием. `Search.ManagerId` не влияет на старый список: модель его присваивает, но `Index.js` не передаёт в API. |
| `TicketMessageAppService.SendMessageAsync`, `GetListAsync`, `GetCountTicketMessageAsync`, `ExistAnyTicketMessageAsync` | `POST/GET /tickets/:id/messages`, `GET /tickets/:id/messages/count`, `GET /tickets/:id/messages/exists` | Перенесены в Nest и подключены через `/api/v1`. Автор и время определяются сервером, видимость заявки и `TicketMessage.*` проверяются, список сохраняет legacy DTO и пагинацию/сортировку, создание профиля сотрудника и уведомление автора заявки сохранены. Сортировка ограничена безопасным списком полей. Figma состояния ещё нужно визуально сверить |
| `TicketHistoryAppService.GetTicketHistoryListAsync`, `GetTicketHistoryAsync`, `GetCountTicketHistoryAsync` | `GET /tickets/:id/history`, `GET /tickets/:id/history/:historyId` | Перенесены в Nest; список возвращает `totalCount` для Razor-пагинации, creator first/last/user name, null middle name, `IsSpecialistMessage`, тип и read-marker поля. Сервисный DTO сохраняет `Attachments=null`; Razor Caller обогащает каждую историю отдельным `GetTicketHistoryAttachmentsListAsync`. List/count используют `Ticket.Get` и visible-ticket scope; single-row `GetTicketHistoryAsync` требует только `TicketHistory.Get`, отключает tenant filter и ищет глобально по ID без parent association. Integration проверяет list без `TicketHistory.Get`, detail denial без него и detail success без `Ticket.Get` с произвольным parent ID. `/api/v1` проксирует Nest; Figma timeline states всё ещё нужно сверить |
| `TicketFileAppService.GetTicketHistoryAttachmentsListAsync`, `UploadTicketHistoryAttachmentAsync`, `UploadPublicTicketHistoryAttachmentAsync` | `GET/POST /tickets/:id/files?scope=history&historyId=...` | Перенесены в Nest. Проверяются ticket/history scope, `TicketAttachments.Get/Create`, tenant history visibility и авторство при загрузке клиентом; S3 и metadata сохраняются согласованно. `/api/v1` и `/api/nest` используют один Nest маршрут. Интеграция проверяет загрузку/список для собственной истории клиента и отказ на внутреннюю историю |
| Остальные `TicketFileAppService` list/upload/download/ZIP methods | `GET/POST /tickets/:id/files`, `/files/:fileId`, `/files/zip` | Перенесены в общие Nest file routes; `/api/v1` adapter пересылает методы и multipart в Nest. Staff и client UI используют Nest. PostgreSQL integration проверяет initial upload, отдельные history upload/list, скачивание, ZIP, скрытые файлы, S3 rollback и точные ZIP entry names как в legacy `UploadedFile.FileName`. Отдельный `GetPdfFileStreamAsync(ticketId,fileId)` также получил Nest route и `/api/v1` alias; интеграция проверяет PDF bytes и legacy fileId-derived filename/content-type headers. В C# найден только generated proxy и нет page caller; точное тело PDF остаётся неподтверждённым, поскольку C# передаёт `TicketDetailsDto` в `DetailsPreview.cshtml`, объявленный с model `DetailsPreviewModel` |

## Избранные списки NEW Figma `209:1733` и `215:14378`

Оба макета имеют видимые столбцы «Статус», «Номер заявки», «Название клиента»,
«Название» (`TicketListItemDto.Subject`), «Раздел», «Дата создания» и
«Ответственный». Исходная `TicketListItemDto` уже содержит Subject и Nest уже
возвращает его, однако live/demo UI до этой сверки не выводил поле и показывал
вместо него метку и тип. Добавлены отдельная конфигурация избранного списка,
сортировка по Subject и пользовательские настройки колонок, разделённые от
стандартной таблицы. Проверка модели: 11/11; typecheck зелёный. Runtime screenshot
сравнение и live authenticated данные остаются открытыми.
| `DetailsPreviewModel` и `DetailsPreview.cshtml` | `GET /tickets/:id/pdf` и `/api/v1/tickets/:id/pdf` | PDF формируется в Nest из ticket read model с tenant-фильтром истории. Пакеты берутся из `Ticket.ServicePackages` snapshot; пустой валидный snapshot использует первый активный пакет клиента, пустое поле и повреждённый JSON дают разные legacy-сообщения. Unit покрывает эти ветви; HTTP integration проверяет PDF для сотрудника и клиента. Старая кнопка «Скачать в Pdf» была пустой; точная верстка и визуальная проверка по Figma пока открыты |
| Legacy adapter `mutateTicket(..., 'update')` | `PATCH /tickets/:id` | Частично: `/api/v1` проксирует запрос в Nest, старый дубль удалён. Nest принимает частичный payload для темы, описания, типа, раздела, договора и статуса; тип пересчитывает SLA, смена статуса пишет Type=6 с автором сотрудником. Proxy unit tests покрывают передачу общего session и ответ Nest; PostgreSQL integration покрывает смену статуса и историю. Runtime browser/UI parity остаётся открытым |
| `TicketsAppService.DeleteTicketAsync` | `DELETE /tickets/:id` | Частично: soft delete с `Ticket` + `Ticket.Delete` и legacy ограничением ролей страницы; история и вложения сохраняются, чтение скрывает заявку. Интеграция проверяет отказ клиенту, audit-поля и сохранённую историю |
| `TicketsAppService.RemoveAssignedSpecialistAsync` | `DELETE /tickets/:id/assign` | Частично: отдельный legacy путь требует `SpecialistManagement.Delete`, снимает только совпадающего исполнителя и пишет историю с автором employee Identity user. Для селектора UI снятие через `POST` повторяет legacy `AssignedSpecialistAsync(null)` |
| `TicketHistoryAppService.CreateNotPickUpTicketHistoryAsync` | `POST /tickets/:id/not-pick-up` | Требует только `TicketHistory.Create`, отключает tenant filter и ищет заявку/исполнителя глобально по ID; `Ticket.Get` остаётся UI/read gate. Создаёт одну запись Type `NotPickUp` с автором владельцем заявки. Последующий `Ticket.UpdateStatus` с тем же status ID ничего не добавляет. Legacy всегда формирует фрагмент `с номера ` даже при null Phone; Nest повторяет. Integration проверяет null-phone text, один history row и успех без `Ticket.Get`. Кнопка новой карточки теперь соответствует grant `TicketHistory.Create`, а не `Ticket.Edit`; точное Figma action state ещё сверить |
| `TicketFavoriteAppService.GetIsFavoriteClientByTicketIdAsync` | `GET /tickets/:id` (favorite projection) | Несмотря на имя, старый метод читает `TicketSpecialistFavorites` только по TicketId и возвращает true, если заявка избрана любым специалистом; текущий SpecialistId он не проверяет и таблицу клиентских избранных не читает. Nest сохраняет этот результат для staff details. Integration вставляет favorite другого Identity пользователя и проверяет `details.favorite=true`. Метод требует `Ticket.Get`; полноценные Figma состояния всё ещё открыты. |
| `TicketFavoriteAppService` add/remove/list | `POST /tickets/:id/favorite`, `GET /tickets/favorites`, `GET /tickets?favoritesOnly=true` | Частично: переключает избранное клиента по `CustomerUserProfiles.Id` и сотрудника по `AbpUsers.Id`; удаление избранного сотрудника требует `Ticket.Delete`. Постраничный endpoint возвращает legacy DTO; фильтр подключён к списку сотрудника, вкладка «Избранное» и переключатель в клиентской карточке подключены к Nest. HTTP-интеграция проверяет client/staff toggle и списки; визуальные состояния ещё сверить с Figma |
| `TicketsPublicAppService.GetTicketRatingAsync` / `SetRatingTicketAsync` | `GET /tickets/:id/rating` / `POST /tickets/:id/rating` | POST сохраняет legacy отсутствие диапазонной валидации и принимает любое конечное число; клиентская карточка предлагает 0–5 с шагом 0,5. Старый modal preselected `1.0` при отсутствии оценки; новая карточка сохраняет этот исходный выбор. Legacy setter игнорировал `Comment`, но NEW Figma ленты уведомлений показывает комментарий к оценке, поэтому Nest аддитивно сохраняет его как `Tickets.RatingComment` и возвращает `Comment` из GET/POST. При назначенном специалисте POST атомарно добавляет персональное уведомление с категорией «Оценка ответа», ссылкой на заявку и неизменяемым снимком Rating/Comment. UI позволяет оставить комментарий; Figma modal/success state и authenticated caller/scope сравнение ещё открыты. |
| `TicketStatusAppService.GetListStatusesAsync` | `GET /catalogs/ticket-statuses` | Перенесены поля статуса и список подключён к NestJS экраном заявок |
| `TicketTypeAppService.GetTicketTypesAsync` | `GET /catalogs/ticket-types` | Перенесён список справочника |
| `TicketSectionAppService.GetTicketSectionsAsync` | `GET /ticket-sections` | Старый контракт — PascalCase DTO в плоском массиве, без paging и сортировки. Nest теперь отдаёт такую же форму; detail UI читает массив напрямую. Старый клиентский helper также не сортировал эти значения. |
| `CrudTicketSectionAppService` create/get/list/update/delete | `/ticket-sections` CRUD | CRUD перенесён с отдельными `TicketSection.*` grants. Административный список доступен через защищённый `GET /ticket-sections/management` и сохраняет ABP `skipCount`, `maxResultCount` (по умолчанию 10), sorting по `Id`/`Name` и tie-break по ID; общий список `GetListTicketSectionsAsync` без дополнительного method grant unconditionally отключает IMultiTenant и отдаёт все записи на `GET /ticket-sections`. UI администратора и legacy `/api/v1/catalogs/ticket-sections` ходят в Nest вместо SQL resource. Legacy alias сохраняет PascalCase, `skip`/`take`, сортировку по ID и PATCH. В `TicketSection` нет tenant ID, поэтому таблица общая; ABP multi-tenant фильтр к ней не применяется. UI/CRUD и raw-list response проверены disposable PostgreSQL integration; остаются визуальная Figma-проверка и точные ошибки при удалении FK-связанного раздела. |
| `TagsAppService` list/create/add/remove | `/tags`, `/tags/popular-by-ticket-tag`, `/tickets/:id/tags` | Grants соответствуют классовому `Ticket` и методным `Ticket.Get/Create/Delete`; добавление по имени переиспользует точное имя или создаёт тег, composite link идемпотентен, удаляется только связь. Убрана дополнительная Nest tenant/visibility проверка для add/remove: legacy `TicketTag` не является `IMultiTenant`, и старые методы обращаются к нему глобально по ID заявки. Integration подтверждает, что tenant с class `Ticket` и `Ticket.Create`, но без `Ticket.Get`, не видит чужую заявку в details, однако создаёт для неё tag link через legacy operation. Чтение tags на карточке остаётся scoped под текущую видимость. В живой карточке реализованы добавление тега и удаление связи с grants `Ticket.Create`/`Ticket.Delete`; остаются Figma/browser-проверки редактора и ошибок |
| `TicketHoursSpentHistoryAppService` set/list/display | `/ticket-hours-spent-history/*` | Все четыре legacy операции перенесены в Nest и legacy `/api/v1` проксируется туда. Каталог ограничений возвращает ID/имя с нулевыми счётчиками; ticket range агрегирует списания по имени и использует лимит договора или 10; contract display воспроизводит фильтр месяца, порядок и legacy `RemoveAt(last)` quirk; ручное списание создаёт audited row и имя ограничения. Tenant доступ к contract display ограничен собственным договором, ticket range требует `Ticket.Get` и видимый тикет, ручная запись требует `TicketHoursSpentHistory.Create`. Совпадение C# paging/DTO/API callers и Figma состояний ещё нужно полностью сверить; HTTP сценарии добавлены в интеграцию, но последний тестовый запуск не вернул итоговый отчёт | 

Список заявок и основная карточка сотрудника
(`frontend/src/views/backend/ui/live-staff.tsx`) теперь читают NestJS API.
Ответы сохраняют PascalCase поля БД/DTO, вложенные read-model поля соответствуют
текущему экрану. Проверка интеграции сравнивает список с клиентским endpoint на
общей записи, а детали проверяет на истории, организации и tenant visibility.
Форма ответа с файлами и без них теперь отправляет multipart/JSON в NestJS.
Nest проверяет `TicketAttachments.Create`, ограничивает число файлов тридцатью и
общий размер пакета 50 МБ, записывает метаданные и связь с историей в транзакции,
а байты кладёт в тот же S3 bucket и namespace (`host/{id}` /
`tenants/{tenantId}/{id}`), что и старый runtime. При откате объект удаляется,
если метаданные не закоммичены. Добавлены маршруты скачивания файла и ZIP с
режимами `all`, `ticket`, `history`; они проверяют `TicketAttachments.Get`, связь
файла с заявкой и скрывают удалённую/внутреннюю историю для клиента. Карточка
сотрудника использует Nest для скачивания и ZIP. Совместимый `/api/v1` для списка,
загрузки, скачивания и ZIP теперь проксирует Nest. PDF тоже перенесён в Nest,
использует общий ticket read model с tenant-фильтром; совместимый URL проксирует
поток и имя файла. ZIP сохраняет исходные имена вложений; при сборке архива всех
файлов отсутствующий S3-объект даёт пустую ZIP-запись, а сборка остальных файлов
продолжается как в старом `GetDownloadAllFileInZipByTicketIdAsync`. Визуальный
паритет PDF и клиентских файловых состояний ещё нужно сверить с Figma.
Локальная проверка: NestJS и Next.js TypeScript проходят,
`backend npm run format:check` проходит, последний полный `backend/tools/test-local.ps1`
— 88/88 unit и 47/47 integration. HTTP-тест покрывает создание публичной заявки, создание и
публикацию черновика, месячные счётчики (включая trigger-пересчёт черновиков),
первоначальные/заменённые вложения и очистку S3; также проверяет загрузку,
чтение, ZIP, tenant S3 namespace,
отказ клиенту в доступе к внутреннему файлу/ZIP и компенсационное удаление S3 при
откате транзакции. Проверяются ticket/history read-marker с запретом клиенту на
внутреннюю историю, client/staff favorite toggle и paged lists, favorites-only
фильтр заявок, получение и изменение клиентской оценки, а также генерацию PDF для
сотрудника и клиента.
Также проверяются редактирование истории с правом `TicketHistory.Edit`, отказ
клиенту, удаление с `Ticket.Delete` и запись soft-delete audit полей. Отдельно
проверяются клиентская permission на изменение начального описания, отказ без
сессии, назначение и снятие специалиста с двумя разными audit-history путями,
а также тип/автор/телефон в записи «не дозвонились».

## TicketStatusAppService

Перенесены методы списка статусов, `GetAsync`/`GetListAsync` базового сервиса,
счётчики по автору, текущему ответственному и статусу, а также счётчик избранного.
Nest сохраняет PascalCase DTO и legacy URL-ы; Next `/api/v1/ticket-status/**`
передаёт их в Nest. Доступ требует действующую сессию, как старый application
service; отдельного grant у методов не было. Prisma-запросы явно применяют
soft-delete и tenant scope: для host используются host rows, для клиента — его
tenant; client favorites ищутся через профиль текущей identity. Для private
статусов count фильтруется по creator, public count — по текущему tenant.

Disposable PostgreSQL integration сверяет ответы со значениями из БД для host и
client веток, включая staff/client избранное, пустой status ID, список/деталь и
401 без сессии. Backend format/typecheck прошли. Визуальный parity экранов и
полная сверка всех Razor callers остаются открытыми.

## Не перенесено / не доказано

- `TicketsAppService`: точный parity смены типа/SLA и ограничений. Полный `UpdateTicketAsync` доступен через Nest PUT; DTO mapping и его взаимодействие с monthly triggers сверены с C# источником и закреплены integration assertions. Остальные операции подключены в Nest,
  но права, граничные даты календаря и визуальные состояния
  ещё требуют полного сверочного прохода; описание и назначение/снятие исполнителя перенесены,
  но parity с C# DTO, ACL и интеграциями ещё сверяется. Read-marker есть, но
  соответствие двустороннему legacy DTO и все UI call sites ещё сверяются.
- `TicketsPublicAppService`: клиентские проверки доступа и точный parity
  публичного создания/изменения черновика с C# DTO, месячными лимитами и UI states.
- Не завершён parity с `TicketHistoryAppService`: DTO автора и файлы требуют
  полного field-by-field прохода; read-marker DTO и caller-specific first-read
  семантика реализованы. `GetTicketHistoryListAsync` не требует
  `TicketHistory.Get`, в отличие от `GetTicketHistoryAsync`: Nest теперь требует
  для списка `Ticket.Get` и parent visibility, а для чтения одной записи — ещё и
  `TicketHistory.Get`. PostgreSQL integration проверяет это различие. «Не
  дозвонились» и edit/delete маршруты перенесены, их Figma состояния и граничные
  условия ещё сверяются.
  `TicketMessageAppService`
  перенесён, но соответствие визуальных состояний и всех Razor-сценариев ещё не доказано.
- Staff reply теперь использует старый rollover `ContractSettings`; ручная операция
  `UpdateTicketConstraintByTicketIdAsync` не создаёт настройку в старом C# и этот
  путь оставлен отдельным. Перенесены все методы `TicketHoursSpentHistoryAppService`;
  интеграция проверяет, что глобальная последняя настройка с тем же номером месяца
  в другом году не вызывает новую настройку, и сохраняет Max/Sum месячного агрегата.
  Дополнительно проверено, что настройка с другим номером месяца в другом договоре
  создаёт текущую настройку договора заявки с унаследованным Max; monthly trigger
  остаётся scoped на договор заявки. Остались field-by-field DTO/caller проверки,
  Figma состояния, календарные границы и прочие сценарии изменения/удаления истории
  и договора.
- Клиентский экран избранного и файловые действия подключены к Nest. Полный цикл
  первоначальных вложений, черновика и файлов ответов проверяется PostgreSQL
  интеграцией; остаются состояния Figma и визуальная проверка печатного документа.
  Nest уже обрабатывает PDF,
  самостоятельные upload/list-операции к истории, а также скачивание отдельных
  файлов и ZIP по заявке, истории или всем вложениям.
- Форма создания/сохранения черновика клиента, ответ/продление с файлами,
  клиентское чтение снимка кабинета, аватар и материалы библиотеки идут через Nest.
  Ticket-file list/upload/download/ZIP и PDF также проходят через Nest; совместимые
  `/api/v1` пути для файлов и PDF проксируют тот же Nest API. Staff PDF-кнопка
  пока использует совместимый URL. Оставшийся адаптерный SQL проверять по каждому
  сценарию отдельно.
- Не сверены tenant-scope, роли, ABP paging/sorting, статусы и системные
  переходы на каждом маршруте, транзакции, outbox/job side effects, S3
  конфигурация и все Figma состояния.

## Следующий порядок внутри домена заявок

1. Проверить паритет перенесённого создания/черновика и файлового цикла по C#,
   tenant ACL, Figma states и runtime-сценариям.
2. Завершить DTO автора/вложений, затем сверить редактирование/удаление истории и поля полного DTO заявки.
3. Сверка rollover и месячных ограничений/истории списаний по C# DTO и caller flows, назначение, подключение клиентского избранного, метки и события.
4. Field-by-field сверка C# DTO и permissions для вложений, начальная загрузка,
   клиентские файловые состояния и визуальная проверка PDF/печати по Figma.
5. Проверить, что каждый оставшийся legacy adapter для staff UI только проксирует
   NestJS и не содержит дублирующей SQL-логики.

## Доменные методы Ticket и TicketHistory

| Метод | Наблюдаемый caller / Nest mapping |
| --- | --- |
| `Ticket.SetTenant` | C# create sets `TenantId`; Nest ticket create writes caller-derived tenant into `Tickets`. Tenant separation is covered by create/list/detail integration paths. |
| `Ticket.UpdateStatus` | C# no-ops when status is unchanged; otherwise changes `TicketStatusId` and appends one Type=6 row with null creator. Nest `updateTicketStatus` and reply status helper match both branches; integration checks row fields and no duplicate row on no-op. |
| `Ticket.SetDeadLine` | Used by C# full update/type update; Nest full update/type update calculate and persist `DueDate`. `calculateLegacyDeadline` now has direct weekend and holiday regression cases for the C# `duration.Days` iteration behavior. |
| `Ticket.AddAttachment` | Used by `TicketFileAppService`; Nest ticket file upload inserts link and updates `AttachmentsCount` in one DB transaction. |
| `Ticket.RemoveAttachment` | No application-service, HTTP, or page caller exists in the source; no user-visible remove flow was found. It is an unreachable entity helper, so no standalone removal API was added. |
| `Ticket.AssignResponsible` | C# assignment/unassignment calls set the profile ID or null; Nest endpoints persist that field and the corresponding system-history row. Integration checks both operations and history. |
| `Ticket.SetRating` | Client rating service assigns any numeric rating; Nest accepts finite values without adding the legacy DTO's absent range validation. PostgreSQL integration checks 4.5 and 6. |
| `Ticket.UpdateTicketType` | C# type update also recalculates SLA and monthly counters; Nest route persists type, recalculates deadline and reproduces old/new counters. |
| `Ticket.UpdateTicketSection` | C# section update writes the FK and monthly counters; Nest route does the same. |
| `Ticket.SetDescription` | C# description service assigns the new text; Nest patch updates text and ABP audit fields. |
| `Ticket.SetDueDate` | No callsite exists in application services or pages; active deadline paths call `SetDeadLine` instead. |
| `TicketHistory.SetDescription` | No callsite exists; the active history edit path uses `WriteDescription`, which has the same assignment semantics. |
| `TicketHistory.SetInternal` + `SetType` | C# internal replies set both the internal flag and Type=5. Nest persists both values; client-history privacy integration verifies hidden rows. |
| `TicketHistory.WriteDescription` | Used by the authorized C# edit service; Nest history edit updates `Description` with modification audit fields. |

Source and callsite checks moved these rows from not-audited to partial. The domain setters have no ACL or independent persistence; parity depends on the associated application-service operation. Exact deadline behavior is now unit-tested for weekend/holiday examples, while Figma detail/composer states and live production calendar behavior remain open.

## Ticket Details download handlers and right menu

The employee Details Razor page already posts its right menu through
`Details.js`: event creation, status, section, assignee, type, and constraint
updates run sequentially. The Next staff screen now performs the same ordered
calls through `saveTicketRightMenu`. Favorite set/delete maps to the single
Nest toggle route; HTTP integration covers both directions. The old
`TakeResponsible`/`DropResponsible` handlers have no page or script caller. In
addition, TakeResponsible creates or loads a `CustomerUserProfile` and passes
its ID to a service that looks up `EmployeeProfile`, so that disconnected path
is not introduced as a new control. `DownloadFileTicketZip` also has no markup
caller; the page uses `DownloadAllFile`.

The current staff page was missing the legacy per-history archive action even
though Nest already supported `scope=history`. Added `Скачать все` to attached
staff messages. The client portal was also missing the two public bulk actions;
it now offers an all-visible-files ZIP and a per-message ZIP. Both use the same
authenticated Nest route, whose repository applies the client visibility filter
to history. Existing PostgreSQL integration verifies public-history ZIP bytes,
rejects an internal-history ZIP for clients, and confirms staff archives include
internal files. Frontend URL helper tests and typecheck pass. Figma detail-state
comparison remains open.

Сверка имён ZIP подтвердила, что legacy использует `UploadedFile.FileName`; Nest
больше не добавляет ID к имени записи архива. Для ZIP всех файлов старый код
продолжал сборку при ошибке чтения отдельного объекта и включал запись с пустым
содержимым. Nest повторяет это поведение и продолжает со следующими файлами.
ZIP только выбранной заявки и ZIP истории сохраняют старое fail-fast поведение.
PostgreSQL integration проверяет исходные имена записей, приватность истории и
нулевой размер записи `missing.txt` при отсутствующем S3-объекте. Полный прогон
backend: 88/88 unit и 47/47 PostgreSQL integration; typecheck и `format:check`
проходят. Потоковые сбои после начала чтения объекта и Figma-состояния деталей
остаются отдельными незакрытыми пунктами.

## Ticket detail read markers

The legacy staff and public Razor details handlers mark each unread history
entry when the page loads, in addition to marking the ticket itself. Both new
details pages now post a read marker for every unread visible history entry;
staff marking only runs for the assigned specialist. The client portal
projection keeps `read` (specialist read) separate from `readByClient`, so a
client opening a message does not change the specialist indicator. Failed
individual writes can retry on the next refreshed snapshot, and successful
ones are deduplicated for the lifetime of the page. Backend integration checks
the client write, internal-history denial, and both portal flags. Figma detail
states are still awaiting visual verification.

Клиентская Figma NEW `116:14586` показывает общее число записей в заголовке
списка и count badges в боковой навигации. Портал теперь отображает итог для
активной категории и badges для категорий `all`, `work`, `clarification`,
`favorites`, `drafts`, `closed`, рассчитанные по полному `/portal` snapshot;
пагинация и поиск не уменьшают эти значения. `portalTicketCounts` покрыт
frontend unit test всеми шестью категориями. Snapshot остаётся tenant-scoped и
включает только доступные для текущего клиента публичные заявки плюс его черновики.
Живой browser walkthrough и счётчики staff screens остаются открытыми.

## NEW Figma administrator ticket detail: customer CRM link

Frame `220:16234` shows the ticket number with Russian thousands grouping and a
customer Bitrix link. The route heading now groups numeric IDs with spaces.
Ticket details now project the client's `NextCustomerUi.bitrixUrl` only for
host staff; the URL must parse as HTTP or HTTPS. Tenant callers receive null,
and the organization response explicitly omits raw `ExtraProperties` to avoid
leaking unrelated metadata. Integration checks staff projection, tenant
redaction, and raw metadata omission. Detailed browser/pixel comparison and the
other Figma ticket-detail variants remain open.

В NEW frame `194:16368` число выбранной категории показано в заголовке списка,
а не в каждой вкладке; вкладки содержат `Мои заявки`, статусы, `Все` и
`Избранное`. Live screen теперь строит заголовок из выбранного label и
server-side `totalCount`; specialist counters остаются в правой колонке и
показываются только для сотрудников с ненулевой текущей нагрузкой после выбора
по активности последних 30 дней. Проверка title helper покрывает New/Mine/Favorite,
нулевой результат и состояние загрузки. Live browser walkthrough остаётся открыт.

## Ticket section management

The legacy authenticated `TicketSections` page lists sections by name and pages
through the ABP CRUD service. Create, edit and delete are gated separately by
`TicketSection.Create`, `.Edit` and `.Delete`; list/get requires `.Get`. The
section entity is global and is not multi-tenant. The Next `/ticket-sections`
page uses a paged `LiveCatalog`, exposes actions by the same grants and calls
Nest management endpoints with the same `Id`/`Name` DTO. List defaults to Name
ascending with a page size of ten. Delete reports a conflict when tickets still
reference a section.

Added backend tests for count, sorting, paging, DTO projection and rejection of
unsupported sort expressions. The old page and target component are present, but
CRUD HTTP permission checks, the delete conflict response and Figma/browser
comparison remain open. Both page handlers and modal operations stay partial in
the matrix. The legacy host delete helper calls its operation twice due to a
fall-through after the filter-disable block; target deletion performs one
operation and avoids this duplicate-call defect.

## Assign ticket to specialist

The legacy `GiveTicketModal` selects the current responsible profile, lists host
specialist profiles in last-name order, omits rows with a blank full name, and
posts assignment under `SpecialistManagement.Create`. The new ticket right menu
uses a dedicated `GET /ticket-specialists` with `EmployeeManagement.Get`; the
response now contains host EmployeeProfile IDs (the identifier stored in
`Tickets.ResponsibleId`), and the UI applies the legacy last-name and blank-name
rules. Assignment still uses `SpecialistManagement.Create`. This fixes the former
use of a differently permissioned customer-editor specialist endpoint.

Assignment writes the ResponsibleTicket history entry, changes ResponsibleId and
audit fields, and transitions through the legacy InProgress history status. The
new route scopes the ticket to the actor's visible records, which is stricter
than the old globally unfiltered method. The menu can clear assignment through
the Create-grant route, while the old modal required a selected profile and had
a separate Delete-grant self-unassign action; the exact Figma right-menu intent
remains open.

Backend unit tests cover the specialist option query/DTO and frontend tests cover
last-name sorting plus blank-name filtering. The isolated PostgreSQL run passes
unit 100/100 and HTTP integration 48/48, including the read grant, returned
EmployeeProfile ID, assignment permissions/history and workload behavior.

## Staff message to the ticket creator

The old `WriteMessagePreviewModal` carries the ticket ID and current profile in
hidden fields. POST inserts a `TicketMessage`, then sends a separate notification
to the ticket creator with title `Сообщение по заявке {id}`, category matching
`заявк`, and a legacy `detailsMessage` URL. The new ticket detail page shows the
paged message history and inline composer. Its POST derives the author profile
from the authenticated session, checks ticket visibility, and commits message
and creator notification together; notification links now resolve to the
appropriate client or staff route. This closes hidden-profile spoofing and
partial-write gaps from the old handler while preserving the successful flow.

Disposable PostgreSQL HTTP integration passes 48/48 and covers the message DTO,
author, notification recipient/title/category/URL, visibility and failure
behavior. The modal's exact visual state, Figma comparison and text-size boundary
remain open, so both handlers stay partial in the matrix.

## Customer ticket list page — NEW Figma `116:14586`

The Razor `Pages/Tickets/Index` page builds the status navigation from tenant/creator-visible statuses, omits `Renewed`, calculates the `InProgressNew` and favorite counts, defaults to the first status, and preserves subject/service-package query values. Its DataTable sends subject text or numeric ticket ID search and requests subject-ascending order. The service supports a package ID filter, though the old page JavaScript does not pass that value in its AJAX request.

The NEW customer-list frame shows the columns `Статус`, `Тема`, `Пакет услуг`, `Номер заявки`, `Дата создания`, refresh/sort/filter/search controls, status navigation and pagination. The Next page uses these labels and controls and omits the checkbox/bulk-favorite controls absent from the frame. Search accepts a subject or numeric ticket ID; the default sort is subject ascending. Package options use the service-package catalog IDs and display names, and each portal ticket carries the IDs of its linked packages for matching.

Nest and Next portal snapshots expose the legacy navigation counts: `MyTicket` is the tenant's non-deleted ticket count, public status buckets count tenant tickets, restricted buckets count only the current creator's tickets, and favorites use the client profile's favorite links. The category badges use these values. The NEW Figma global “Мои заявки” badge appears to aggregate New + MoreDetails, based on the visible sample values 2 = 1 + 1; this formula remains an inference until confirmed against the original behavior. The calendar badge currently uses the event snapshot count.

Browser walkthrough on 5 Dec 2026 confirmed the demo login link, client home, ticket list, category counts, table rows, package filter options and desktop shell structure. The local screenshot was 648 px wide: the table adapts by omitting the creation-date column at that width. Exact Figma viewport measurements and a systematic mobile/responsive comparison remain open. The live integration-backed browser flow also remains unverified because no local backend/session was available; non-demo home requests returned 401/500. News and service-story content in demo mode still shows “Истории временно недоступны.”

## NEW Figma ticket-list implementation pass — 5 Dec 2026

Added an explicit `/client/tickets?design=new` preview target for `116:14586`,
kept the original/adapted ticket layouts intact, moved the NEW heading above the
two-column layout, and scoped the compact rows, zebra striping, white navigation
card, and badge sizing to this frame. The route appears in the Figma screen
registry and the demo design selector. A frontend regression checks that this
route stays distinct and linked to the NEW frame. This is an implementation pass,
not pixel-approval: exact 1024px Figma comparison, small-screen behavior and
authenticated data review remain open; the inventory status stays partial.

After the layout-width correction, the local demo browser at `3030` rendered the
NEW mode with a distinct heading, navigation card, ticket controls,
five-column table, zebra rows and pagination. All 120 frontend tests, TypeScript
typecheck and targeted ESLint passed. The browser data remains demo data, and the
exact Figma viewport/responsive comparison is still outstanding.

Re-reading Figma `116:14586` refined the implementation again: added the
`Главная / Мои заявки` breadcrumb, matched the 420:1230 navigation/table split
and five column proportions, set the create button to the frame's half-width,
and stretched both panels to the same desktop height. The preview selector is
hidden in this mode so the shell matches the product frame. The final live
desktop screenshot confirms these elements; the 1024×526 viewport, mobile
behavior, populated 14-row Figma fixture, and authenticated Nest-backed data
remain unverified. Matrix status remains partial.

Verified in code: frontend typecheck, targeted ESLint, 85/85 frontend tests, backend unit 101/101, disposable PostgreSQL HTTP integration 48/48, and `git diff --check`.

## Ancillary ticket Razor views — audit update

The legacy `ComposeModal` route has no repository callers; its page model is empty and its hardcoded license-expiry submit button only raises an alert. It is not a real server operation or a NEW Figma screen. The NEW expired-contract dialog is implemented in `/client/question?state=inactive` and links to the real renewal workflow at `/client/renewal`; its modal geometry and Figma icons have been aligned, with rendered screenshot comparison still open. `PreviewTicketPrintModal` only embeds `DetailsPreview` in an iframe; the new detail page downloads the PDF directly. `DetailsPreview` also writes read markers as it loads, which is not yet verified for the print flow. Both print views remain partial.

The legacy `RatingSuccessModal` was only a confirmation view. The client detail now opens an equivalent success dialog after `repository.rate` completes successfully. Its visual state is still pending comparison. Both Web and PublicWeb `TicketHistoryListPartialView` handlers are empty; their Razor partials render paged timelines, authors, read state, relative dates and attachment links. The new staff/client detail renders conversation messages, but page boundaries and relative-time presentation remain open. No direct partial caller was found in the Web project.

The NEW client detail's assigned-expert card now receives the assigned employee profile ID from the tenant-scoped portal query and renders the existing public `/EmployeeAvatar/Avatar` route, with initials retained as the no-avatar fallback. The route returns the legacy default avatar when no custom image exists. A `PortalService` test asserts both the SQL employee join and exact URL projection; actual object storage and authenticated browser image delivery remain part of the production-data smoke check.

Figma comments `1926412224` and `1943056154` add two behavior requirements: show the whole service-package catalog with tenant-linked packages first, then inactive catalog items in the displayed priority order; a client-created ticket remains in this list before a specialist is assigned. Both Nest `/portal` and the Next `/api/v1/portal` compatibility snapshot now return `servicePackages` with a tenant-scoped linked/inactive flag. The active flag follows legacy `GetListActiveServicePackagesByTenantIdAsync` semantics (linked to any non-deleted contract, not filtered by contract dates). The portal sidebar displays the complete ordered list with green active and red inactive markers. The portal ticket query already includes public unassigned tickets, matching the Figma comment.

The priority is `Базовый`, `Стандарт`, `Проф`, `Премиум`, `Сайт`, `IT`, `Претензии`, `Бухучет`, `Иные услуги`, `РГУ`, `1С: ИТС`; linked packages are promoted above the inactive list while preserving this priority. The Figma package filter uses catalog IDs and the portal snapshot exposes each ticket's linked package IDs; The Nest `/portal` snapshot now returns exact legacy MyTicket, per-status and client-favorite counts, and integration compares them with direct PostgreSQL results. The inner navigation uses those values; the global Figma My Requests badge is inferred as New + MoreDetails because its sample shows 2 while those inner counts show 1+1. Calendar badge uses the event snapshot count. Open: live browser/Figma walkthrough and responsive review.

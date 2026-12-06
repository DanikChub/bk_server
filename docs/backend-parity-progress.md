# Перенос серверных сценариев, 18 ноября 2026

Источник правил: Application и составные операции Web/PublicWeb в KV.Server.
Это журнал проверенных исправлений, а не утверждение о построчной проверке всех
495 записей инвентаря методов или завершении всего проекта.

## 5 декабря 2026 — parity отображения истории клиента

В `KV.Server.PublicWeb/Pages/Tickets/Details.cshtml` обычное сообщение длиной от
500 символов показывается свёрнутым с действиями «Развернуть» и «Свернуть…».
Перенёс это поведение в карточку клиента. Дополнительно сверил
`TicketHistoryType`: `StatusUpdate` (6) legacy показывает как bubble-сообщение,
а назначение, недозвон и изменение лимита — системными строками. Nest и Next
compatibility mapping исправлены; HTML сообщения продолжает проходить sanitizer.
Проверки: граница 499/500/501, backend unit 113/113, frontend 121/121, оба
typecheck и targeted ESLint прошли. Browser/Figma и responsive проход переписки
ещё открыты.

## 5 декабря 2026 — отдельная загрузка переписки клиентской заявки

`GET /portal` на Nest и Next compatibility adapter раньше выбирал всю историю,
все файловые связи заявок и вложения истории для каждого snapshot кабинета.
Старый PublicWeb загружает историю при открытии карточки. Убрал эти массовые
выборки из snapshot; добавил `GET /portal/tickets/:id/conversation` с проверкой
организации, видимости статуса, скрытых сообщений и вложений только выбранной
заявки. Клиентская карточка запрашивает переписку при открытии и после действий,
а общий список продолжает получать лёгкие строки заявок.

Disposable PostgreSQL runner прошёл: 113/113 unit и 50/50 HTTP integration,
включая вложение отдельного ответа, исключение внутреннего сообщения и 404 для
чужой заявки. На отдельной свежей схеме с Nest и Next runtime migrations
frontend DB integration прошёл 96/96: compatibility snapshot возвращает пустые
поля переписки, новая scoped-функция возвращает вложения одной заявки и исключает
скрытое сообщение. Frontend/backend typecheck и targeted ESLint прошли. Это
устраняет лишнюю загрузку всех бесед, но tenant-wide пагинация списка и визуальные
состояния Figma ещё открыты.

## 5 декабря 2026 — permission checks каталога разделов заявок

В PostgreSQL HTTP integration добавлены отрицательные проверки отдельных
маршрутов TicketSection: список и карточка требуют `TicketSection.Get`, создание
— `.Create`, изменение — `.Edit`, удаление — `.Delete`. Tenant-сессия без этих
grants получает 403 на каждой операции; запрещённое создание не оставляет строку
в `TicketSections`. Полный `backend/tools/test-local.ps1 -Port 55846` прошёл:
111/111 unit, 50/50 HTTP integration и Prisma deploy на чистую схему. Проверки
покрывают API и права; Figma/browser состояния, FK-ошибки удаления и точные
сообщения ABP ещё требуют отдельной сверки.

## 5 декабря 2026 — значения в Excel-отчёте статистики клиента

Усилил PostgreSQL HTTP-регрессию `GenerateStatisticsTableAsync`: она сверяет все
семь заголовков с EPPlus-экспортом и проверяет заполненные значения для раздела,
типа и ограничений за январь 2023 года, включая сумму 0 для неиспользованного
ограничения. Размеры колонок и отсутствие legacy-стилей покрываются общей
проверкой workbook. Полный `backend/tools/test-local.ps1 -Port 55845` прошёл:
111/111 unit, 50/50 HTTP integration и Prisma deploy на чистую схему.
Скачивание из авторизованного браузера и остальные заполненные экспорты всё ещё
не сверены с legacy средой.

## 5 декабря 2026 — grant на просмотр профиля пользователя клиента

Сверил `DetailsEmployee.OnGetAsync`: Razor требует только аутентификацию,
`CustomerUserProfilesAppService.GetAsync` не имеет отдельного permission и
отключает `IMultiTenant`. Обязательные downstream grants страницы — Customer.Get,
Contract.Get и Ticket.Get для списка заявок. Nest `GET /customers/:id/users/:id`
дополнительно требовал EmployeeManagement.Get, хотя рядом оставлены нужные
organization/contract/ticket grants. Удалил лишний gate только с profile detail
GET; tenant route-scope сохранён и остаётся более строгим, чем legacy global ID
lookup. Integration регрессия входит в backend auth runner и проверяет
аутентифицированного tenant пользователя без EmployeeManagement.Get. Операция
остаётся `partial`, пока не сверены cross-tenant scope и полный набор screen
callers.

В той же карточке кнопка «+ Событие» также была скрыта без
EmployeeManagement.Get, а Nest route требовал этот grant. Старый Razor всегда
показывал кнопку; `EventAppService.CreateEventAsync` не задаёт отдельный grant.
Сделал кнопку доступной и убрал лишний permission с user-event POST, сохранив
проверку сессии, существование профиля и tenant scope. PostgreSQL HTTP integration
в том же runner подтвердил создание события tenant-пользователем без
EmployeeManagement.Get и сохранение события в его организации. Полный
`backend/tools/test-local.ps1 -Port 55671`: 106/106 unit и 49/49 HTTP integration
без пропусков.

## 5 декабря 2026 — пагинация заявок в профиле пользователя клиента

На Figma `407:15032` таблица «Все заявки» при 15 строках показывает первую и
предыдущую страницы, номера 1/2, следующую и последнюю. Новый экран раньше
показывал только предыдущую/текущую/следующую и не скрывал навигацию при одной
странице. Реализованы numbered pages с first/previous/next/last, компактные
многоточия для длинных списков и legacy-условие видимости пагинации: она скрыта,
когда страниц не больше одной. Параметры запроса по-прежнему используют размер
страницы 10 и сортировку по последним заявкам из NEW Figma. Проверки утилиты и
разметки страницы добавлены; browser/responsive comparison остаётся открытым.

Продолжение: восстановлен выпадающий выбор размера страницы. Старый
`EmployeeDetailsTicket.js` оставляет length selector DataTables включённым; NEW
Figma показывает текущие 10 записей, а Nest DTO принимает `maxResultCount` до
1000. Добавлены варианты 10/25/50/100; размер передаётся вместе с правильным
skipCount, смена размера возвращает список на первую страницу и пересчитывает
границы пейджера. Проверки query projection, четырёх вариантов и разметки
selector: `customer-user-ticket-query.test.mjs` — 4/4; frontend typecheck прошёл.

## 5 декабря 2026 — оценка ответа доступна до закрытия заявки

Сверил статус «В работе» на Figma NEW `139:456` со старым
`KV.Server.PublicWeb/Pages/Tickets/Details.cshtml` и
`TicketsPublicAppService.SetRatingTicketAsync`: кнопка всегда выводится, а
setter не проверяет статус. Новый экран ошибочно отключал кнопку до статуса
«Закрыта», а demo repository отвергал POST для заявки в работе. Удалил оба
статусных ограничения; во время запроса кнопка по-прежнему блокируется. Обновил
генератор parity matrix и Figma inventory. Проверки: `node --test
tests/client-portal.test.mjs` — 16/16, frontend typecheck прошёл. В тесте
подтверждено выставление 5 звёзд заявке `165593` со статусом «В работе».
Полноценный authenticated browser walkthrough и визуальное сравнение остальных
состояний деталей по-прежнему открыты.

## 5 декабря 2026 — проекции связанных пакетов договора

HTTP integration теперь проверяет триггерные `ServicePackagesData` при работе
через Nest: добавление пакета обновляет кэш договора и организации, замена
обновляет кэш договора, удаление последней tenant-связи убирает пакет из кэша
организации. Даты отдельной ContractServicePackage строки по-прежнему проверяются
независимо от payload и берутся из договора для маршрута замены.
Полный backend runner прошёл: 104/104 unit и 49/49 PostgreSQL integration.
Проверки активных/будущих пакетов и soft-delete уже присутствуют. Повторные
связи с одинаковым именем проверяются на активном и неактивном маршрутах;
отдельная пара имён `NULL`/`""` подтверждает различие группировки C# и SQL.
Полный backend runner после этих проверок прошёл: 104/104 unit, 49/49
PostgreSQL integration. Подсчёт связей, остальные границы дат, все caller-ы и
состояния Figma остаются открытыми.

## 5 декабря 2026 — generated API tenant package catalog

По обоим старым `app-proxy.js` проверил маршрут
`api/app/crud-service-package/service-package-by-tenant-id/{tenantId}` и
реализацию `GetListServicePackageByTenantIdAsync`. Добавлен Nest route с правом
`Contract.Get` и точным URL, включая сегмент `/app`: host получает весь каталог,
tenant получает пакеты только первого неудалённого договора (без фильтра дат и
без объединения нескольких договоров). Также восстановлены сгенерированные
`POST .../to-list` и `GET .../service-pacakage`; оба выдают полный каталог без
сортировки. Unit проверки фиксируют tenant scope и форму запроса; PostgreSQL
HTTP integration проверяет host-ветку, пакет без договора, совпадение всех трёх
списков и отклонение анонимных запросов. Backend runner после изменения прошёл:
106/106 unit и 49/49 PostgreSQL integration; Prisma migrations и fresh-schema
deploy прошли.

Сверил и четвёртый generated method: `DELETE
api/app/crud-service-package/service-package-by-id?contractId=...&packageId=...`.
Nest теперь проверяет глобальный пакет, затем удаляет только заданную связь,
не добавляя tenant-scope договора (как старый сервис), и возвращает HTTP 200
без тела. PostgreSQL HTTP integration подтверждает отказ анониму, 200 без тела
для host-сценария и физическое удаление только требуемой связи. Полный backend
runner после всех четырёх generated routes прошёл: 106/106 unit и 49/49
PostgreSQL integration; Prisma migrations и fresh-schema deploy прошли.

## 5 декабря 2026 — дубликаты названий пакетов

Повторная сверка `GetListNotActiveServicePackagesByTenantIdAsync` обнаружила,
что legacy вычитает ID из уже сгруппированного по Name списка активных пакетов,
а Nest исключал все связанные ID. Исправил inactive-каталог: он теперь
вычисляет те же оставшиеся ID. HTTP integration создаёт два разных связанных
пакета с названием «Поддержка», проверяет один элемент активного списка и
проверяет, что второй ID появляется в inactive, если он не был выбран `First()`.
Порядок исходного запроса не задан ни в C#, ни в Nest; тест не закрепляет
произвольный выигравший ID. Backend runner прошёл: 104/104 unit и 49/49
PostgreSQL integration.

## 5 декабря 2026 — no-op при замене пакета отсутствующего договора

Сверил `CrudContractService.UpdateDetailsAsync` с Nest
`PUT /contracts/:id/service-package`: C# успешно завершает операцию без записи,
если договор отсутствует или удалён. Nest теперь сохраняет это поведение и
оставляет tenant-фильтр выключенным, как legacy метод. Добавлена PostgreSQL HTTP
проверка: для отсутствующего ID ответ 200, строк связи пакета не появляется.
Полный backend runner прошёл: 104/104 unit и 49/49 integration; typecheck
прошёл. `format:check` по-прежнему указывает только на прежние форматные
отклонения в `customers.service.ts` и `oidc.service.ts`.

## 5 декабря 2026 — комментарий и уведомление об оценке ответа

Клиентская форма передаёт необязательный Comment. Nest в Prisma-транзакции
сохраняет Rating/RatingComment и audit-поля заявки; если исполнитель назначен,
создаёт ему персональную запись «Оценка ответа» с URL заявки и неизменяемым
снимком балла и комментария. GET/POST рейтинга и общий notification projection
возвращают поля совместимым PascalCase DTO. Новая миграция добавляет nullable
колонки без изменения baseline; прежние вызовы без Comment и notifications
остаются валидны. Figma уведомлений показывает звёзды и курсивный комментарий,
которые теперь отображает лента.

Проверки: frontend test — 101/101, typecheck, целевой ESLint и production build
прошли. Backend `test-local.ps1` прошёл 104/104 unit и 49/49 PostgreSQL
integration tests; проверены comment payload, GET/POST DTO, повторные снимки,
получатель, категория, URL и notification API projection. Baseline catalog
остался неизменным: тест отдельно сравнивает его с тремя ожидаемыми runtime
колонками. Backend typecheck прошёл. Полный `format:check` всё ещё отмечает две
несвязанные ранее изменённые службы (`customers.service.ts`, `oidc.service.ts`);
затронутые файлы отформатированы. Операции оценки и уведомлений остаются
`partial`: demo browser walkthrough подтвердил комментарий, позицию звёзд,
видимую кнопку отправки и структуру ленты. На 1905px CSS viewport проверена
геометрия панели (x=239/y=203), колонки категорий и серой ленты под поиском
(x=669); при 390px viewport (375px CSS width) горизонтального переполнения нет.
Authenticated browser walkthrough против реального Nest, success-state и
пиксельное сравнение всех Figma состояний/размеров ещё открыты.

## 5 декабря 2026 — главная клиента: stories и Figma fallback

Сверил клиентскую главную с legacy `createStories.js`: группы News и Services
занимали два верхних banner/carousel-слота и открывали страницы stories, а не
рендерились отдельными сообщениями над статичными промо-баннерами. Перенёс обе
группы в соответствующие верхние слоты. При доступных данных показываются cover,
автопереход, точки и просмотр slide; если список пуст или API недоступно —
показывается соответствующий Figma banner без текста ошибки и без сдвига
основного контента.

Сверил NEW frame `106:15389`: topbar 61 px, content начинается на x=240,
баннерная сетка 1103:539 с gap 18 px и aspect 1103/423. CSS выровнен под эти
значения; desktop screenshot после изменения совпал по сетке, отдельная проверка
при 640 px подтвердила видимость fallback. Из `createStories.js` также перенесены
отдельные случайные интервалы внешних News/Services carousel и 3-секундная смена
фото внутри story, с прогрессом, клавишами-стрелками и Escape.

`npm test` — 100/100, typecheck и целевой ESLint прошли. Live
`stories/client/group/News` и `Services` локально отвечают 401 без клиентской
сессии; backend integration покрывает авторизованные story/slides endpoint, но
browser walkthrough с реальными slides пока не проведён. Полная responsive и
pixel-level сверка всех состояний остаётся открытой, строка главной — `partial`.

## 4 декабря 2026 — авторизация клиентского кабинета

Сверка PublicWeb `/` выявила class-level `[Authorize]` в старом кабинете: новый
`/client` мог показать оболочку до того, как защищённый API вернёт отказ. В
`ClientShell` добавлена предварительная проверка `/api/auth/session`; при 401
пользователь возвращается на `/client/login` с исходным внутренним адресом.
Страницы входа и восстановления публичны, demo-режим сохраняет прежний просмотр.
Сами API продолжают независимо проверять сессию и tenant.

Проверки: frontend typecheck, ESLint для `client-shell.tsx` и 73/73 frontend
теста прошли. Проверка реального браузерного перехода для анонимной и истёкшей
сессии остаётся открытой. Старый `OnPostLoginAsync` запускал OIDC challenge;
текущая форма создаёт локальную сессию через логин/пароль, поэтому внешний OIDC
контракт не перенесён. Матрица: 415 partial, 68 not-audited, 12 not-applicable;
полностью проверенных строк пока нет.

## 4 декабря 2026 — полное self-service редактирование клиентского профиля

Сверены `PublicWeb/Pages/Profile/EditModal` и `CustomerUserProfilesAppService.UpdateAsync`:
старая форма передавала фамилию, имя, отчество, должность, телефон и дату рождения;
сервис также обновлял email, когда он задан. В NEW Figma есть действие
«Изменить данные», но нет кадра открытого диалога. Портальная форма теперь включает
все три поля ФИО и сохраняет их вместе с должностью, телефоном, email и датой.

Nest `PATCH /portal/profile` и сохранённый Next `/api/v1` handler обновляют поля
клиентского профиля и Identity в одной транзакции. Целевой профиль выбирается по
сессии и tenant пользователя; прежний передаваемый profile ID заменён на
self-service область, которая не позволяет менять чужого пользователя или host
профиль. Исправлен SQL для `NormalizedEmail` с явным `varchar` cast.

Проверки: frontend 74/74, typecheck, targeted ESLint и Next production build;
backend unit 97/97 и disposable PostgreSQL HTTP integration 48/48. Интеграция
проверяет ФИО, должность, телефон, профильный и Identity email, дату рождения,
запрет host-актеру и восстановление исходной строки для соседних сценариев.
Форматирование backend прошло. Сравнение открытого диалога в браузере с Figma
остаётся открытым. Матрица: 417 partial, 66 not-audited, 12 not-applicable;
полностью проверенных строк по-прежнему нет.

## 4 декабря 2026 — клиентский inbox и старые ссылки уведомлений

Перенесён неаудированный `PublicWeb/Pages/Inbox`: клиентский `/client/notifications`
использует персональные статусы, категории, поиск, страницы и пометку прочтения;
старый `/Inbox` выбирает клиентский или staff inbox по текущей сессии. Ссылки вида
`/Inbox?handler=Redirect&id=...` проверяют владельца, помечают уведомление прочитанным
в транзакции и маршрутизируют известные URL заявки на новую карточку. Для клиентской
заявки дополнительно проверяется `scopeTicket`; внешний или повреждённый адрес
не открывается. Если связанная заявка уже недоступна, пользователь остаётся в inbox.

Проверки: frontend 76/76, TypeScript, targeted ESLint и Next production build;
сборка содержит `/client/notifications` и динамический `/Inbox`. Unit-проверки
покрывают клиентские URL, ограничение доступными заявками, небезопасные цели и
legacy redirect URL. Nest integration уже проверяет персональный список, чтение,
статусы и отказ на чужой ID. Сам Next database redirect handler и браузерный переход
ещё не проверены end to end. В инвентаре NEW Figma нет client inbox frame (есть
только admin notifications frame `240:2075`); полное визуальное совпадение не заявляю.
Матрица: 419 partial, 64 not-audited, 12 not-applicable; complete пока 0.

## 4 декабря 2026 — сброс пароля пользователя клиента

Проверены обе строки старого `ChangePasswordModal`: GET только подставлял ID
профиля в форму, POST вызывал `ResetUserPasswordByIdAsync`. В новой карточке
пользователя клиента поле сброса использует `PUT /users/customer-profiles/:id/password`;
Nest проверяет `EmployeeManagement.Edit`, а пароль — по настройкам Identity
клиента. Сохраняются Identity hash и ABP-совместимый `EncryptedPassword`.
Транзакция также обновляет security/concurrency stamps и аудит, снимает lockout,
отзывает активные сессии, очищает legacy `NextSessions` и записывает security log.
Эти дополнительные эффекты не были явными в Razor обработчике, но соответствуют
требованиям безопасности целевого runtime.

Существующая PostgreSQL HTTP integration проверяет восстановление сессии после
сброса, отказ старого пароля, вход с новым паролем, чтение зашифрованного значения
и профильный ID, отличный от Identity ID. Открытое состояние старого modal не имеет
подтверждённого NEW Figma frame; браузерная сверка формы и legacy URL ещё не закрыта.
Поэтому обе операции отмечены `partial`, не `complete`; матрица: 421 partial,
62 not-audited, 12 not-applicable из 495.

## 4 декабря 2026 — совместимость EmployeeAvatarController

Перенесён старый URL `/EmployeeAvatar/Avatar`, используемый Razor через
`Url.Action` на карточке заявки и странице сотрудника. Next route проксирует
его в Nest `/api/employee-avatar/avatar`, включая старый параметр с опечаткой
`indentityUserId`. При совпадении host-профиля Identity ID имеет приоритет;
если профиль не найден, используется `employeeId`. Запрос ограничен
неудалёнными сотрудниками host-tenant, требует авторизованную сессию, возвращает
`application/octet-stream` с `public, max-age=180` и отдаёт штатный
`default-avatar.png`, если профиль, метаданные или объект отсутствуют.
Пустая страница `Index` не переносилась: одноимённого Razor view нет, вызовов
кроме изображения не обнаружено.

Проверки: backend unit 97/97 и disposable PostgreSQL HTTP integration 48/48;
интеграция проверяет оба идентификатора, приоритет и fallback, байты аватара,
заголовки, default image и 401 без сессии. Frontend `test:backend` — 52 passed,
32 пропущены из-за отсутствия его отдельной тестовой БД; включая проверку
proxy URL и заголовков. Backend format check и оба typecheck прошли. Production
build Next успешно собрал dynamic route `/EmployeeAvatar/Avatar`. Реальный
браузерный переход со старой Razor-страницы, production S3 и локальный файловый
cutover остаются эксплуатационными проверками.

| Аудит | Реализация | Проверка |
| --- | --- | --- |
| B01 | Ответ и уведомление автору в одной транзакции; внутренний текст не попадает в уведомление | Адресат, отсутствие самоуведомления, откат |
| B02 | Основной и дополнительные менеджеры; ограничение списков роли менеджера; экспорт использует тот же список | Дополнительный менеджер, счётчики/списки |
| B03 | PATCH заявки с проверкой ссылок, tenant и пересчётом срока при смене типа | Разрешённые поля, подмена автора, откат |
| B04 | Legacy `OnPostRightNavMenuAsync` сохраняет событие, статус, раздел, исполнителя, тип и лимит последовательно отдельными командами; более ранние действия остаются при поздней ошибке. | Правая панель использует тот же порядок и grants. Unit-проверки подтверждают шесть вызовов в порядке исходника, остановку на ошибке и сохранение ранее выполненных запросов. PostgreSQL integration проверяет отдельные операции и их ограничения доступа. |
| B05 | Миграция 005 исправляет месячные агрегаты при переносе/удалении заявок и истории; одна последняя настройка договора | Границы года/месяца, несколько настроек, удаление, конкурентность |
| B06 | ZIP scope=all/ticket/history; история проверяется на принадлежность и внутреннюю видимость | Набор файлов, чужой tenant, внутренняя история |
| B07 | Пагинация историй/слайдов, перенос слайда, отложенная очистка изображений с повторными попытками | Реальное HTTP S3-хранилище теста, общий используемый файл сохраняется |
| B08 | Административные аватары по Identity ID, профили существующих Identity, каталог Identity | Права, tenant, контейнер public, замена |
| B09 | Связанные/несвязанные пакеты отдельно от пригодности по датам; замена пакета; первый активный договор | Истёкший связанный пакет, публичные условия договора |
| B10 | Отдельные Get/Create/Delete для тэгов; каталог 93 имён разрешений из исходника | Положительные и отрицательные grants; все группы ещё требуют итоговой матрицы |
| B11 | Персональные счётчики, категория/автор в списке, устойчивое время прочтения | Чужие уведомления, повтор прочтения |
| B12 | Счётчики статусов используют те же условия, что список, включая mine/favorite/manager | Согласованность с доступными заявками |

Дополнительно перенесены создание от имени клиента, отдельная переписка
TicketMessages с уведомлением, календарь сотрудника по CreatorId независимо от
tenant заявки, исходные колонки XLSX и метаданные печатной заявки. PDF содержит
данные и авторов истории, но его верстка не повторяет прежний HTML-макет.

Восстановление пароля и email MFA используют одноразовые хешированные токены,
срок действия и SecurityStamp. Смена пароля отзывает сессии. Письмо доставляет
worker через SMTP; реальный провайдер почты ещё не настроен. Эти функции не
заменяют протокольный сервер OpenIddict.

`005_runtime_statistics.sql` устанавливается поверх существующей схемы;
`006_account_recovery.sql` добавляет таблицу токенов. Baseline `init.sql` сохранён.
После резервного копирования и миграции существующих данных: `npm run db:statistics`
пересчитывает договоры по одному с транзакцией. Исправления намеренно исключают
soft-deleted записи и умножение списаний на историю настроек. Прошлые MaxCount
сохраняются, текущий месяц получает актуальное значение.

Конкурентный тест выявил конфликт FOR UPDATE с KEY SHARE внешнего ключа.
Замена на FOR NO KEY UPDATE сохраняет последовательность пересчётов и устраняет
этот конфликт. Повторы транзакций при 40001/40P01 ограничены тремя попытками.

Проверено: production build, TypeScript, ESLint, 45 frontend-тестов, 36 backend-тестов
и HTTP-проверка production-сервера на новой отдельной PostgreSQL 17 (включая PATCH,
уведомление после ответа, каталог разрешений и страницы восстановления). S3 в этих тестах —
локальный HTTP-сервер; настоящие S3/HTTPS проверяются отдельным verify-showcase.

Развёрнуто на `https://consulting-lk.103-74-92-127.sslip.io` (код 6d95b6c,
включая дополнительные DTO/списания ниже; повторная HTTPS/S3-проверка прошла).
Перед миграцией сделан pg_dump в закрытый каталог сервера `backups`.
Миграции 004–006 применены; пересчитаны оба демонстрационных договора.
Шесть аккаунтов и настоящий S3 прошли verify-showcase, включая новые PATCH,
историю и уведомление клиенту. Все контейнеры работают, фоновые задания завершены.
Календарь isdayoff проверен через HTTPS API стенда на ноябре 2026: 30 дней,
20 рабочих, 4 ноября нерабочий. Это явный альтернативный источник дат;
старый production-calendar сохранён и требует оплаты подписки владельцем.

Методы старого `WorkCalendarAppService` теперь доступны через Nest:
`GET /api/calendars/count-days` (permission `Calendar.Get`) и
`GET /api/calendars/holidays` (аутентифицированный). HTTP integration test проверяет
оба контракта на кэшированном году, отсутствие токена, распределение праздников
и рабочих суббот; unit tests сверяют округление C# `Convert.ToInt32`. Боевой вызов
production-calendar.ru и ошибки провайдера остаются отдельной открытой проверкой.

События перенесены в Nest `GET/POST/PATCH/DELETE /api/events`: даты строго
внутри переданного периода, фильтры по текущему tenant или CreatorId (`mine=true`),
выборка по заявке и мягкое удаление. Чтение требует `Event.Get`; самостоятельное
создание — `Calendar.Create`; связанное с заявкой событие проверяет её видимость и
берёт tenant из заявки. Обновление/удаление проверяет tenant/автора и соответствующие
`Calendar.Edit`/`Calendar.Delete`, записи аудита сохраняются. REST-CRUD события,
кроме создания/выборок Application service, является поведением Next.js API;
старый `EventAppService` содержит только методы чтения и создание. Integration
проверяет создание события на заявке, выборку по заявке/периоду, mine-фильтр,
tenant-область, update и soft-delete. Отрицательная проверка без `Event.Get` ещё
не добавлена. Полные проверки создания
из customer modal, связанной формы заявки, внешних клиентов и Figma-представления
ещё остаются открытыми.

Профили сотрудников: Nest покрывает host-каталог, поиск/сортировку/страницы,
создание, получение по profile ID/username/Identity ID, список ролей, чтение старого
пароля и изменение профиля/пароля/ролей. Старый `EmployeeProfileAppService`
разобран по всем 12 методам; в CSV внесены права, host-границы, Identity email
`@kv.system`, отдельный профильный email, аудит и ограничения. Перенесены также
загрузка/выдача аватара: UI отправляет файл в Nest, Nest пишет байты в S3 public,
метаданные в `UploadedFiles`, обновляет ссылку профиля и ставит заменённый файл в
очередь безопасной очистки. Integration проверяет чтение байтов по profile ID и
Identity ID, замену, очередь и отказ текстовому файлу. Отдельно остаются реальные
S3/сбой компенсации, граница размера, точный старый blob URL, кейсы replacement
ролей и Figma-геометрия форм сотрудника.

Годовщины дней рождения клиента выведены из прямого Next SQL в Nest `GET
/users/birthdays`. Выборка пересчитывает год рождения на текущий, корректно
обрезает 29 февраля в невисокосном году и включает границы интервала. Проверено
включение точного дня, исключение соседнего дня и отказ tenant-пользователю.
Старый C# метод требует `Customer.Profile.Get`, текущий REST контракт —
`CustomerManagement.Get`; точное сопоставление grant и поведение расширения
`DateTime.IsBetween` ещё проверить на оригинальной сборке.

Пользователь выбрал Gmail как временного отправителя и отдельно подтвердил
передачу пароля приложения на свой демосервер и тестовое письмо на собственный
адрес. Секрет перенесён в закрытый `.env` (600), временный файл сервера удалён.
Настройки не включены в Git. Первые IPv4-проверки портов дали timeout;
последующая настоящая SMTP-проверка прошла: аутентификация подтверждена,
Google принял одно согласованное тестовое письмо. App/worker получают настройки
после пересоздания контейнеров. Доставка во входящие ещё требует проверки получателем.

Открыто: реальный OIDC/внешний SSO, исторический SQL Server импорт и контроль рабочих
данных/файлов, недоступные контентные провайдеры, полная матрица
эффективных grants всех старых операций, большие объёмы и аварийные сценарии.
Figma и соответствие экранов требуют отдельной UI-проверки.

Дополнительная сверка TicketHoursSpentHistoryAppService, NewsAppService и
PostsAppService: GET `/api/v1/tickets/:id/spent` возвращает суммы по типу ограничения,
с правильной настройкой договора и фильтром внутренней истории клиента. Создание
списания возвращает ConstraintTypeName. Старые новости преобразуют вложенный
thumbnail в CoverUrls; статьи Posts дополнены прежним плоским DTO `items` при
сохранении `data` для нового интерфейса. `totalCount` использует meta.pagination.total,
а не длину одной страницы. Добавлены проверки пагинации/формата/tenant: 38/38 backend.

Аватар пользователя клиента: перенесён из Next SQL/S3 в Nest. `/customers/:id/users/:userId/avatar`
проверяет область профиля относительно клиента; `/customers/users/by-identity/:id/avatar`
сохраняет совместимость старого `/api/v1/users/:IdentityUserId/avatar`. Пользовательский
экран клиента показывает аватар и загружает PNG/JPEG/WebP до 5 МБ при наличии
`EmployeeManagement.Edit`. Nest хранит файл в tenant namespace публичного S3,
создаёт `UploadedFiles`, обновляет `UserAvatarFileId` и ставит заменённый объект
в `file.delete-if-unreferenced`; при ошибке транзакции выполняется компенсация.
Интеграционный сценарий проверяет пустое состояние, upload/read по обоим URL,
замену/очередь очистки и отказ не-изображению. Реальный S3, аварийная компенсация,
граница размера и соответствие старому grant остаются в аудите.

Список пользователей клиента (`CustomerUserProfilesAppService.GetListAsync`): сверены
фильтры по имени, фамилии, отчеству, дате рождения и должности, размер страницы по
умолчанию, исключение удалённых Identity users, tenant-граница и сортировки. Nest
расширен безопасным разбором нескольких полей сортировки через запятую, сохраняя
старые алиасы `responsibleFullName`, `shortName` и `contractStartDate`. Интеграционные
проверки теперь включают фильтры по первой/средней части ФИО, дате, должности,
`maxResultCount=0`, сортировку и недопустимую дату. Открыты методы Dynamic LINQ с
выражениями/форматами, которые не входят в наблюдаемый контракт старых экранов, и
точные правила локализованного сравнения строк.

Профиль клиента: сверены `GetCustomerByUserNameAsync`, `GetAsync` и
`GetColleaguesByIdentityUserIdAsync` с реализацией кабинета. Список коллег теперь
исключает текущий профиль и удалённые Identity-записи, но сохраняет заблокированных
пользователей, как старый запрос с ABP soft-delete фильтром. Добавлен отдельный
PostgreSQL интеграционный сценарий на self-exclusion, блокировку, удаление и чужую
организацию. Первоначальный вариант lookup кабинета получал профиль по текущему
Identity ID; общий username/profile-ID паритет был закрыт последующим срезом ниже.

Продолжение этого среза: добавлен аутентифицированный Nest `GET
/users/customer-profile?userName=` с точным username lookup и DTO-полями из
AutoMapper (включая username, phone, активность и display name организации).
`GET /customers/:id/users/:profileId` расширен audit/identity/tenant полями и
проверен с profile ID, намеренно отличающимся от IdentityUserId. C# username
lookup не имел отдельного grant и отключал multi-tenant фильтр; новый lookup
сохраняет это поведение. Customer-card маршрут остаётся tenant/customer-scoped и
требует `EmployeeManagement.Get`, то есть grant строже, чем у самого C# `GetAsync`.
Неоднозначные одинаковые username в разных tenant по-прежнему разрешаются первым
совпадением без сортировки, как в исходном LINQ запросе.

Отдельный `GetColleaguesByIdentityUserIdAsync` теперь доступен через
аутентифицированный `GET /users/colleagues/:identityUserId` без дополнительного
grant, как в C#. Возвращаются те же-организационные профили с Identity-полями;
inactive-аккаунты сохраняются, soft-deleted Identity users исключаются. Условие
самоисключения намеренно повторяет исходник `profile.Id != identityUser.Id`;
интеграция проверяет этот контракт на профильном ID, отличном от Identity ID, и
пустой список для отсутствующей Identity-учётки. Portal snapshot продолжает
использовать фактический profile ID для своего экрана.

Профили пользователей клиента: реализованы `GetIdentityUsersByTenantIdAsync`,
`GetRolesByIdAsync`, `GetIdentityUserByIdAsync`, `GetUserPasswordAsync` и
`ResetUserPasswordByIdAsync`. Nest сохраняет старую адресацию через
`CustomerUserProfiles.Id`, в том числе когда профильный ID отличается от
Identity ID; список Identity users требует `EmployeeManagement.Get`, роли и
Identity DTO используют тот же grant, чтение пароля — старый
`EmployeeProfileManagement.Create`, сброс — `EmployeeManagement.Edit`.
Сброс меняет hash и SecurityStamp, завершает активные сессии, сохраняет
`EncryptedPassword` и security log. Создание профиля тоже сохраняет зашифрованный
пароль, если включена legacy-совместимость. Расшифровка использует формат ABP
AES-CBC/PBKDF2 и стандартные ABP salt/IV, если они не переопределены.
Проверка эталонного ciphertext выполнена на отдельной PostgreSQL: 14/14 unit и
28/28 integration; frontend — 47/47 тестов, 19 дополнительных proxy/backend
тестов прошли, ещё 37 пропустились без отдельной внешней БД. Настройка
`LEGACY_PASSWORD_ENCRYPTION_*` в целевом окружении и точное визуальное сравнение
экранов остаются открытыми.

Проверен и сохранён прежний paged API-формат `/api/v1/identities`: Next proxy
направляет его в Nest `/users/identity-directory`, который сохраняет host-only
`UserManagement.Get`, фильтр `tenantId`, `skip`/`take`, поиск, `totalCount` и
флаги наличия customer/employee профилей. Он отделён от C#-совместимого списка
`/users/identities?tenantId=`, возвращающего `IdentityUserDto[]`.

2 декабря перенесён `NotificationAppService`: Nest/Prisma обслуживает категории,
статусы с пользовательскими счётчиками unread/read/all, список с фильтрами и
пагинацией, count с category/status ID, detail, owner-scoped read, поиск категории
и создание уведомления для внутренних caller-ов. Next `/api/v1/notifications`
полностью проксирует запросы в Nest; пользователь берётся только из bearer
principal. Integration проверяет PascalCase DTO, категории и автора в списке,
счётчики, status-ID фильтр, фиксацию Seen и отказ в доступе к чужому уведомлению.
`backend/tools/test-local.ps1 -Port 55523`: 16/16 unit и 29/29 integration;
backend/frontend typechecks прошли, backend format:check прошёл. Figma-визуальная
сверка остаётся открытой.

Проверены все три старых producer call sites: два ответа на заявку (staff/public)
сводятся к `POST /tickets/:id/reply`, а `WriteMessagePreviewModal` — к
`POST /tickets/:id/messages`. Reply записывает уведомление владельцу только при
другом авторе; message уведомляет владельца так же без self-check, как и старый
modal. Disposable integration теперь сверяет точного получателя, создателя,
заголовок и переходный URL для обоих сценариев, а также отсутствие self-reply
уведомления. Временная тестовая заявка удаляется вместе с историей, чтобы не
влиять на tenant fixture. Полный suite после этого изменения: 16/16 unit,
29/29 integration.

2 декабря перенесён модуль Stories: Nest покрывает management/client endpoints, S3 upload/download, image cleanup jobs и legacy URL proxy. Добавлены staff страницы списка историй и слайдов с CRUD, permission gating и загрузкой картинок; на клиентскую главную возвращены группы News/Services и просмотр слайдов. Integration на отдельной PostgreSQL: 16/16 unit, 29/29 integration; backend typecheck/format и frontend typecheck/lint прошли. Подробная сверка сценариев: docs/stories-parity-audit.md. Точное визуальное сравнение с Figma пока недоступно через Figma MCP.

Продолжение 2 декабря: перенесены все пять методов `TicketStatusAppService`, включая унаследованные `GetAsync`/`GetListAsync`, в Nest; Next `/api/v1/ticket-status/**` проксирует legacy URL. Сохранены PascalCase DTO, host/client и soft-delete фильтры, private/public count semantics, оба варианта favorite и nullable status count. Integration-сценарий сравнивает значения с PostgreSQL для host/client, проверяет гостевой 401 и list/detail. Backend `format:check` и `typecheck`, frontend typecheck и route lint прошли. Полный suite после исправления порядка Nest routes: 16/16 unit и 30/30 integration. Матрица обновлена: 187 partial, 308 not-audited; полностью закрытых пунктов всё ещё нет. Подробности и оставшаяся Figma/Razor сверка: `docs/tickets-parity-audit.md`.

Продолжение 2 декабря: `CrudAnswerTemplateService` перенесён на Prisma/Nest с CRUD grants, paged/sorted list, legacy PUT, `ToListAsync` и ответной формой; Next `/api/v1/catalogs/answer-templates` теперь проксирует Nest. Сохранено старое разделение прав: management CRUD требует `AnswerTemplate.*`, а оба списка для формы требуют только вход. Страница администрирования показывает действия согласно Create/Edit/Delete, карточка заявки загружает шаблоны прямо из Nest. Integration проверяет гостевой отказ, list/detail, сортировку на двух строках, пагинацию, alias, список клиента без management grant, все отказы CRUD по grants, PATCH/PUT и физическое удаление. Backend: 16/16 unit, 30/30 integration, format/check/typecheck; frontend typecheck/lint затронутых файлов прошли. Матрица теперь 194 partial, 301 not-audited; Figma-визуальное сравнение и форматирующие возможности старого Summernote остаются открытыми. Сверка: `docs/answer-template-parity-audit.md`.

Продолжение 2 декабря: экран управления пакетами услуг переведён с Next SQL resource на Nest /service-packages. Добавлены точные permission gates ContractStatus.Get/Create/Edit/Delete для навигации и действий. Legacy /api/v1/catalogs/service-packages теперь также адаптирует casing, paging, PATCH→PUT и DTO к Nest; прямой SQL fallback для этого каталога удалён. Существующий backend integration покрывает CRUD, права и связи пакета с контрактом; новые проверки подтверждают paging/DTO адаптера и преобразование PATCH в PUT. Frontend typecheck и lint затронутых файлов прошли. Остались аудит старых Razor-only методов/tenant behavior и сравнение экрана с Figma.

Продолжение 2 декабря: CRUD разделов заявок переведён с Next SQL resource на Nest. Административный список /ticket-sections/management требует TicketSection.Get, CRUD сохраняет grants TicketSection.Create/Edit/Delete, а отдельный список для авторизованных форм остаётся на /ticket-sections без дополнительного grant. UI использует защищённый Nest список и Nest CRUD; legacy /api/v1/catalogs/ticket-sections проксируется в Nest, PATCH преобразуется в PUT, PascalCase DTO сохраняется. Добавлена PostgreSQL integration-проверка списка, запрета tenant actor и create/update/delete; frontend proxy покрывает алиас. PostgreSQL suite прошёл: 16/16 unit и 30/30 integration; backend format/typecheck и frontend typecheck/lint прошли, proxy tests 17/17. ABP paging/sorting сверены: skipCount/maxResultCount, default 10, сортировка по Id/Name с compound tie-break по Id; Figma экран остаётся открытым. Матрица: 201 partial, 294 not-audited.

Продолжение: подключено управление MFA для сотрудников и клиентов на /security и /client/security: просмотр статуса, настройка TOTP, подтверждение включения, показ одноразовых recovery-кодов, перевыпуск и отключение. Authenticated Next proxy разрешает только self-service auth/two-factor маршруты. Исправлен DTO, который раньше блокировал recovery-код на endpoints disable/regenerate; login input и schema теперь принимают сгенерированный формат 5-5. Проверяется одноразовый recovery-код при перевыпуске и отключении и очищается набор кодов после выключения; визуальная сверка с Figma остаётся открытой.

Срез матрицы на 2 декабря: 203 из 495 пунктов имеют статус partial (41,0% пунктов затронуты), 292 (59,0%) ещё not-audited. Матрица пока не использует статус complete, поэтому эти числа нельзя выдавать за процент готовности. В старом Next integration-файле удалены проверки, импортировавшие уже удалённые Notifications, Stories и Reports модули; их поведение проверяется актуальным Nest integration suite. Frontend backend набор после чистки запускается: 25 passed, 32 skipped без BACKEND_TEST_DATABASE_URL.

Продолжение: полный `UpdateTicketAsync` сверен с C# DTO и AutoMapper: все сохраняемые DTO-поля покрыты Nest mapping; integration assertions расширены для tenant, status, section, creator, contract и обоих read markers. Unit/PG integration повторно прошли: 16/16 и 30/30. В legacy SQL triggers смена типа/секции пересчитывает новый monthly bucket и оставляет прежний; исходный C# full update напрямую вызывает repository `UpdateAsync`, поэтому Nest сохраняет это наследуемое поведение. Полный Figma edit state и browser путь остаются открытыми.

Продолжение: методы `PostsAppService.GetArticlesAsync/GetNewsAsync` синхронизированы с ABP DTO: `totalCount` равен размеру страницы, article DTO включает null CategoryName/TypeMaterial (C# AutoMapper их не заполняет), Strapi meta не выдаётся как часть legacy envelope. Client portal теперь читает `items` из Nest и отображает оба формата article/news DTO; `/api/v1/content/*` также проксирует Nest, удалён дублирующий Next content adapter. Backend `test-local.ps1 -Port 55550`: 17/17 unit, 31/31 integration; frontend backend-набор 26 passed/32 DB-gated skipped, typecheck и затронутый ESLint прошли. Live Strapi/Article SEO conversion остаются открытыми; подробности в `docs/content-parity-audit.md`. Обе строки Posts в матрице переведены из not-audited в partial.

Продолжение Posts: добавлено исходное поведение при ошибке JSON-десериализации: пустой `{totalCount:0,items:[]}` для неразбираемого тела провайдера; parseable payload без массива data остаётся ошибкой. Backend unit suite после изменения: 17/17, typecheck и format:check прошли. Field mapping SEO остаётся открытым: DTO ожидает `string[]`, а source model содержит `List<Seo>` без найденного конвертера. `dotnet` не установлен в текущей среде, поэтому C# AutoMapper исполнить и снять этот риск пока нельзя.

Продолжение: исправлена проверка прав установки лимита заявки. Legacy требует class-level `Ticket` вместе с method-level `Ticket.Edit`; Nest ранее проверял только `Ticket`, а форма показывалась без `Ticket.Edit`. Теперь сервис, проверка владения заявкой и UI требуют оба grant. Добавлен unit test обоих отрицательных случаев; backend: 18/18 unit и typecheck, frontend typecheck/lint затронутого экрана прошли.

Затем правая панель карточки заявки собрана в один экран с полями статус/исполнитель/тип/лимит/раздел/событие и общей кнопкой сохранения, как в Razor. Отдельные вызовы выполняются в порядке исходника и последовательно; общий rollback не вводился, поэтому уже прошедшие запросы остаются после позднего отказа. Ticket-bound event передаёт исходные title/description/type/date/ticket/tenant; каталог лимитов загружается из полного legacy списка, включая состояние без контракта, а не только из summary карточки. Frontend unit: 2 сценария подтверждают payload, порядок, остановку на ошибке и завершённый event до следующего шага. Backend disposable PostgreSQL: 18/18 unit и 31/31 integration; typecheck и format:check прошли. Frontend `test:backend`: 28 passed, 32 пропущены без тестовой БД; typecheck и lint затронутого экрана прошли.

Продолжение read-marker аудита: staff detail больше не помечает ticket/историю при открытии для сотрудника, который не назначен исполнителем. Client page по-прежнему отмечает всю историю заявки, включая `HiddenForClient`, как делает исходный PublicWeb loop, а assigned specialist отмечает всю свою history и ticket marker. Оба Nest read endpoints принимают PascalCase `UpdateReadTicketDto` с обеими датами для совместимых callers; запрос без body сохраняет caller-derived COALESCE поведение. Disposable PostgreSQL проверяет unassigned/assigned сотрудника, клиентские и staff history markers, сохранение первого read и явные обе даты на ticket/history DTO (с учетом timestamp/timestamptz типов источника). `backend/tools/test-local.ps1 -Port 55568`: 18/18 unit и 31/31 integration прошли; `backend` typecheck и format:check, frontend typecheck/lint затронутого экрана прошли. Frontend `test:backend`: 28 passed, 32 пропущены без тестовой БД.

Продолжение создания заявок: `TicketsPublicAppService.UpdateTicketDraftAsync` сравнен с C# и EditCompose page. Существующий черновик при отправке всегда переводится в New с Type=6 историей; Nest раньше оставлял его в Draft при `draft=true`. Исправлены Nest переход и месячные counters, а форма скрывает повторное сохранение как черновика и после отправки открывает список заявок. Интеграция проверяет публикацию даже с `draft=true`, историю и счётчики: `backend/tools/test-local.ps1 -Port 55582` прошёл 18/18 unit и 31/31 integration; backend typecheck/format и frontend typecheck/lint `question-page.tsx` прошли. Визуальная Figma-проверка остаётся открытой.

Публичный `Compose.cshtml` также не отображает поле раздела: `ComposeModel.OnPostAsync` оставляет `TicketSectionId` пустым. Nest client repository ранее подставлял «Консультация» по строковому label; теперь отправляет null, а frontend test подтверждает отсутствие запроса каталога разделов. `frontend npm run test:backend`: 28 passed / 32 DB-gated skipped; typecheck и ESLint изменённых файлов прошли. Сам экран Figma не удалось прочитать: Figma `whoami` подтвердил Pro/Dev seat, но оба design-context и screenshot вызова вернули MCP Starter call-limit.

Продолжение аудита черновиков: `EditComposeModel.OnPostAsync` загружает новые файлы, но нигде не удаляет уже привязанные вложения; legacy `TicketFileAppService` не имеет удаления ticket attachment. Nest и клиентская форма теперь сохраняют существующие вложения. `/api/v1/tickets/:id/draft` проксирует JSON и multipart запросы в Nest, старую Next SQL ветку изменения черновика удалил. Disposable PostgreSQL assertion проверяет сохранение исходного S3 объекта, исходной attachment row и добавление нового файла. Визуальная Figma-сверка всё ещё не получена.

Продолжение проверки истории: исходный `TicketHistoryAppService.GetTicketHistoryListAsync` не помечен `[Authorize(TicketHistory.Get)]`, в отличие от `GetTicketHistoryAsync`; Razor Details caller получает ticket перед загрузкой history list. Nest первоначально требовал оба permission для staff list; исправил: list/count теперь используют Ticket.Get и parent scope, отдельная запись сохраняет TicketHistory.Get.

ACL истории уточнён по C#: staff list/count теперь требуют `Ticket.Get` и scope заявки, single-row GET сохраняет `TicketHistory.Get`. Client фильтр внутренних/type-5 записей без изменений. PostgreSQL integration временно снимает `TicketHistory.Get` и подтверждает: list остаётся доступен, single-row endpoint запрещает чтение; UI access test проверяет list grant. `backend/tools/test-local.ps1 -Port 55588`: 18/18 unit и 31/31 integration; backend typecheck/format, frontend typecheck, ESLint и UI/access tests (11/11) прошли.

Продолжение проверки истории: Nest history DTO возвращает автора из AbpUsers, null MiddleName и Attachments=null как сервисный TicketHistoryDto; Razor Details отдельно обогащает историю через GetTicketHistoryAttachmentsListAsync, что покрыто historyAttachments в ticket details и фильтруется для клиента. Добавлены integration assertions автора/DTO и видимости вложений. Disposable PostgreSQL: 18/18 unit, 31/31 integration; backend typecheck и format:check прошли. В этом окружении обычный test-local упирается в переполнение стека TypeScript при компиляции большого auth.test.ts; та же компиляция и suites проходят с node --stack-size=8192. Figma timeline states всё ещё требуют визуальной сверки.

Продолжение customer DTO паритета: CrudCustomerAppService.GetAsync и GetListAsync различались по ResponsibleFullName; C# detail задаёт значение, список оставляет null через AutoMapper. Также сохранена точная интерполяция ResponsibleManager, включая пробелы при отсутствующем профиле. Nest ответы разделены, tenant HTTP integration проверяет список и detail. Disposable PostgreSQL: 18/18 unit, 31/31 integration; typecheck и format:check прошли. Полная сверка остальных полей, фильтров и сортировок customer list остаётся открытой.

Продолжение клиентского календаря: снял hardcoded ноябрь 2026 и локальную оценку «будних» дней. Экран теперь открывает текущую дату, подгружает события выбранного tenant-периода и реальные количества рабочих/выходных/праздничных дней через Nest APIs. События чужих авторов доступны для просмотра, завершение включено только для своих записей. Frontend typecheck/ESLint и backend-client набор: 28 passed, 32 DB-gated skipped; существующая PostgreSQL integration подтверждает tenant period events и Calendar.Get count endpoint. Визуальный Figma паритет и production provider setup остаются открытыми. Сверка: docs/calendar-parity-audit.md.

Продолжение отчёта клиентов: OnGetExcelTableAsync сравнен с GenerateCustomerTableAsync и CrudCustomerAppService.GetListAsync. XLSX теперь принимает legacy Search.* параметры, применяет именно CRUD SearchStr поля, сохраняет максимум 100 записей, исходные заголовки/ширины и датированное имя листа. Ссылка списка переносит активный поиск в выгрузку. Disposable PostgreSQL: 18/18 unit, 31/31 integration; интеграция открывает XLSX и сверяет фильтрованные значения строки; backend typecheck/format, frontend typecheck/ESLint прошли. Полная legacy filter modal и браузерная сверка скачивания остаются открытыми.

Продолжение клиентского списка: добавлены отдельные фильтры по полному/короткому названию, адресу и фамилии ответственного, кнопка «Мои клиенты» использует Identity ID из /me, размер страницы соответствует legacy вариантам 10/25/50/75/100; экспорт получает те же активные фильтры. Frontend query tests: 2/2; typecheck, ESLint; backend-client suite 30 passed, 32 пропущены без тестовой БД. Filter panel по региону/пакету и Figma-проверка остаются открытыми.

Проверка точного поиска ответственного: C# `GetListCustomersBySearchAsync` пропускает только null/empty, затем сравнивает LastName как есть. Nest ранее обрезал ввод и отдельно записанный фильтр ID перезаписывал фильтр фамилии. Добавлен общий Prisma predicate, сохраняющий пробелы и применяющий имя и Identity ID одновременно; frontend тоже передаёт значение фамилии без trim. Disposable PostgreSQL integration подтвердил совмещённые фильтры, exact match и отказ при лишнем пробеле. Backend typecheck, unit 21/21 и format прошли; TypeScript compile для suites запускается с `--stack-size=8192` из-за переполнения стека при обычном `npm test`. Frontend typecheck/ESLint прошли; `test:backend` — 31 passed, 32 DB-gated skipped.

Продолжение списка клиентов: старая модалка показывала регион и пакет, но таблица отправляла только перечисленные в allowlist query-поля — `Region`/`ServicePackage` туда не входили. Перенёс оба контроля в новый список: поиск региона по названию, выбор пакета по ID, обе фильтрации передаются также в XLSX. Пакетный фильтр смотрит на договор без soft-delete и draft-флага и с finish date позже текущего времени; список в таблице повторяет старую видимость пакетов по finish date. Перестроены legacy-колонки списка. Disposable PostgreSQL integration suite прошёл 31/31, включая поиск по региону, оба каталога пакетов/регионов, активный/истёкший пакет и точное совмещённое сравнение фамилии ответственного с Identity ID. Backend typecheck/unit 21/21/format прошли; frontend typecheck/ESLint, 31 passed/32 DB-gated skipped прошли. Визуальная Figma-проверка остаётся открытой.

Проверка активных пакетов договора: C# `GetActiveServicePackagesByContractIdAsync` применяет условие `ContractFinishDate > Clock.Now`, а затем возвращает пустой список, если договор не найден этой выборкой. Nest ранее превращал истёкший договор в 404. Исправил ответ на `[]`; disposable PostgreSQL integration теперь проверяет, что пакет возвращается до истечения, после истечения endpoint договора отвечает `200 []`, а общий список активных пакетов перестаёт его включать. В полном Nest integration suite 31/31; backend typecheck, unit 21/21 и format прошли. Matrix rows методов 526 и 583 переведены в partial; точное поведение на границе времени и кросс-tenant прямого метода остаются открытыми.

Продолжение customer events: сверил `CrudCustomerAppService.GetCustomerEventsAsync` с Nest projection. PostgreSQL HTTP integration подтверждает строгие границы времени (точное совпадение с `StartPeriod`/`EndPeriod` исключено, внутренняя запись возвращена), а существующие проверки покрывают action type 2/4, subject, URL, totalCount и пагинацию. Disposable PostgreSQL: unit 21/21, integration 31/31. Метод внесён в матрицу как partial; ещё нужны явные проверки permission grants/denials, host/tenant scope, type 5, назначения ответственного и размера страницы по умолчанию.

Продолжение customer events: HTTP integration добавил denial без `CustomerManagement.Get`, grant на tenant пользователя, доступ к своему tenant и отказ 404 для чужого; также проверены type 2 с назначенным ответственным, type 5 с точным завершающим пробелом даже для `IsInternal`, и fallback `maxResultCount=0` в 10 элементов при 11 совпадениях. Полный disposable PostgreSQL integration suite прошёл 31/31. Нашлось поведенческое расхождение scope: Nest блокирует чужой tenant ID, а C# отключает `IMultiTenant` и фильтрует только по переданному `TenantId`. Оставил метод partial и описал расхождение в customer audit.

Аудит `CrudCustomerAppService.GetStatisticsAsync` выявил soft-delete mismatch: C# загружает FullAudited `Contract` с активным soft-delete фильтром, а Prisma groupBy включал месячные aggregates мягко удалённых договоров. Добавил `isDeleted: false` в relation filter секций, типов и лимитов. Disposable PostgreSQL HTTP integration привязывает уникальные февральские значения к soft-deleted договору и проверяет, что статистика их исключает; текущие проверки продолжают сверять активные суммы и нулевые значения неиспользованных ограничений. Full integration suite 31/31, backend typecheck и format check прошли. Матрица и customer audit обновлены; метод partial из-за неразрешённого cross-tenant scope mismatch.

Продолжение аудита contract constraint statistics: C# `GetStatisticsConstraintByContractIdAsync` использует только generic `[Authorize]`. Проверил Nest route с tenant-пользователем без `CustomerManagement.Get`; он получает собственную статистику договора и совпадающую месячную группировку. Disposable PostgreSQL integration suite 31/31, компиляция тестов прошла. Матрица отмечает метод partial: Nest route дополнительно требует собственный tenant и активный договор, тогда как прямой C# метод принимает только contract ID.

Аудит удаления клиента: C# soft-delete-ит non-deleted tickets/contracts и company profile, физически удаляет customer profiles; Nest сохраняет режимы и выполняет очистку в транзакции. Добавил HTTP-проверку, что tenant-пользователю host-only `CustomerManagement.Delete` возвращает 403. Полный disposable PostgreSQL integration suite прошёл 31/31; существующая проверка host delete подтверждает удаление профилей, флаги, очистку FK, disable/revoke, audit и `tenant.deleted` job. В матрице `DeleteAsync` теперь partial: дополнительные Nest operational side effects ещё нужно сверить с ABP events и legacy distributed events.

Продолжение удаления клиента: проверил `TenantDeletedDistributedEventHandler` и worker event bridge. C# handler слушает отдельный `EntityDeletedEto<TenantEto>` и физически удаляет `TenantProfile`; метод customer delete сам удаляет лишь customer profile, не `AbpTenant`. Nest durable job публикует legacy envelope с `Entity.Id`, ждёт RabbitMQ confirms и при ошибке остаётся на retry; локальный consumer использует inbox idempotency. Источник подтверждает форму контракта, но живой RabbitMQ delivery не запускался. Зафиксировал, что tenant deletion и отключение учёток — расширенный lifecycle flow, не доказанный паритет с телом C# метода.

Продолжение customer contracts list: HTTP integration проверяет фильтры имени/статуса/дат и DTO, страницу, исключение soft-deleted договора, `CustomerManagement.Get` denial/grant и доступ tenant-пользователя к своим договорам. Полный PostgreSQL integration suite прошёл 31/31; тесты скомпилированы. Метод отмечен partial: C# отключает `IMultiTenant` и фильтрует по запрошенному `TenantId`, а Nest запрещает tenant-пользователю чужой ID; динамические sort и граничные даты требуют дополнительных сравнений.

Продолжение customer contracts list: integration проверяет строгие start/finish даты — равные границам записи исключены, даты по допустимую сторону возвращают запись; `statusTitle asc/desc` сопоставлены с прямым SQL порядком для договоров с разными статусами. Soft-deleted договор не попадает в выдачу. Disposable PostgreSQL suite 31/31, test compile прошёл. В матрице закрыты точные date boundaries и status-title sort; остаются иные динамические sort поля и cross-tenant scope mismatch C# vs Nest.

Финальная проверка UI-сортировок customer contract table: `name`, `contractStartDate`, `contractFinishDate`, `statusTitle` в обоих направлениях сверены с PostgreSQL ORDER BY на тех же данных. Полный disposable integration suite 31/31, TypeScript test compile и backend format check прошли. Все сортируемые колонки legacy customer-table покрыты; в матрице остаётся только documented cross-tenant direct-call discrepancy, плюс произвольные неиспользуемые UI поля динамического C# sorter.

Продолжение customer editor parity: проверил UpdateResponsibleManagerByTenantIdAsync и FK TenantProfile.ResponsibleManagerId на EmployeeProfile.Id. Nest сохраняет FK и синхронизирует роль `Ответственный менеджер` в одной транзакции; PostgreSQL HTTP integration проверяет выдачу роли при назначении и её снятие после последней компании. Для прямого метода остаётся scope discrepancy: C# не проверяет tenant scope у TenantProfile, Nest ограничивает customer scope и отвечает 404.

Продолжение customer contact parity: UpdateContactUserProfileAsync привязывает CustomerUserProfile по ID и очищает FK при null. Customer editor Nest обновляет существующий контакт, сохраняет пароль без изменений при пустом вводе и очищает TenantProfile.ContactUserProfileId при удалении контакта; интеграционный тест прошёл вместе с полным набором 31/31. Nest direct contact endpoint дополнительно проверяет принадлежность профиля этому tenant; C# отключает multi-tenant filter, поэтому строка остаётся partial.

Customer creation parity закрыт для `CrudCustomerAppService.CreateAsync`: request culture, RU/EN статусные заголовки, host-only доступ, описание профиля, активный флаг, tenant creation event, роль Клиент, её 11 grants и атомарный rollback проверяются в реализации и аудите. Предыдущая запись о partial и RU-only названиях устарела.

Продолжение customer manager parity: старая Details POST при смене ответственного снимала роль `Ответственный менеджер` с прежнего сотрудника только после его последней компании и выдавала роль новому. Nest customer editor теперь синхронизирует `AbpUserRoles` в одной транзакции с `TenantProfiles.ResponsibleManagerId`. Disposable PostgreSQL HTTP test проверил назначение/снятие роли с учётом других компаний.

Auth integration suite изолирует loopback-запросы по IP клиента за тестовым доверенным proxy, оставляя проверки пяти попыток с одним IP и порога 429 отдельными. Добавлена эксплуатационная настройка `TRUSTED_PROXIES` для точных IP/CIDR reverse proxy; пустое значение не доверяет `X-Forwarded-For`.

Продолжение customer update parity: Nest PUT `/customers/:id` теперь повторяет full-replacement поведение generic ABP DTO, включая null/false defaults и слабые ограничения незадекорированных полей. HTTP тест проверяет required names, denial, Region/manager disconnect и допустимые legacy email/ИНН/КПП/phone/site значения. На свежей disposable PostgreSQL: backend unit 23/23, integration 34/34; test TypeScript compile, format check и `git diff --check` прошли. `UpdateAsync` оставлен partial из-за scope и CreatorId mapping discrepancy.

Ticket details ACL parity: старый staff Razor page запрашивал профиль исполнителя отдельным `GetSpecialistByTicketIdAsync`, защищённым `SpecialistManagement.Get`; новый общий `GET /tickets/:id` возвращал тот же профиль без этой проверки. Добавлена проверка для staff после проверки существования заявки; tenant detail остаётся на tenant-scoped ветке, как публичный legacy метод с одной аутентификацией и без отдельного permission grant. Добавлен unit regression test для staff с `Ticket.Get` без `SpecialistManagement.Get`; интеграционный staff fixture получил legacy grant. Свежий disposable PostgreSQL прогон: unit 24/24 и integration 34/34; test compile, format и `git diff --check` прошли. Остальной DTO и Figma parity карточки остаются открытыми.

Rating parity: `CreateUpdateTicketRatingDto` не задаёт диапазонных ограничений, хотя старый звёздный UI предлагает 0–5 с половинками. Удалил дополнительный Nest min/max запрет; integration подтверждает 4.5 и принимает прямой API value 6, сохраняя запрет staff write. `Comment` в старом сервисе принимается DTO, но не сохраняется и не возвращается. Свежий disposable PostgreSQL прогон: unit 24/24 и integration 34/34. Tenant scope и детали Figma остаются на сверке.

Public reply reopen parity: при ответе клиента на `Answered` C# переводит заявку в `Renewed`, но формирует Type=6 description по `DisplayName` предыдущего статуса. Nest теперь сохраняет именно это имя; integration проверяет статус `Renewed` и текст `Статус заявки изменён на "Отвечена"`. Тот же свежий прогон прошёл unit 24/24 и integration 34/34; полный reply DTO и composer states ещё аудируются.

Продолжение ticket details: сверил `TicketsPublicAppService.GetTicketDetailsAsync` с public `Details`/`DetailsPreview` callers и Nest `GET /tickets/:id`. Nest собирает detail projection с профилями, статусом/типом/разделом, файлами, историей, tags, contract limits/packages и favorite; старые Razor страницы также отдельно загружают историю, специалиста и статусы. Зафиксирован подтверждённый scope mismatch: C# отключает `IMultiTenant` и ищет только по ID, Nest tenant principal получает только видимую заявку своего tenant. Existing PostgreSQL integration покрывает чужой tenant -> 404. Метод помечен partial до проверки полного `TicketDetailsDto` и Figma detail states.

Rating interaction parity: сравнение KV.Server/.../RatingModal.cshtml с клиентской карточкой выявило потерю половинной звезды и немедленную отправку по клику в новом интерфейсе. Восстановлены selectable значения 0–5 с шагом 0,5 и явное подтверждение; demo repository теперь допускает те же UI шаги, а frontend test проверяет 4.5 и rejection 4.25/out-of-range. Figma node 139:456 снова недоступен: MCP вернул Starter call-limit, поэтому screenshot/state parity не подтверждён.

BK publication adapters: перепроверка матрицы отделила `Bk/Articles` и `Bk/News` от Strapi `PostsAppService`. В Nest добавлен authenticated `GET /bk-content/articles|news` с legacy `apikey` query, `includeFields`, `published`, 50-row clamp, page calculation, `total` и DTO projections; `legacy-content` Next adapter удалён, его `/api/v1` alias проксирует в Nest. Backend unit suite 27/27, disposable PostgreSQL HTTP integration 34/34, backend typecheck, format:check и `git diff --check` прошли. Live BK provider и связь с активным UI/Figma ещё требуют проверки.

Ticket domain audit: прослежены 11 setter-методов `Ticket` и 4 метода `TicketHistory` до C# caller, Nest операции и integration coverage. Подтверждена условная запись status history, привязка файлов/AttachmentsCount, назначение, рейтинг, internal Type=5 и редактирование текста. `RemoveAttachment`, `SetDueDate` и `TicketHistory.SetDescription` не имеют appservice/page caller; не стали добавлять недоступный пользователю endpoint. Добавлены unit regression tests для deadline algorithm: weekend extensions, праздник на проверяемом дне и праздник на конечном deadline-дне (legacy алгоритм проверяет только `duration.Days` исходных дат); backend unit suite прошёл 29/29. Доменная группа отмечена partial, так как тесты привязаны к service flows и Figma/production calendar states ещё не проверены.

TenantProfile CRUD audit: найден отдельный ABP `CRUDTenantProfileAppService`, используемый экраном `Tenants/Index` и контрактными селекторами. В Nest добавлен совместимый `/tenant-profiles` CRUD API с `TenantProfileManagement` group + child permissions, DTO только `id/shortName/longName/address`, исходным soft-delete, пагинацией и `tenant-profile-list`; create не смешан с расширенным `CustomerManagement` provisioning. Disposable PostgreSQL HTTP suite прошёл 35/35: проверены permission denial/grant, host-only Create/Delete, DTO whitelist, projection, pagination/sorting, audit fields и то, что отдельный профильный soft-delete не удаляет `AbpTenant`. Unit suite 34/34 и TypeScript test compilation прошли. В матрице все 6 методов остаются partial до закрытия точных ABP sorting/validation edge cases и сверки экранов Клиенты NEW Figma с Next.js правами и состояниями; `get_design_context` для `370:934` и `370:14382` продолжает возвращать Starter MCP call-limit.

Ticket Details handler audit: прослежены 11 staff и 7 public page handlers. Right-menu sequential calls, favorite toggle, individual files and all-files ZIP уже покрывались Nest routes; callsite search подтвердил, что `TakeResponsible`, `DropResponsible` и `DownloadFileTicketZip` не имеют UI caller. Добавил отсутствующие per-history ZIP ссылки для staff/client и public all-files ZIP для клиента; Nest history archive применяет существующую client visibility filter. Frontend tests прошли 50/50 и typecheck прошёл; PostgreSQL integration для public/private history ZIP и staff archive уже прошла в backend suite. Figma page-state match остаётся открытым.

Профиль клиента: восстановлены три отсутствовавшие ссылки «Открыть в Excel» для пользователей клиента, статистики и договоров. Сверил разрешения с исходными constants: `CustomerPermissions.Profiles.Get` = `CustomerManagement.Get`, а экспорт договоров использует `Contract.Get`; contract link скрыт без этого grant. Nest XLSX теперь совпадает по legacy колонкам, ширинам, периоду статистики (`месяц месяц год`), пробелам ФИО, строковому формату contract dates и разделителю пакетов ` ,`. В C# статистика сбрасывает диапазон на январь 2023 — текущую дату, поэтому переданные даты игнорируются; Nest сохраняет это поведение. Старый заголовок листа пользователей превышает лимит Excel в 31 символ, поэтому целевой лист использует валидное сокращённое имя без секунд.

Проверки этого блока: backend unit 34/34, PostgreSQL integration 35/35; XLSX integration проверяет права/ответ, точный ряд января 2023 даже при query с 2099 годом, заголовки, widths и sheet names. Backend typecheck/format, frontend typecheck/ESLint целевого файла и `git diff --check` прошли. В матрице три export handlers остаются partial до проверки populated user/contract workbook rows и сравнения всех состояний профиля с Figma; старые date inputs визуально ещё не перенесены.

EmployeeProfile domain parity: C# `UpdateEmployeeAsync` — full replacement для FirstName/LastName/MiddleName/JobPost/Birthday; пустые Phone/Email сохраняют прежние значения, пустой RoleNames не меняет роли, UserAvatarFileId в update-handler не используется. Nest `PUT /employees/:id` теперь повторяет это поведение, включая DateTime.MinValue для отсутствующего Birthday, очищение отсутствующих replacement-полей, синхронизацию IdentityUser.Name/Surname и сохранение загруженного Avatar. PostgreSQL integration покрывает заполненный и пустой PUT: проверяет замену и очистку имён в профиле/Identity, пустые JobPost/MiddleName, DateTime.MinValue, сохранённые Phone/Email и Avatar. Метод `EmployeeProfile.SetFullName` закрыт в матрице. Disposable backend suite: unit 34/34, integration 35/35; backend typecheck и format прошли.

CustomerUserProfile setter audit: сверил SetAddress, WriteNote, SetFullName, SetDateOfBirthday, SetJobPost, SetAvatar и SetEmail с customer profile service, Nest routes и UI. PostgreSQL HTTP integration подтверждает обновление полей, email при непустом значении, avatar preservation, identity phone update и неизменность Identity Name/Surname в update path (старый handler не загружает IdentityUser navigation перед SetFullName). Эти 7 методов перенесены в матрице в partial: реализация и API поведение проверены, детальная Figma parity остаётся открытой. GetShortFullName не имеет application/page callers в старом проекте; отдельно используемый EmployeeProfile helper — другой метод, поэтому customer helper закрыт как неиспользуемый. Matrix: 4 complete, 275 partial, 216 not audited из 495.

CustomerUserProfiles create audit: подтвердил CreateWithIdentityUserAsync от C# Create DTO через UI/API до Identity, профиля, client-role, обеих email-адресаций и зашифрованного legacy пароля. Nest уже выполнял этот поток; PostgreSQL integration теперь дополнительно сверяет First/Last/MiddleName, Identity Email `login@kv.system`, PhoneNumber, IsActive, профильный Email, должность и дату. Для C# CreateAsync не нашёл page caller, но метод был доступен как conventional application-service API; добавил host-only `POST /users/customer-profiles`, создающий профиль для существующего Identity пользователя без изменения самого пользователя. Integration заменил ручной SQL fixture на этот HTTP путь и проверяет profile DTO fields/audit creator. Backend suite: unit 34/34, integration 35/35; typecheck и format:check прошли. Figma node `419:16112` всё ещё не читается через MCP из-за Starter call-limit, поэтому визуальный паритет создания пользователя остаётся открытым.

CustomerUserProfiles direct CreateAsync API continuation: added host-only `POST /users/customer-profiles` and replaced an integration fixture's direct SQL insert with the actual endpoint. The test verifies the host can create a second profile for an existing Identity user, exact profile fields and CreatorId, and a tenant user's request is denied with 403. Current disposable backend run passed 34/34 unit and 35/35 integration tests. Backend typecheck and format:check also passed. Figma node `419:16112` was requested with the required design-to-code workflow, but Figma MCP returned its Starter call-limit error; visual verification remains open.

EmployeeProfile domain method audit: reviewed all EmployeeProfile setters against their C# appservice callers, Nest services and PostgreSQL HTTP evidence. SetJobPost, SetUserId, SetAvatar, SetDateOfBirthday, SetPhone and SetEmail match the create/update/upload flows; GetShortFullName matches the ticket DTO's exact `Last First Middle` interpolation. UpdateProfileImage has no source or UI caller; actual avatar flow calls SetAvatar. Closed these eight domain rows in the matrix; related EmployeeProfileAppService handlers and visual parity rows remain partial where their wider DTO/permission/Figma evidence is incomplete.
EmployeeProfile domain setters verified: EmployeeProfile.cs domain rows 66-121 now map to employee create/update/avatar flows and ticket DTO formatting. Eight remaining methods were closed after repository-wide callsite review and database-backed integration evidence; this does not close the EmployeeProfileAppService handlers, permissions, or Figma screen parity.

Исторический импорт, первый переносимый этап: добавлены `mssql`/`@types/mssql`, отдельная команда `db:import-legacy` и начальная фаза регионов. По умолчанию она dry-run; запись требует `--execute` и `LEGACY_SQLSERVER_CONNECTION_STRING`, которое не логируется и не хранится в репозитории. Портирован `MigrateRegionAsync`: точное сравнение `Name` с legacy `Title`, перенос `Code`, пропуск совпадающих имён и продолжение после ошибки строки. Backend unit suite 36/36, typecheck и format:check прошли. Остальные фазы `KvMigrationService`, файлы, attachments и sequence repair ещё отсутствуют; live SQL Server test не выполнялся из-за отсутствия connection string.

Исторический импорт regional phase — проверка расширена: backend suite прошёл 36/36 unit и 36/36 disposable PostgreSQL integration. Integration использует настоящий target schema: dry-run не пишет, execute сохраняет Name/Code, повторный запуск пропускает существующее имя. Build, typecheck и format:check прошли. Источник SQL Server в этой среде недоступен, поэтому живое подключение и чтение dbo.Regions остаются непроверенными.

Продолжение импорта: к отдельному CLI добавлены фазы `ticket-statuses`, фиксированный тип заявки `New` и `service-packages` по порядку старого `MigrateAsync`. Статусы копируют Name/DisplayName/IsPublic и сохраняют legacy ID для исходной строки 1; тип `New` использует фиксированный ID; пакеты переносят Name. Все фазы запускаются как dry-run, запись требует `--execute`. Добавлены unit и disposable PostgreSQL проверки повторного запуска/целевых схем. Source SQL Server по-прежнему недоступен, а tenant/profile/ticket/contract/file/history/attachment и sequence-фазы остаются неперенесёнными.

Следующая фаза импорта: перенесён `MigrateContractStatusAsync`. CLI задаёт четыре глобальных статуса с исходными title/code, фиксирует ID статуса `in progress` и пропускает уже существующие статусы по Code независимо от tenant, как исходный disabled multi-tenant filter. Добавлены unit и disposable PostgreSQL проверки dry-run, `TenantId=null` и повторного запуска; общий backend suite и сборка проходят. Источник SQL Server не нужен для этой справочной фазы.

Проверка после добавления этой фазы: backend unit 41/41, disposable PostgreSQL integration 39/39; `typecheck`, `format:check` и `build` завершились успешно. Все пять поддерживаемых фаз доступны через CLI; live legacy SQL Server остаётся непроверенным.

Продолжение импорта по исходному порядку: реализована `MigrateTenantsAsync`. Фаза читает Vendor/Region, старый HDProfile и ASP.NET user для пароля/телефона/дат, переносит tenant и TenantProfile, создаёт директорскую AbpUser, профиль клиента, роль `admin` и назначение роли в одной PostgreSQL транзакции. Сохранены правила skip по `CUSTOMER_{id}` и существующему глобальному UserName, пароль берётся из HDProfile с исходным ASP.NET fallback, длинный телефон переносится в Note, `SiteUrl == "нет"` становится null. Старый код привязывал Contact profile с несуществующим IdentityUserId; новый FK-согласованный перенос привязывает контактную запись к созданному директору. Unit suite 44/44 и disposable PostgreSQL integration 40/40 прошли. Источник SQL Server не подключался, поэтому фактические имена/типы таблиц и поведение Identity source нужно подтвердить на legacy базе.

Продолжение следующей фазы `MigrateCustomerUserProfileAsync`: добавлен импорт HDProfiles после организаций. Сохранены поиск существующего профиля по исходному username, сопоставление организации по точным Address+INN, исключение VendorId=87, `@kv.system` email учётной записи, исходный hash/confirmation flags, профильные email/job/birthday, разбор ФИО и перенос телефона длиннее 16 символов в Note. Запись IdentityUser + CustomerUserProfile атомарна. Проверки: 47/47 unit и 41/41 disposable PostgreSQL integration прошли; затем typecheck/build/format:check обновлены отдельно. Реальный SQL Server остаётся недоступным.

Проверка итоговой версии customer-profile phase: 48/48 backend unit, 41/41 disposable PostgreSQL integration, `typecheck`, `format:check` и `build` прошли. Ошибка tenant lookup останавливает фазу на первой неразрешённой записи, как старый `MigrateCustomerUserProfileAsync`; все двенадцать реализованных фаз доступны через CLI и выполняются отдельно, общий orchestrator для полного пакетного импорта ещё не реализован.

Продолжение исторического импорта: реализованы `MigrateTicketsAsync` и следующий за ним `MigrateAutoIncrementFixAsync`. Заявки читаются из `HDTickets` keyset-пакетами по возрастанию ID, с join к статусу, автору и AssignedTo; сохраняются старый ID, Subject/Body, Rating, DueDate, Created/Updated, CreatorId и tenant автора. Старый AssignedTo был `HDProfile`; в текущей схеме `ResponsibleId` ссылается на EmployeeProfile, поэтому клиентское назначение записывается в FK `CustomerUserProfileId`. После импорта sequence получает следующее значение `MAX(HDTickets.Id)+1`; dry-run показывает его без изменения данных. Интеграционный тест на disposable PostgreSQL проверяет реальные целевые поля, повторный запуск и `nextval`. Проверки: backend unit 52/52, disposable PostgreSQL integration 42/42, typecheck, format:check, build и `git diff --check` прошли. Live SQL Server по-прежнему не подключён, поэтому source query и соответствие фактических legacy-данных не подтверждены. По 14 шагам старого `MigrateAsync` перенесено 9; следующими идут связи контрактов и пакетов, файлы, история и вложения.

Следующий исторический шаг — `MigrateContractAndContractServiceAsync`: контрактные строки читаются из `HDServicePackageVendors`, организация сопоставляется по точным DisplayName+Address, пакет — по имени, а статус выбирается как `draft` при пустом ContractCreated, `complete` при прошедшем ContractEnd, иначе `in progress`. Контракт и ContractServicePackages создаются атомарно; переносятся номер, даты, архивность, draft-флаг и CreationTime. На текущей схеме целевая trigger-логика также обновляет ServicePackagesData. Unit 55/55 и disposable PostgreSQL integration 43/43 прошли; integration проверяет контракт, join-строку, FK, повторный запуск и dry-run. `typecheck`, `build` и форматирование проходят. Из-за отсутствия live SQL Server реальные исходные строки не подтверждены. По последовательности старого `MigrateAsync` реализовано 10/14 шагов; остаются файлы, ticket attachments, история и history attachments.

Перенесён следующий `MigrateFileAsync`: `MediaFiles` пакетно выгружаются в `UploadedFiles` как метаданные с `Title`, storage filename, media type, размером, CreationTime, автором CreatorId и OriginalFileName. Поиск автора использует старый fallback UserName→Email; повторный импорт пропускает строки по CreationTime+FileName. Для отсутствующего OriginalFileName сохранён алгоритм `MediaFileSplitDisplayName` (удаляет разделители « от » при конкатенации частей); содержимое файлов не копируется, как и в старом методе. Проверки: backend unit 58/58, disposable PostgreSQL integration 44/44, `typecheck`, `build`, `format:check` и `git diff --check` прошли. Integration проверяет реальные UploadedFiles поля, dry-run и rerun skip. По шагам старого `MigrateAsync` перенесено 11/14; остались TicketAttachment, TicketHistory и TicketHistoryAttachment. Live SQL Server недоступен.


Перенесён `MigrateTicketAttachmentAsync`: legacy `HDTicketAttachments` читаются keyset-пакетами по ID и связываются с `UploadedFiles` по точным Created+FileName медиафайла. При отсутствии соответствующего файла связь не создаётся, количество попадает в `missingFiles`, как старое сообщение в консоль. Новая TicketAttachments связь и увеличение Tickets.AttachmentsCount выполняются атомарно; повторный запуск не увеличивает счётчик повторно. Проверки: backend unit 60/60, disposable PostgreSQL integration 45/45, `typecheck`, `build`, `format:check` и `git diff --check` прошли. Integration проверяет FK, запись связи, счётчик, dry-run и повторный запуск. По 14 вызовам старого MigrateAsync перенесено 12; остаются MigrateTicketHistoryAsync и MigrateTicketHistoryAttachmentAsync. Live SQL Server по-прежнему недоступен.


Завершены две оставшиеся фазы старого `MigrateAsync`: `MigrateTicketHistoryAsync` и `MigrateTicketHistoryAttachmentAsync`. Всего реализованы все 14/14 операций импорта; history переносит текст, статус, автора, тип и время, а history attachments — связи с файлами с повторно безопасной обработкой всего диапазона. Итоговая проверка: backend unit 65/65, disposable PostgreSQL integration 47/47, typecheck, build, format:check и git diff --check прошли. Источник SQL Server не подключён, поэтому проверка на реальных legacy-данных остаётся открытой. Это закрывает только инструмент импорта данных, не общий перенос продукта и Figma экранов.


Добавлен полный запуск legacy-импорта `--phase=all`: он выполняет операции в исходном порядке `MigrateAsync`; для заявок перенос и восстановление identity sequence идут в одном шаге. Полный проход требует `--execute`, так как последующие фазы зависят от созданных предыдущими строк. Отдельные фазы сохранили безопасный dry-run; повтор полного запуска после сбоя пропускает уже перенесённые данные. Проверки: backend unit 69/69, disposable PostgreSQL integration 47/47, typecheck, build, format:check и git diff --check прошли; CLI guard проверен без запуска импорта. Реальная legacy SQL Server база всё ещё не подключена.


Продолжение ticket-detail parity: сравнил `TicketDetailsDto`, AutoMapper профили staff/public и page callers с Nest `GET /tickets/:id`. Добавил все плоские legacy поля, сохранив вложенную модель экрана; учитываются разные источники CreatorFirst/Last/JobPost/MiddleName для клиента и сотрудника, Identity email ответственного, профильные телефон/должность/avatar, статус/тип/раздел/компания, теги и scalar ServicePackages. HTTP integration теперь сравнивает детали обеих ролей с DB projection и проверяет tenant visibility/internal history. Проверки: backend unit 69/69, disposable PostgreSQL integration 47/47, typecheck, build, format:check и git diff --check. Экран Figma `139:456` по-прежнему не отдан MCP из-за Starter call-limit, поэтому визуальный паритет остаётся открытым.


Уточнение ticket-detail parity после повторного чтения исходного C#: staff `GetTicketDetailsAsync` ищет CustomerUserProfile fallback по `Id == ticket.CreatorId` (а public — по `IdentityUserId`), и staff присваивает результат даже если он null. Исправил проекцию и integration fixture так, чтобы проверять именно эту legacy-особенность; не смешивать её с обычной связью Identity-профиля. Backend unit 69/69, disposable PostgreSQL integration 47/47, typecheck, build и format:check прошли. Открыты Figma states и последовательность вызываемых страницей операций.

Перенёс read-marker sequence со старых Razor деталей: при открытии обе новые страницы отмечают непрочитанные видимые записи истории; сотрудник делает это только если назначен на заявку. Portal API теперь раздельно отдаёт `read` (специалист прочитал) и `readByClient` (клиент прочитал). Integration проверяет POST отметки, отказ для внутренней истории и сохранение независимости двух флагов в portal snapshot. Frontend typecheck/ESLint прошли; полный локальный backend прогон: unit 69/69 и PostgreSQL integration 47/47. Figma detail states всё ещё не сверены визуально.

Закрыл обнаруженный навигационный дефект журнала событий клиента: legacy `GetCustomerEventsAsync` отдаёт `/tickets/details/:id`, которого нет среди новых Next routes; UI теперь преобразует этот адрес в `/tickets/:id`, сохраняя DTO без изменений. Сверил C# и Nest действия, strict date boundaries, paging, скрытые сообщения и tenant checks по существующим PostgreSQL integration; добавил frontend regression-тест преобразования URL. Визуальный паритет Figma и известное более строгое ограничение Nest на cross-tenant прямой вызов остаются открыты.

Проверил `ContentFileController.GetStoryFileContentAsync`: старый защищённый URL `/api/content/stories/{id}` отдаёт поток с `image/jpeg`, а Nest storage уже реализует авторизованное чтение того же GUID из story bucket по `/api/v1/assets/stories/{id}`. Добавил точный legacy Next alias `/api/content/stories/{id}`: он проксирует бинарный поток с общей сессией, сохраняет старый MIME type и отклоняет не-GUID до обращения к Nest. Проверки alias покрывают URL/Authorization, бинарное тело, MIME/cache headers и malformed ID. Также сохранены `/avatar/image?fileId=` и `/publicavatar/image?responsibleId=`: первый использует текущий tenant namespace, второй разрешает employee profile и требует вложенный `EmployeeProfileManagement.Get`; оба отдают `image/jpeg`. Backend unit 73/73, disposable PostgreSQL/S3 integration 47/47, frontend typecheck/ESLint и proxy tests прошли.

После сверки `CustomerPermissionDefinitionProvider` снял лишний tenant-boundary guard из `GetCustomerEventsAsync`: source использует `CustomerManagement.Get`, доступный обеим сторонам, отключает IMultiTenant и фильтрует только по входному TenantId; TenantProfile existence check у старого метода также отсутствует. Nest теперь повторяет эту область доступа. Integration изменён с ожидания 404 на чтение чужого события пользователем с grant; сценарий не меняет остальную изоляцию customer routes.

Продолжил перенос отчётов профилей клиентов: `GenerateCustomerUserProfileTableAsync` требует существующий TenantProfile и только `CustomerManagement.Get`, отключает tenant-фильтр при выборке профилей по переданному TenantId и выгружает все строки. Nest заменён на прямую Prisma-выборку с тем же cross-tenant grant поведением, точной конкатенацией ФИО и исходным `DisplayName`; отсутствующий CustomerId теперь не подставляется из текущего tenant. Integration проверяет 403 без grant и workbook с профилем чужого tenant после выдачи grant; проверка завершена в следующем backend прогоне 70/70 и 47/47.

Проверка customer-user XLSX завершена: disposable PostgreSQL интеграция 47/47 и backend unit 70/70 прошли. Исправлен часовой поясный дефект в старом integration assertion даты `timestamp without time zone`: дата теперь читается как календарная строка в PostgreSQL, чтобы тест не сдвигался около полуночи UTC. Затем сопоставил generic `CrudCustomerAppService.GetAsync` и `UpdateAsync`: первый отключает `IMultiTenant`, а `TenantProfile` не является `IMultiTenant`, поэтому generic PUT также ищет объект глобально по ID. Убрал лишний scope guard только с generic GET/PUT, оставив отдельный editor path scoped; integration проверяет 403 без grants и cross-tenant GET/PUT с `CustomerManagement.Get/Edit`. Удалил дополнительный `CustomerUpdated` Identity security log из generic PUT, поскольку C# override только вызывает базовый update. Проверки после изменений: backend 70/70 unit, 47/47 disposable PostgreSQL integration, `typecheck`, `tsc` для integration sources, `format:check`.

Продолжил customer-domain parity. Подтверждено, что оба C# метода списка (`GetListAsync` и `GetListCustomersBySearchAsync`) читают `TenantProfile`, который не реализует `IMultiTenant`; Nest directory и customer XLSX больше не ограничивают выборку tenant ID после проверки `CustomerManagement.Get`. Для generic XLSX query также убраны неэффективные legacy filter-поля, которые C# GetListAsync игнорирует. Следом выровнен `UpdateContactUserProfileAsync`: global ID lookup допускает профиль другого tenant, неизвестный ID очищает связь, отсутствующий клиент обрабатывается как no-op, лишняя security-log запись удалена. Тест восстанавливает исходную контактную связь общего fixture. Проверки: backend 70/70 unit и 47/47 disposable PostgreSQL integration; backend `typecheck`, integration-source compilation и `format:check` прошли.

Продолжил export parity: C# Pages задают `MaxResultCount=100` для заявок и пользователей, а ExcelTableAppService получает только эту первую страницу. Nest раньше собирал все страницы; теперь он соблюдает переданные SkipCount/MaxResultCount (ноль использует legacy default 10), а staff UI отправляет активные фильтры и первую сотню. Сверка report XLSX с таким же одноэлементным `GET /tickets` подтверждена integration fixture. Удалил bold/frozen styling, которого нет в исходных EPPlus листах, и исправил Ticket/Contract export permissions до единственных leaf grants из C# атрибутов. Проверки: backend 70/70 unit, 47/47 disposable PostgreSQL integration, format:check; frontend 54/54, typecheck и ESLint.

Customer active-package parity was reconciled with `GetActiveCustomerServicePackagesAsync` and `GetActiveServicePackagesByContractIdAsync`. Both source methods disable `IMultiTenant`; the first filters contracts only by the supplied TenantId and strict `ContractFinishDate > IClock.Now`, without checking that the TenantProfile exists. The second accepts only a contract ID, looks it up globally, and returns an empty list for missing or expired contracts. Nest now follows those lookup boundaries and retains soft-delete filtering. Updated the parity audit and matrix, and adjusted disposable PostgreSQL integration assertions for cross-tenant package access under `CustomerManagement.Get`; this change has not yet been run through the integration suite.

Проверка customer package parity завершена на disposable PostgreSQL: backend unit 70/70 и integration 47/47 прошли; active package endpoints теперь сохраняют legacy global lookup при CustomerManagement.Get. Отдельно продолжена Stories сверка: `StoriesClientAppService.GetListStories` не имеет `[Authorize]`, поэтому `/stories/client/all` в Nest разрешён анонимно, а остальные клиентские методы остаются под авторизацией. Добавил integration assertion для anonymous list; после изменения полный backend прогон снова прошёл 70/70 и 47/47. Все 19 методов `StoriesManagementAppService` и `StoriesClientAppService` теперь внесены в parity matrix со статусом partial. Остаются несверенные default-ordering различия, blob deletion timing и Figma/browser-паритет.

После правок stories package parity ещё раз прошёл полный backend цикл: unit 70/70 и disposable PostgreSQL integration 47/47. `typecheck` прошёл. Первая `format:check` нашла форматирование двух изменённых файлов; после `npm run format` повторная `format:check` прошла. В C#-совместимых story projections снята дополнительная сортировка OrderIndex там, где исходник её не задаёт; paged management slides применяют сортировку только при переданном `Sorting`.

Прямой перенос `UpdateResponsibleManagerByTenantIdAsync`: добавлен Nest `PUT /customers/:id/responsible-manager` с `CustomerManagement.Edit`, глобальным поиском TenantProfile, nullable FK и no-op для отсутствующего/удалённого профиля. Disposable PostgreSQL integration теперь покрывает denial без grant, cross-tenant assignment tenant-пользователем с grant, clearing и missing-ID no-op. Полный backend прогон после этого изменения: unit 70/70 и integration 47/47; `typecheck` и `format:check` прошли. Исторический Details POST также управляет ролью менеджера отдельно; полноценная последовательность этой страницы и Figma states остаются открытыми.

Customer statistics parity: `GetStatisticsAsync` had been scoped to `actor.tenantId` and returned 404 for a missing TenantProfile, while C# disables IMultiTenant and queries only the supplied TenantId. Nest now matches the global aggregate filter; permission remains `CustomerManagement.Get`. `GetStatisticsConstraintByContractIdAsync` likewise accepts only ContractId under generic authentication, so Nest now ignores the extra customer path segment, does not require an active contract row, and returns an empty list without matching aggregates. Disposable PostgreSQL integration checks denial without the Get grant, cross-tenant/missing-customer statistics after grant, and foreign-path/missing-contract constraint statistics without CustomerManagement.Get. Full backend unit 70/70, integration 47/47, typecheck, and format:check passed.

Проверил B12 по исходному `TicketStatusAppService`, Nest endpoints и disposable PostgreSQL assertions. Три счётчика уже реализуют разные legacy ветки: creator/public/private, host assigned + не `Answered` против tenant-wide count, и персональные client/specialist favorites. Интеграция сравнивает каждый результат с прямым SQL; старое утверждение об отсутствующих отдельных endpoint снято. Обновлены B12 и parity-matrix для этих трёх методов. Открыто подключение счётчиков к рабочим экранам и сверка Figma tab/count states.

Tags parity: сверил `TagsAppService` и права клиента. Nest add/remove ранее требовали видимую в текущем tenant заявку, хотя C# методы проверяют только class `Ticket` и leaf grant, а `TicketTag` не имеет tenant-фильтра. Убрал дополнительный visibility check и добавил disposable PostgreSQL scenario: клиент с `Ticket` + `Ticket.Create`, без `Ticket.Get`, получает 404 на чужой ticket details, но создаёт tag link по legacy API; fixture возвращает grant и строки в исходное состояние. Исправил два непереносимых предположения в прежнем integration fixture: профильный DTO теперь сравнивается с реальным TenantProfile.DisplayName, а customer deletion сценарий создаёт собственный контракт для проверки удаления. Итоговый прогон: unit 70/70, integration 47/47, backend typecheck и format:check прошли. Next compatibility aliases и визуальное состояние tag editor по Figma остаются открытыми.

Продолжение B05: проверка смены года теперь доказывает legacy month-only ветку, а не просто наличие прошлогодней строки. В disposable PostgreSQL перед staff reply вставляется global latest `ContractSetting` с тем же номером месяца в следующем году; тест проверяет, что это действительно последняя строка до вызова, после ответа остаётся тот же ID, год не меняется, новая текущегодовая настройка не появляется, а агрегат получает `Sum=5` и `MaxCount=11`. Исправлена ошибка прежнего assertion: SELECT теперь явно возвращает Year. Проверки после изменения: backend unit 70/70, HTTP integration 47/47, `format:check` и `git diff --check` прошли. Остаются иные B05 края — граница месяца, несколько договоров, смена типа/раздела, редактирование и удаление истории/договора.

B05: добавлена положительная ветка месячного rollover. На исходном baseline disposable PostgreSQL проверял два последовательных staff reply: global latest ContractSetting в другом году с тем же месяцем не создаёт текущую запись; другой номер месяца создаёт настройку с унаследованным Max=17. С тех пор HTTP runner переведён на runtime migrations 004–006, поэтому trigger при вставке ContractSetting создаёт текущий aggregate MaxCount=17. Полный текущий runner: 106/106 unit и 49/49 HTTP integration. Открыты календарные границы, многодоговорная область для всех веток, другие history mutations, удаление договора и Figma states.

Уточнение многодоговорной ветки B05: sentinel с отличающимся месяцем находится на другом договоре (renewalContract), ответ выполняется по заявке operationContract; legacy global lookup переносит Max=17 на настройку договора заявки. После включения production migration 005 trigger на вставку этой настройки также создаёт contract-scoped текущий aggregate с MaxCount=17 (прежнее ожидание MaxCount=0 относилось к baseline без runtime migration и устарело). Текущий HTTP runner применяет 004–006.

ACL parity для удаления истории: C# `TicketsAppService.DeleteTicketHistoryRecordByIdAsync` требует class `Ticket` и method `Ticket.Delete`, отключает IMultiTenant и soft-delete-ит по history ID; `TicketHistory.Delete` проверяет только Razor-кнопка. Nest ранее добавлял к API `Ticket.Get`, `TicketHistory.Delete` и parent-ticket visibility. Убрал эти дополнительные условия на API, сохранив оба UI grants/read gate в кнопке. Integration временно снимает `Ticket.Get` и `TicketHistory.Delete`, оставляя `Ticket`/`Ticket.Delete`, и подтверждает успешный soft delete. Backend unit 70/70, PostgreSQL integration 47/47, typecheck, format:check и git diff --check прошли; матрица пересобрана.

ACL parity для правки текста истории: C# `TicketHistoryAppService.UpdateTicketHistoryDescriptionAsync` имеет только `TicketHistory.Edit`, отключает IMultiTenant и загружает историю по ID из DTO. Nest API раньше дополнительно требовал staff, `Ticket`, `Ticket.Get` и matching visible ticket. Теперь API обновляет глобально по history ID с тем же leaf grant; ticket ID маршрута не ограничивает mutation. UI по-прежнему требует readable ticket и `TicketHistory.Edit`. Integration снимает `Ticket.Get`, отправляет history ID под случайным ticket ID и подтверждает обновление; клиент без leaf grant получает 403. Backend unit 70/70 и PostgreSQL integration 47/47 прошли; матрица пересобрана. Typecheck/format/diff-check перепроверяются.

B05 history deletion baseline behavior: spent-time row tied to standalone TicketHistory was included in monthly Sum=8. On the original baseline, API soft-delete left the spent row and no spent-history trigger fired; display excluded the deleted history and reported 5. Runtime migration 005 changes this: its history trigger refreshes the aggregate to 5 on soft-delete. The production integration runner now verifies this runtime result; the behavior difference from legacy remains open for compatibility review.

B05 runtime ticket counter follow-up: HTTP integration runs with production migrations 004–006. Contract-backed type/section updates rely on migration 005 refreshing both groups; Nest no longer decrements the old row twice. A prior-year ticket stays in its CreationTime group after type/section changes. A no-ContractId ticket decrements only the active fallback contract's old type group; the trigger creates no new contract group. Contract soft-delete retains all three monthly-stat rows. Full backend runner passed 106/106 unit and 49/49 HTTP integration, including 1→0/0→1 counter transitions. Inactive-only fallback, other caller paths and visual parity remain open.

ACL parity для single-history GET: `TicketHistoryAppService.GetTicketHistoryAsync` требует только `TicketHistory.Get` и отключает tenant filter; C# query ищет глобально по ID. Nest теперь применяет leaf grant и ID-only lookup для single-row GET. List/count остаются отдельными и требуют `Ticket.Get` + visible-ticket scope. Disposable PostgreSQL подтверждает, что single-row detail доступен без `Ticket.Get` при случайном ticket ID в URL, а отсутствие `TicketHistory.Get` по-прежнему даёт 403; list проходит без History.Get. Backend unit 70/70 и integration 47/47 прошли; matrix пересобрана; typecheck/format/diff-check проверяются после правки.

ACL and side-effect parity for `CreateNotPickUpTicketHistoryAsync`: old C# method requires only `TicketHistory.Create`, disables tenant filtering, looks up the ticket and assigned employee by ID, and inserts one Type=NotPickUp row. `Ticket.UpdateStatus` is called with the existing status ID and returns without another row. Nest now uses that global lookup and leaf grant; null phone retains the C# wording `с номера  в HH:mm`. Disposable PostgreSQL verifies phone-present/null output, success with Ticket.Get revoked, and one visible history row. Backend unit 70/70, integration 47/47 passed; matrix regenerated. Typecheck, format:check and diff-check run after final documentation update.

CreateNotPickUp detail parity: comparison with `TicketHistoryAppService.CreateNotPickUpTicketHistoryAsync` showed a legacy null-phone string quirk and service-only permission scope. Nest now loads the ticket by ID without tenant visibility, uses only `TicketHistory.Create`, and always includes `с номера ` even for null Phone. Its one Type=3 row and unchanged ticket status match C# `Ticket.UpdateStatus` early return. Disposable PostgreSQL verifies populated/null phone variants, no `Ticket.Get`, and row-count delta; backend unit 70/70, integration 47/47 passed. Matrix regenerated; typecheck/format/diff-check are run after current edits.

TicketHistoryAppService.CreateTicketHistoryAsync: добавлен самостоятельный Nest POST /ticket-histories, отдельно от публичного reply. Сверено глобальное отключение tenant filter, единственное право TicketHistory.Create, вычисление CustomerMessage/SpecialistMessage по IdentityUserId ответственного (включая nullable equality), генерация собственного ID, игнорирование входных Type/TicketHistoryId/Attachments, запись Type=6 лишь при смене статуса и старое описание из предыдущего статуса. Nest также сохраняет ticket modification audit при same-status вызове repository UpdateAsync. Усилены DTO required-валидация Description и DTO-проекция; integration проверяет отсутствие Ticket.Get, permission denial, пустое описание, обе ветки статуса, игнорирование полей и отсутствие attachment links. Полный backend прогон: unit 70/70, disposable PostgreSQL integration 47/47; typecheck, format:check и git diff --check прошли. Матрица различает эту внутреннюю операцию и клиентский reply; direct Razor caller не найден, Figma/DTO caller parity остаётся открытой.

TicketHistoryAppService.CreateAdminTicketHistoryAsync: добавлен прямой Nest POST /ticket-histories/admin с отдельным DTO и TicketHistory.Create; проверены global ticket lookup, CreatorId из DTO, SpecialistMessage/HiddenForClient, точная конкатенация template + description, optional status event, same-status audit update и spent-history insertion. Композитный staff /tickets/:id/reply теперь сохраняет legacy разделитель при пустом/отсутствующем шаблоне и update audit при повторной отправке текущего статуса. Интеграция также сверяет existing Reply UI notification/attachments/rollover. Полный backend прогон: unit 70/70, PostgreSQL integration 47/47; typecheck, format:check и diff-check прошли. Матрица: 202 partial / 293 not-audited из 495. В ходе проверки исходный 0_legacy trigger воспроизвёл ON CONFLICT DO UPDATE command cannot affect row a second time при нескольких настройках того же ограничения; 005_runtime_statistics.sql выбирает последнюю настройку через LATERAL, но эта ветка ещё требует отдельного прогона на схеме после 005. Точная последовательность side effects, Razor post-reply limit flow и Figma composer остаются открытыми.

Проверка Razor follow-up `UpdateTicketConstraintByTicketIdAsync`: старый метод отключает `IMultiTenant`, требует class `Ticket` + method `Ticket.Edit`, ищет заявку глобально и пишет Type=1 history, optional Type=4 ChangeLimit и spent row. Nest ранее дополнительно ограничивал endpoint tenant visibility; убрал этот guard, оставив глобальный поиск по ID и два legacy grants. Integration теперь выдаёт tenant-пользователю только Ticket/Ticket.Edit и подтверждает, что запрос чужой заявки доходит до legacy no-contract ошибки 409 вместо visibility 404. Новый UI имеет эквивалентные поля в правой панели и сохраняет constraint отдельным POST в последовательности status/section/assignment/type/constraint; старый OnPost reply запускал это только при ненулевом ConstraintTypeValue. Frontend unit уже подтверждает порядок последовательных операций и остановку на первой ошибке. Figma contexts по admin/staff detail узлам повторно запросил с обязательными screenshots; MCP опять отказал Starter call-limit без макетов, записано в docs/figma-inventory.md. Backend unit 70/70, PostgreSQL integration 47/47, typecheck, format:check и diff-check прошли.

Проверка 005 runtime statistics завершена на disposable PostgreSQL 18: database/tools/verify-local.ps1 сверил 135 исходников и baseline catalog (69 таблиц, 608 столбцов, 168 индексов, 6 функций, 6 triggers), выполнил 30 legacy assertions, применил `database/migrations/005_runtime_statistics.sql` и прошёл 8 post-migration assertions. Они воспроизводят несколько ContractSettings для одного contract/type, вставляют несколько списаний без ON CONFLICT duplicate-row ошибки, выбирают Max из последней настройки, затем подтверждают обновление Max, исключение soft-deleted history/ticket из Sum и обновление type/section counters. Все runtime fixtures откатились. Риск, отмеченный в предыдущей записи как непроверенная ветка 005, закрыт для этого disposable baseline; production database parity всё ещё требует фактического сравнения перед эксплуатационным rollout.

AnswerTemplate CRUD parity follow-up: compared old `CrudAnswerTemplateService`, DTOs, `AnswerTemplate` entity, Razor catalog and ticket reply caller with Nest endpoints/service and Next `LiveCatalog`. The API’s PATCH route was clearing omitted fields because it reused full-replacement mapping; it now updates only submitted fields, while PUT keeps legacy full DTO replacement behavior. Integration now verifies PATCH Title-only preserves Description; existing checks cover create/get/list/paging/sorting/to-list/legacy alias/update/delete and Create/Get/Edit/Delete grants. Entity/schema have no tenant marker or audit columns, and deletion is physical on both sides. Verification: `backend/tools/test-local.ps1 -Port 55550` passed unit 70/70 and disposable PostgreSQL integration 47/47; `format:check` passed. Overall catalog/page interaction and Figma visual parity remain open, so these rows stay partial.

TicketSection CRUD and catalog parity: corrected Next catalog from ID ordering and unbounded 1000-row fetch to Name ascending and 10-row server paging, matching the old DataTables screen. Nest create/update now preserve Name exactly, including surrounding whitespace and nullable values accepted by the C# DTO; the form itself rejects blank/whitespace names as the old Required view model did. Disposable PostgreSQL integration checks CRUD grants, create/update/delete, Name sorting and paging, whitespace/null values. Backend unit 70/70, integration 47/47; frontend typecheck and ESLint, backend format:check and git diff --check passed. Rows remain partial because Figma visual parity and exact HTTP error parity for FK-blocked deletes are open.

Employee avatar storage parity: old EmployeeAvatarController uses BlobContainers.AVATAR_EMPLOYEE (kv-avatar-emploees) and raw UploadedFile GUID keys, while Nest had written bytes into the shared public bucket under host/GUID. Nest now has a dedicated employee-avatar bucket mapping and uses the legacy root key for reads, uploads, rollback cleanup and replacement cleanup jobs. The existing frontend worker uses the same bucket/key convention; backend/.env.example and backend README now document mapping S3_EMPLOYEE_AVATAR_BUCKET to the old bucket name. Integration confirms employee upload is not placed in public-files, reads back from the dedicated bucket, and enqueues the correct cleanup container; frontend unit confirms the root key. Backend unit 70/70, disposable PostgreSQL integration 47/47, frontend typecheck, ESLint and test:backend (33 passed, 31 DB-gated skipped) passed. Legacy local-filesystem migration remains open.

Employee avatar HTTP parity: aligned both Nest employee avatar aliases with legacy EmployeeAvatarController response semantics. The endpoint now sends application/octet-stream and Cache-Control public, max-age=180 for stored and fallback images. When UploadedFiles metadata exists but S3 returns a missing-object/error response, Nest returns the same default-avatar.png fallback; an unknown employee or missing metadata already used that fallback. Integration asserts all headers and bytes for default, stored and missing-blob cases, including host and tenant session compatibility routes. Verification: backend typecheck passed; disposable PostgreSQL backend unit 70/70 and integration 47/47 passed. Local filesystem object migration remains an operational item.

Продвинул local-filesystem avatar cutover: добавил `db:migrate-local-employee-avatars`, который по ссылкам `EmployeeProfiles.UserAvatarFileId` сверяет файлы из явно заданного `LocalAvatarUploads` с S3 и копирует их под legacy GUID-ключами. По умолчанию это dry-run; `--execute` копирует только отсутствующие ключи, проверяет размер после записи, не перезаписывает существующий объект с несовпадающим/неизвестным размером и сообщает о потерянных локальных файлах/метаданных. Добавлены runtime-инструкция и проверки планирования, копирования, повторного запуска и конфликта. Backend typecheck, форматирование и полный unit-набор 72/72 прошли; реальный cutover остаётся открытым до запуска с исходным каталогом и production credentials.

Ticket specialist lookup parity: restored the two legacy GetSpecialistByTicketIdAsync operations as /tickets/specialist-by-ticket-id/:id and /tickets-public/specialist-by-ticket-id/:id. The staff route requires SpecialistManagement.Get and projects Login; the public route requires authentication only and omits Login, matching the two old mapper profiles. Both perform global assigned-profile lookup and return null for an unassigned ticket. Disposable PostgreSQL integration checks assigned fields and access boundaries. Full backend run passed: unit 73/73, integration 47/47. The two matrix rows moved to partial; current matrix coverage is 223/495.

Ticket status catalog parity: GetListStatusesAsync in C# returns all TicketStatusDto rows without explicit sorting or tenant scope. Nest /ticket-status/statuses returned the complete array but imposed Name ascending; removed that extra ordering. Kept /catalogs/ticket-statuses's paged/sorted contract for the new UI. Added a unit check for no query args and the full DTO projection; the existing PostgreSQL integration checks authentication and array response. Verification: 74/74 backend unit and 47/47 disposable PostgreSQL integration tests. Matrix row moved to partial; current coverage 224/495.

Staff ticket creation parity: old TicketsAppService.CreateTicketAsync DTO writes were going through frontend server-side SQL and the Nest POST /tickets created the current user with New/Draft + SLA instead. Added POST /tickets/legacy-create with the old CreateUpdateTicketDto fields and Ticket.Create gate; DTO tenant/creator/status/contract/section are preserved, empty contract keeps the legacy error, and DueDate follows the Ticket constructor's 2.5-day default. Matching staff JSON/multipart payloads through Next /api/v1/tickets now proxy into Nest. Optional multipart files attach after ticket creation; per-file transaction failure semantics and Figma modal states remain open. Disposable PostgreSQL verified fields, the 60-hour due interval, S3 attachment and legacy metadata title. Full run: unit 74/74, integration 47/47; frontend/backend typecheck passed. Matrix row moved to partial; current coverage 225/495.

Ticket attachment legacy-path parity: verified the custom C# S3 name calculator (`host/{GUID}` / `tenants/{tenantId}/{GUID}`) and corrected the compatibility upload to retain the old metadata defaults, uploader audit identity, and sequential per-file transaction boundary. The integration fixture now expects the authenticated uploader as UploadedFiles.CreatorId, distinct from the DTO ticket creator, as ABP auditing did. Full disposable PostgreSQL run: backend unit 74/74, integration 47/47. Matrix remains 225/495 partial; Figma upload states and broader UI parity are still open.

Public ticket details caller audit: traced the seven Details Razor handlers to the Nest detail/history/read, file ZIP/download, favorite and reply routes. Existing disposable PostgreSQL assertions cover the principal boundaries, read markers, notification/status/file side effects, ZIP contents and privacy. Rows are now partial pending full caller-flow and Figma visual review; parity matrix coverage is 232/495 (46.9%).

Staff ticket details caller audit: mapped the 11 staff Details Razor handlers to Nest detail, reply, ordered right-panel, favorite, assignment and ticket/file/history download operations. Existing frontend and disposable PostgreSQL checks cover most command ordering, grants, status/counter changes, file scopes and privacy. Self-assign/self-drop shortcut behavior remains open because the old page passes CustomerUserProfile.Id to an EmployeeProfile operation, while the current UI offers the generalized specialist selector; Figma review is still unavailable. Matrix coverage is now 243/495 (49.1%) partial.

Client ticket compose parity: the portal snapshot now exposes ticket types, name-sorted sections, and current in-progress tenant contracts gated by `Contract.Get`. The form lets the client choose all three values, displays the legacy contract date/package label, restores selections from a draft, and sends the IDs on draft save and publication. Renewal submission stays on its dedicated path. Demo validation now applies type/contract requirements only to ticket saves, not replies or renewal requests. Verification: frontend unit tests 54/54, frontend typecheck, backend typecheck, disposable PostgreSQL unit tests 74/74 and HTTP integration 47/47. Selection and persistence are verified; exact Figma visual parity and remaining caller states are still open.

Parity inventory reconciliation: regenerated `docs/migration-parity-matrix.csv` from `frontend/scripts/build-parity-matrix.mjs` after a PowerShell array-summary command overwrote the prior generated CSV. Restored the audited customer profile, TenantProfile, TicketHistory and ticket-detail caller entries from their audit notes into the generator, along with the current client compose audit. The reproducible inventory now has 243/495 rows marked partial (49.1%) and 252 not audited. The matrix contains no fully complete rows; `partial` still includes open Figma and caller-flow checks.

Client ticket contract validation follow-up: the compose type default now follows the legacy hidden select's first catalog option. The ticket API also rejects a client-supplied contract that is tenant-owned and unexpired but has a non-`in progress` status, matching the contract selector that Compose builds from the inclusive active date window and `Contract.Get`. The client portal integration checks that this contract is absent from the picker and receives HTTP 409 if submitted, while a selected active contract persists through draft publication. Verification: frontend tests 54/54, frontend/backend typecheck, backend unit 74/74 and disposable PostgreSQL integration 47/47.

Ticket favorite detail parity: C# `GetIsFavoriteClientByTicketIdAsync` (used by staff Ticket Details) ignores `SpecialistId` and returns true when any specialist favorited the ticket; add/remove and favorite lists remain current-user-specific. Nest ticket detail now preserves that legacy staff-only projection while client detail stays profile-specific and list/toggle behavior stays personal. PostgreSQL integration inserts another user's favorite, checks the staff detail, then cleans up. Verification: backend unit 74/74 and disposable PostgreSQL integration 47/47.

S3 provider parity: compared `DefaultS3BlobNameCalculator`, `S3BlobNamingNormalizer`, `DefaultS3ClientFactory`, container configuration and all four provider operations with Nest/Next storage. Both adapters now normalize bucket names with legacy case/character/length/separator/IP rules and create missing buckets on upload by default; `S3_CREATE_CONTAINER_IF_NOT_EXISTS=false` disables creation. Existing tenant/host object keys and root-level employee-avatar keys are retained. The disposable integration S3 stub now models bucket HEAD/create separately from object HEAD, so an absent bucket is created once and later uploads see it. Added unit coverage for upper-case, invalid-character, separator, IPv4 and length normalization. Provider override-existing semantics and live S3 smoke parity remain open. Matrix marks the ten S3 source operations partial.

AnswerTemplate caller parity: the staff Razor ticket details loads every answer template through unpaged `ToListAsync`, but the new ticket composer used the 10-row paged admin catalog. The composer now reads the unpaged route, while the admin list sends Title-ascending pages and has next/previous navigation. The Nest unpaged query no longer adds ordering absent from the source repository call. Integration expands the fixture to 12 records and checks the unpaged result, alongside CRUD permissions and paged sorting. Replaced the plain textarea with an HTML editor supporting formatting, lists, color, tables, embedded images and HTML source mode, retaining HTML in the existing Description field. Matrix audits all seven CrudAnswerTemplateService rows as partial: the old host delete helper calls the deletion delegate twice, and the actual second-call response remains unverified; exact Figma modal parity remains open.

Customer colleague lookup follow-up: source comparison confirms the standalone C# method has no explicit permission and returns same-tenant profiles even when their Identity user is inactive; it excludes a profile by comparing `CustomerUserProfiles.Id` to the supplied `IdentityUser.Id`, not by comparing Identity IDs. Added a PostgreSQL HTTP assertion that the inactive linked profile remains in the colleague result alongside the pre-existing divergent-ID assertion. Backend unit 75/75 and disposable PostgreSQL integration 47/47 pass. Direct soft-deleted linked-user and foreign-tenant cases remain open.

Customer colleague scope completion: expanded the same disposable PostgreSQL scenario with a temporary foreign tenant/profile and a second customer Identity user whose linked profile is soft-deleted. The standalone colleague route excludes both rows, while still including the inactive profile and preserving the legacy profile-ID comparison. Temporary user, profiles and tenant fixture are cleaned up in `finally`. Full backend run passed 75 unit and 47 integration tests. Remaining visual/browser parity is tracked separately.

Ticket section list contract: `TicketSectionAppService.GetTicketSectionsAsync` and `CrudTicketSectionAppService.GetListTicketSectionsAsync` return a raw unpaged PascalCase list, with no explicit order. Nest `GET /ticket-sections` previously returned a paged wrapper and imposed Name sorting; it now returns the raw array, and the staff ticket detail selector consumes that shape. CRUD management remains on the separately permission-checked paged route. The parity matrix now audits all six CRUD/list methods (266/495 rows audited, 229 not audited). Verification: backend unit 75/75, disposable PostgreSQL integration 47/47, frontend typecheck passed. Backend `format:check` still reports the unrelated pre-existing modified `src/portal/portal.service.ts`; the modified integration test itself is formatted.

Ticket index live parity: connected the Nest `specialists/workload` endpoint to the live ticket page's Figma sidebar. It uses the same rolling 30-day strict window, displays the first 27 specialists with positive current InProgress counts, filters the list by selected employee profile ID, and adds the legacy fixed status tabs and Mine/All/Favorites behavior. Mine derives the current EmployeeProfile ID from the session; export keeps the current list filters and 100-row cap. Reviewed `IndexModel.OnGetAsync` / `OnGetExcelTableAsync` and documented that the old manager-only `Search.ManagerId` assignment was never included in the old DataTables request. Frontend typecheck, targeted ESLint, matrix generation and `git diff --check` passed. The parity matrix now audits 280/495 operations (215 unaudited); Figma visual and DataTable column/filter-state checks remain open.

Ticket list controls: replaced the fixed live table with the Figma filter/column controls and server-side Nest list query. It now maps the legacy number/customer/tag/type/section/responsible/creation-date filters, uses server sorting, supports page sizes 10/25/50/75/100, preserves selected columns, sorting and page size per signed-in user, and keeps active filters in the first-100 Excel link. Ticket filter selects are populated from Nest tags, types and sections; the shared `TicketFiltersPanel` remains compatible with demo data. Frontend typecheck, targeted ESLint and 54 tests pass. Current page position resets after reload; pixel comparison against Figma remains open.

Ticket domain methods and favorite projection: reconciled all 11 `Ticket` setter/helper rows against `docs/tickets-parity-audit.md`, Nest operations and existing PostgreSQL integration evidence. `RemoveAttachment` and `SetDueDate` have no C# page/application caller, so they are recorded as unreachable helpers with no independent API. Audited `GetIsFavoriteClientByTicketIdAsync`: despite its name, it checks whether any specialist favorite exists for the ticket, and Nest staff details preserves that behavior; integration explicitly creates a favorite owned by a different Identity user. The matrix now has 278/495 rows audited (217 not audited); all audited rows remain partial pending remaining caller, Figma and runtime parity.
Ticket detail audit: the old staff `EditModal` GET loaded subject/description/type
choices, while its POST was a no-op (`UpdateTicketAsync` remained commented out).
Added subject editing to the live ticket summary using the existing Nest partial
PATCH endpoint and its `Ticket` + `Ticket.Edit` checks. Description editing maps
to the existing description patch; the handler audit is recorded in the parity
matrix. Frontend typecheck, targeted ESLint, and `git diff --check` pass. Figma
rendering and browser interaction verification remain open.
Ticket messaging caller audit: implemented the missing `TicketMessages` channel in
the live staff detail, separate from `TicketHistory`, with the legacy 10-row
ascending pagination, creator/date/comment projection, and message composer.
Notification URLs for `detailsMessage` and `#messages` now land on that section.
Nest derives the message author and time from the signed-in session and retains
the transactional notification side effect. Recorded the C# global-query versus
Nest visible-ticket authorization difference in the parity audit for explicit
final review. Frontend typecheck, targeted lint and all 54 tests pass; Figma and
browser verification remain open.
Ticket history editor audit: compared Razor type cases with live history rows.
CustomerMessage (Type 0) was missing an edit action; added it. The editor now
loads a single fresh row from Nest before opening and requires both
TicketHistory.Get (legacy modal GET) and TicketHistory.Edit (save), while the
initial ticket description keeps its separate Ticket.Get/Ticket.Edit flow.
System events remain non-editable. Updated matrix: 288/495 rows audited, 207
unaudited, and no row yet certified complete. Frontend typecheck, targeted lint,
54 tests, matrix generation and script syntax check pass; rich-text/Figma parity
is still open.
Ticket assignment permission pass: verified that the Razor right panel sources
EmployeeProfile IDs via `GetAllEmployeeAsync`, matching Nest `/specialists` and
the SpecialistManagement grant group. The live save handler used to send every
mutation, even when some corresponding controls were disabled. It now submits
only allowed event/edit/assignment commands in the original sequence; tests
verify the full sequence, early stop on failure, and mixed grants. The Take/Drop
handlers and GiveTicket modal have no rendered Razor control, so they are marked
as orphan paths rather than inferred as active user flows. Typecheck, lint,
54 UI tests, 4 targeted sequencing tests, matrix generation and syntax checks
pass. The matrix remains 288/495 audited; Figma/browser comparison remains open.
Ticket no-answer permission fix: the legacy action and Nest endpoint require
TicketHistory.Create, but the live composer showed the button only with
Ticket.Edit. Gating now follows TicketHistory.Create plus the ticket page's
Ticket/Ticket.Get read access. Added a regression test proving history creators
without Ticket.Edit can use the action, while Ticket.Edit alone cannot. Full
frontend tests, typecheck, targeted lint and matrix generation pass; the no-answer
business logic itself was already covered by PostgreSQL parity checks.
Ticket tag controls: the legacy details page supported both adding a tag and
removing a ticket-tag link. The live Nest detail already added tags but rendered
existing tags as plain text; added accessible per-tag removal through the
permission-checked DELETE route. C# and Nest both preserve the shared tag row
when a ticket link is removed. Typecheck, targeted lint and 55 frontend tests
pass. The matrix now audits 290/495 rows (205 not audited); Figma/browser
verification of the tag editor remains open.
Rating default-state fix: the legacy public RatingModal preselected 1.0 when the
ticket had no saved rating; the new dialog opened at 0. Added a shared initial
rating helper, changed the UI to use it, and added coverage for both empty and
existing ratings. Matrix rows for the legacy rating modal are now audited as
partial; visual Figma state remains unverified because MCP still returns the
Starter call-limit for the Pro/Dev account.

Customer client-role audit: compared `CrudCustomerAppService.CreateClientRoleAsync`
with Nest `AuthService.ensureClientRole`. Both create the tenant-scoped `Клиент`
role and grant the same 11 permissions: Contract.Get, Ticket.Edit/Create,
StoriesManagement.Get, Event.Get, Calendar.Get/Create/Edit/Delete, and
TicketAttachments.Create/Get. The disposable PostgreSQL integration test for
customer provisioning already asserts the exact role grant set against the
canonical `clientPermissions` list. Added this evidence to the generated parity
matrix; the row remains partial while caller authorization and Figma flows are
open. Current matrix: 293/495 rows audited (202 not audited); no row is marked
complete. Figma MCP still rejects reads with the Starter call-limit despite the
authenticated account's Pro Dev seat; its reported upgrade team ID differs from
the team returned by `whoami`.

Customer user avatar authorization: the legacy `EditEmployeeModal` requires a
signed-in session and calls `UploadAvatarAsync`, which has no extra app-service
grant. The new profile-ID upload incorrectly required `EmployeeManagement.Edit`
even though the same screen's profile update is authenticated-only. Removed that
extra grant and made the upload control available to users who can open the
customer user profile. The profile/tenant ownership checks, file validation,
S3 compensation and replaced-file cleanup remain intact. Added isolated
PostgreSQL coverage proving a tenant user with `EmployeeManagement.Get` and no
`EmployeeManagement.Edit` can upload an avatar; a shared-fixture collision in
the first test attempt was fixed by moving the case to its own organization.
Validation: backend unit 75/75, disposable PostgreSQL integration 47/47,
frontend typecheck, targeted ESLint, backend typecheck, and Prettier on touched
backend files passed. Repository-wide backend format check still flags the
pre-existing `backend/src/portal/portal.service.ts` formatting.

Story management parity: the legacy DataTables callers use server-side paging
with 10 rows and sort Stories by GroupName, Slides by ImageUrl. The new screens
used a 30-row story page and fetched at most 200 slides ordered by OrderIndex.
Updated both screens to the legacy 10-row contract, routed Slides through the
paged `GetSlidersListAsync` equivalent, and added Nest sorting support for
lowerCamelCase keys emitted by DataTables. Integration now creates 12 slides
and verifies ImageUrl ascending order across pages, plus lowerCamelCase story
sorting. Backend unit 75/75, disposable PostgreSQL integration 47/47, backend
and frontend typechecks, targeted ESLint, and Prettier on touched files pass.
Repository-wide backend format check continues to report only
`backend/src/portal/portal.service.ts`; Figma/browser review remains open.

Worker-level story image cleanup is now verified with a disposable PostgreSQL
database and local HTTP S3 server: an image shared by a cover and slide survives
removal of the cover, is removed after the final slide reference is deleted, and
a forced S3 500 clears the job lease, records an error and retry time, then
completes on the next attempt. This test passes within the integration suite.

The legacy Next ticket helper now also supports a safe field allow-list for
partial edits (forging `CreatorId` is rejected) and client read receipts that
preserve the first-read timestamp and skip internal history. The full isolated
frontend integration suite passes 71/71. The current Nest backend test-local run
passes 75/75 unit and 47/47 PostgreSQL integration tests.

## 4 декабря 2026 — contract list Figma and Razor parity

Получены high-fidelity screenshot/context Figma NEW `449:1381` и клиентской
вкладки `429:13735`. Сверка глобального списка подтвердила 6 колонок, индикатор
срока договора, переход по клиенту, badges пакетов, порядок по клиенту,
первоначальные 10 записей, диапазон размеров 10/25/50/75/100 и Excel export.
Успешное создание теперь открывает карточку договора, как старый modal flow;
кнопка создания доступна на authenticated Razor-странице без локального
permission-фильтра, а операция по-прежнему проверяется сервером.

Клиентская вкладка обновлена по макету: статусный значок, номер договора,
пакеты, даты и плательщик; восстановлены размеры страниц legacy DataTable.
Статусный значок затем сверен с `CustomerDetailTables.js`: теперь используются
точные legacy states complete/in progress/cancel/fallback и исходные SVG/PNG
assets, для них добавлен mapping-test. Figma показывает green check и red cross;
остальные два legacy states сохранены для других данных. Browser walkthrough с
авторизованной сессией остаётся открытым.

Проверки: frontend typecheck, targeted ESLint, 57/57 frontend tests и production
build прошли. В матрицу добавлены 6 Razor операций списка/редактирования:
393 `partial`, 91 `not-audited`, 11 `not-applicable`, 0 `complete` из 495;
рассмотрено 404/495 (81,6%), включая неприменимые пункты. Эти доли отражают
аудит источников, а не процент завершённой миграции.

## 4 декабря 2026 — customer contract filters

Клиентская вкладка теперь передаёт `searchName`, `searchStatusId`,
`searchContractStartDate` и `searchContractFinishDate` по legacy API-контракту.
Дата начала остаётся строгой `>`, дата окончания — `<`. Для списка статусов
добавлен `GET /customers/:id/contracts/statuses` с `CustomerManagement.Get` и
проверкой tenant scope; это позволяет фильтровать список без дополнительного
`Contract.Get`. Unit tests фиксируют query names, значения и очистку пустых
параметров; PostgreSQL integration проверяет статусный список и его scope.

Проверки после изменений: backend 97/97 unit и 48/48 HTTP integration; frontend
59/59 tests, typecheck, targeted ESLint и production build. Перенос остаётся
частичным; фильтр-диалог и экран клиентских договоров ещё требуют browser/Figma
сверки с авторизованной сессией.

## 4 декабря 2026 — employee directory pagination

В живом списке сотрудников React-пагинатор уже вычислял смещение по выбранному
размеру страницы, но сам `<select>` был отключён и предлагал только 10 записей.
Список теперь позволяет выбрать все значения старого DataTable — 10, 25, 50, 75
и 100 — и передаёт `skipCount`/`maxResultCount` вместе с legacy-сортировкой
`jobPost asc`, поиском и active/inactive фильтром в Nest `GET /employees`.
При смене размера страницы возврат идёт на первую страницу.

Проверки: новый unit test подтвердил query-параметры, offset, trim поиска и
набор размеров страниц; оба теста прошли. Frontend typecheck и targeted ESLint
для изменённого списка прошли. Figma/browser-проверка списка сотрудников и
полный ACL проход остаются открытыми.

## 4 декабря 2026 — employee directory Figma review

Сверен NEW Figma frame `461:14896` с живым `/employees`: порядок колонок —
статус, ФИО сотрудника, подпись, отдел, телефон, дата рождения; доли ширины
таблицы приведены к границам колонок макета (106/386/386/250/250/220 px из
1598 px). SVG статусов, поиска, фильтра и Excel остаются локальными файлами
`frontend/public/design/new/employee-*.svg`, подключёнными через CSS.

Нижняя панель макета показывает размеры страниц 10/25/50/75/100 и нумерованные
страницы с first/previous/next/last. После предыдущего восстановления размеров
страниц добавлены номера страниц: показывается окно до пяти номеров, включая обе
страницы при двухстраничном результате; активная страница отмечена как в макете.
Unit tests проверяют диапазон из Figma и ограничение окна на краю списка.
Все локальные SVG для этого тулбара существуют и имеют непустое содержимое;
CSS отображает Excel/filter в их исходном размере 16×16, search 14×14 и
индикаторы статуса 17×17. Проверки: 62/62 frontend tests, typecheck,
targeted ESLint и production build прошли.

## 4 декабря 2026 — employee create Figma review

Сверен NEW Figma frame `463:15479`. Форма сохраняет макетный порядок полей;
аватар-заглушка заменена точным локальным SVG из узла `463:15827` (100×100
контейнер, фигура с исходными пропорциями 75×95.833), а Cancel link использует
Figma back-arrow SVG и надпись «Отменить». Роль «Администратор» теперь
устанавливается controlled-select после асинхронной загрузки ролей, как показано
в исходном состоянии макета. Парольные eye/generator действия сохранены из
legacy `CreateEmployee.cshtml`. Helper выбора роли проверяется backend UI tests;
frontend tests (62/62), backend UI tests (50 passed, 32 integration-only skips),
targeted ESLint, typecheck и production build прошли. Runtime-browser снимок
оставлен открытым: локальные app servers не запущены, frontend env отсутствует,
а Compose требует не заданный `POSTGRES_PASSWORD`.

## 4 декабря 2026 — customer avatar access review

Повторная сверка C# callers и Nest routes подтвердила, что загрузка аватара
сотрудника соответствует `EmployeeProfilePermissions.Profiles.Edit`, GET
аватаров не требует отдельного grant, а customer-avatar upload доступен
аутентифицированной сессии без leaf permission. PostgreSQL HTTP integration
теперь проверяет загрузку аватара tenant-пользователем в собственный профиль
и 404 при указании чужого tenant ID.

Обнаружено оставшееся отличие, которое не следует считать закрытым паритетом:
старый `CustomerUserProfilesAppService.UploadAvatarAsync` отключает
`IMultiTenant` и принимает только profile ID, а Razor-страница защищена только
`[Authorize]`; новый маршрут также требует совпадения tenant ID URL, principal
и профиля. Это более строгая tenant-изоляция в новой реализации. Решение о
сохранении этой границы как изменения безопасности или строгом legacy-поведении
нужно явно зафиксировать до закрытия строки матрицы.

Полная проверка `backend/tools/test-local.ps1 -Port 55642` прошла: 97/97 unit и
48/48 PostgreSQL HTTP integration tests. Первая попытка выявила зависимость
поздней проверки профиля от его avatar ID; тест перемещён после этой проверки и
повторный полный прогон прошёл.

## 4 декабря 2026 — employee create multi-role parity

Сверка `CreateEmployee.cshtml` и `EmployeeProfileAppService.CreateEmployeeAsync`
показала, что старый экран использует `RoleNames` с `multiple="multiple"`, а
сервис добавляет каждую выбранную роль. Форма `/employees/new` теперь сохраняет
состояние массива ролей и показывает выбор с флажками в компактном однострочном
списке, чтобы оставить закрытое состояние близким к NEW Figma `463:15479`.
Созданный сотрудник получает все отмеченные роли через Nest `roleNames[]`.
Добавлены unit-проверки добавления/снятия роли и текст в parity matrix обновлён.

Проверки после изменения: backend UI tests 51 passed / 32 integration-only skips;
frontend tests 62/62; TypeScript typecheck и targeted ESLint прошли. Визуальный
browser walkthrough остаётся открытым, так как локальный runtime требует
отсутствующий `POSTGRES_PASSWORD` и рабочую конфигурацию окружения.

## 4 декабря 2026 — legacy поведение недоступной роли при создании сотрудника

Проверка исходного `EmployeeProfileAppService.CreateEmployeeAsync` выявила,
что результат `Identity AddToRoleAsync` не проверяется. Поэтому неверное имя роли
не отменяет создание учётной записи, а повторное имя не создаёт дубликат связи.
Nest раньше отклонял весь запрос при отсутствии роли. Создание теперь нормализует
имена как Identity, назначает найденные host-роли и игнорирует отсутствующие,
сохраняя транзакцию профиля и учётной записи.

В PostgreSQL HTTP integration добавлены сценарии назначения существующей роли
с разным регистром/повторами и создания сотрудника с отсутствующей ролью.
Строки `OnGetAsync`/`OnPostAsync` страницы добавлены в генератор parity-матрицы;
они остаются `partial` до живого browser walkthrough и проверки production
настроек обратимого пароля и правил дат приёма/увольнения.

## 4 декабря 2026 — client ticket category counts

Повторно сверена Figma NEW `116:14586`: список показывает общее число заявок,
а навигация — счётчики категорий. До изменения портал показывал только число
«Требует уточнения»; остальные категории и общий итог отсутствовали. Добавлен
единый подсчёт по полному tenant-scoped снимку кабинета для «Мои заявки», «В
работе», «Требует уточнения», «Избранное», «Черновики» и «Закрытые». Заголовок
активной категории отображает её общее число, не уменьшая его при локальном
поиске/пагинации. Функция вынесена в модель и покрыта unit-тестом на все шесть
категорий.

Проверки на данный момент: frontend tests 63/63; targeted ESLint прошёл. Первая
параллельная typecheck поймала опечатку в select-all фильтре; она исправлена,
typecheck и production build нужно повторить. Docker runtime не запущен: локальный
Docker Desktop daemon недоступен, поэтому browser walkthrough не выполнялся.

## 4 декабря 2026 — staff ticket list heading

Сверен NEW Figma frame `194:16368` и старый `/Tickets/Index`: выбранная категория
и количество текущих результатов показаны заголовком («Новые (13)»). Числа рядом
с вкладками не используются; счётчики в макете относятся к отдельному списку
заявок специалистов справа. В живом `/tickets` заголовок всегда говорил «Заявки»,
даже если выбрана вкладка статуса. Теперь заголовок берёт имя активной категории и
`totalCount` текущего server-side запроса. Для «Мои заявки» и избранного применены
точные подписи Figma. Добавлена unit-проверка заголовка при данных, пустом списке
и до загрузки ответа.

Проверки: frontend tests 64/64, TypeScript и targeted ESLint прошли. Live
browser walkthrough остаётся открытым, поскольку Docker Desktop daemon на машине
не запущен.

## 4 декабря 2026 — клиентский профиль и пакеты договоров по Figma

Сверен NEW кадр профиля `131:17454`, исходные `PublicWeb/Pages/Profile/Index`
и `CustomerUserProfilesAppService.GetColleaguesByIdentityUserIdAsync`. В живом
профиле исправлены несколько несоответствий: avatar/header теперь совпадают с
83×83 фото и двухстрочным ФИО в макете; в договорной таблице даты начала/окончания
разнесены на два столбца, убран отсутствующий в Figma процент исполнения,
заголовок и фильтр перенесены к стилю макета. При первом открытии раскрывается
первый действующий договор, а не несуществующий demo ID `c2`. В сводке помесячных
лимитов теперь используется порядок «использовано / максимум», месяцы отображаются
по-русски в хронологическом порядке, добавлена суммарная строка. Эти значения
вычисляются из всех соответствующих `ContractConstraintsByMonths` записей.

Добавлена frontend unit-проверка порядка месяцев, локализации и агрегации; весь
frontend suite 65/65, typecheck, targeted ESLint и production build прошли.
Figma показывает для коллег дату последнего посещения, но legacy метод и доступный
профильный DTO возвращают только профильные данные и не содержат last-online
поля; значение не подставлялось фиктивно и требует отдельной трассировки источника.
Живой browser walkthrough ещё не выполнен: Docker Desktop daemon локально не
запущен.

## 4 декабря 2026 — событие из профиля пользователя клиента

В `DetailsEmployee.cshtml` и `EmployeeDetailsTicket.js` найден отдельный вход
`+ Событие`: авторизованный оператор задаёт заголовок, описание и дату; старый
handler создаёт tenant event с `EventType=None` и без `TicketId`. NEW Figma
профиль пользователя `407:15032` подтверждает наличие кнопки. Добавил такой же
действующий диалог в `/customers/:id/users/:userId` и Nest endpoint. Endpoint
требует `EmployeeManagement.Get`, проверяет связь профиля с organization ID из
URL и выводит TenantId из найденного профиля, а не из скрытого поля.

Проверки: frontend typecheck, все 65 frontend unit tests и targeted ESLint;
`backend/tools/test-local.ps1`: 97/97 unit и 48/48 PostgreSQL HTTP integration.
Интеграция проверяет сохранённые значения, 401 для anonymous, 403 без
`EmployeeManagement.Get` и 404 для неверного профиля. Figma screenshot подтверждает
кнопку, но не открытое состояние диалога и не фактический browser interaction.
В целом экран профиля остаётся неполным: Figma показывает сводные карточки,
таблицу заявок и sidebar организации, тогда как текущая страница всё ещё
form-first; эти отличия оставлены в audit.

## 4 декабря 2026 — создание пользователя по NEW Figma

Получен Figma frame `419:16112` после восстановления доступа. На странице создания пользователя добавлены read-only поле клиента и responsive sidebar с ИНН/КПП, адресом, телефоном, email, сайтом, сведениями и пакетами услуг. Форма выстроена в порядке макета: ФИО, должность, телефон, email, дата рождения, логин и временный пароль. Сохранение по-прежнему проходит legacy-compatible Identity/Profile транзакцию и существующий grant.

Figma содержит кнопку добавления второго телефона, но legacy Identity DTO и `AbpUsers.PhoneNumber` хранят одно значение. Не добавлял фиктивное UI-поведение; контракт этой кнопки требует уточнения источника и хранения. TypeScript typecheck, ESLint страницы и `git diff --check` прошли. Проверка пиксельного браузерного совпадения ещё не выполнена.

## 4 декабря 2026 — таблица пользователей клиента по NEW Figma

Получен актуальный NEW screenshot `398:13640`. Сопоставил его со старым `CustomerDetailTables.js`, `CustomerUserProfileDto` и Nest `GET /customers/:id/users`. В таблицу перенёс источник-подтверждённые поля и макетный порядок: статус, ФИО, должность, направление деятельности (`TenantProfileDisplayName`) и дата актуализации (`CreationTime`). FIO ведёт в профиль; `isActive` показан доступным статусным значком. Доступ к списку остаётся за `EmployeeManagement.Get`.

Figma показывает пользовательский рейтинг, но ни старый DTO, ни список, ни профильная модель не содержат его; рейтинг заявки не является рейтингом пользователя. Не подменял одно другим. Это осталось открытым контрактом. TypeScript и ESLint после правок проходят; browser pixel comparison и остальные вкладки профиля клиента не закрыты.

Уточнение после повторной сверки со screenshot Figma: в `398:13640` шесть колонок, включая видимый заголовок `Рейтинг`; прежнее текстовое прочтение пропустило последнюю колонку. `TenantProfileDisplayName` — название клиента, а не activity theme пользователя; этот столбец остаётся пустым, поскольку отдельного `ActivityTheme` источника нет. Добавлен отдельный пользовательский рейтинг в таблицу списка через среднее `CustomerUserRatings`; ticket rating не переиспользуется.

## 4 декабря 2026 — профильный рейтинг пользователя из Figma

Найден Figma comment `1975579298` и modal frame `419:16303`: нажатие звёзд открывает форму с оценкой 1–5, необязательным комментарием и отправкой. В старом сервере есть только Ticket.Rating; профильного рейтинга нет. Перенёс это как отдельное Figma-only расширение: таблица CustomerUserRatings, среднее в шапке профиля и upsert одной оценки на пару «профиль—сотрудник». Чтение требует EmployeeManagement.Get, запись — EmployeeManagement.Edit; область профиля ограничена клиентом из маршрута, self-rating запрещён.

Добавлена HTTP integration проверка пустой оценки, анонимного доступа, запрета tenant-пользователю, границ 1–5, сохранения комментария, повторного обновления от того же автора и 404 для неверного профиля. Prisma schema validate и генерация клиента прошли; полное `backend/tools/test-local.ps1`, frontend typecheck/ESLint и browser review выполняются отдельно. Арифметическое среднее и upsert — выводимые правила, поскольку Figma не задаёт их текстом.
## 4 декабря 2026 — профиль клиента: коллеги и последнее посещение

NEW Figma `131:17454` показывает в списке коллег фото, имя и время последнего
посещения. `/portal` теперь исключает текущий CustomerUserProfile из списка и
вычисляет `lastSeenAt` по последней успешной авторизации коллеги в
`AbpSecurityLogs`. Значение формируется из UTC-времени без timezone-сдвига и
показывается в строке коллеги. Это Figma-only данные: старые
`CustomerUserProfileDto` и `GetColleaguesByIdentityUserIdAsync` не включают
последнее посещение. Удалён диалог по нажатию на коллегу, которого нет в макете.

Интеграция проверяет создание одноразового коллеги, исключение текущего профиля,
показ последнего времени входа и очистку тестовой учётной записи; unit проверяет
SQL-проекцию и DTO. Результат: backend unit 97/97, PostgreSQL HTTP integration
48/48, backend typecheck и format check, frontend typecheck, 67/67 frontend tests
и ESLint страницы профиля прошли. Проверка живого браузера и responsive-состояний
ещё не выполнена.

## 4 декабря 2026 — присутствие в профиле пользователя клиента

Закрыт Figma-пробел NEW-профиля `407:15032`: теперь авторизованные запросы
обновляют `backend.user_presence` для обеих схем токена, а обновление для
пользователя ограничено одним разом в 30 секунд. Профиль API отдаёт `isOnline`
и `lastSeenAt`; online — активность не старше пяти минут. Таймаут выведен из
неопределённого макета и задокументирован как допущение. Добавлена
`20261204030000_user_presence` migration.

Проверено: Prisma validate/generate, backend typecheck, format check,
97/97 unit, 48/48 disposable PostgreSQL HTTP integration (включая online и
устаревшую активность), frontend typecheck, `git diff --check`. Browser/pixel и
responsive review остаются открытыми.

На карточке пользователя дата актуализации теперь использует
`LastModificationTime` (или `CreationTime`, если изменений ещё не было). В
старой `DetailsEmployeeModel`/`CustomerUserProfileDto` нет отдельной даты
настройки ЛК; макетное поле пока показывает «не указана», без выдумывания
значения. Проверка экрана: frontend typecheck, suite 67/67 и ESLint страницы.

## 4 декабря 2026 — детали заявки администратора по NEW Figma

Для `220:16234` перенёс два дополнительных видимых значения: числовой номер
заявки форматируется с русской группировкой тысяч; ссылка Bitrix клиента
выводится из `NextCustomerUi` в метаданных TenantProfile. Ссылка проходит
проверку HTTP(S), доступна только staff; API не сериализует `ExtraProperties`.
Добавлена HTTP integration проверка staff-ссылки, tenant redaction и отсутствия
сырого JSON. Проверены: backend unit 97/97, PostgreSQL HTTP integration 48/48,
backend typecheck/format check, frontend typecheck и ESLint экрана. Визуальная/
адаптивная сверка деталей заявки остаётся открытой.

## 4 декабря 2026 — grant gates на деталях договора

Проверил кнопки и формы `LiveContractDetails` по атрибутам старых методов и
Nest controller: ранее UI показывал изменение договора, лимитов, пакетов и тегов
пользователю с одним лишь правом просмотра, хотя API отклонял часть запросов.
Теперь действия отображаются и вызываются только по grants соответствующих
route; пока `auth/me` загружается, действия скрыты. Добавлен frontend unit test
для read-only, package-create, edit и delete наборов.

## 5 декабря 2026 — создание тега договора: raw substring parity

Сверил `CreateTagModal` и `CrudContractService.CreateTagByContractIdAsync` с
Nest `POST /contracts/:id/tags`. Старый сервис ищет первое имя, содержащее
переданный текст, не сортирует результаты и сохраняет исходную строку без trim;
поле также не ограничено минимальной длиной или лимитом 1000 символов. Убрал
trim/сортировку/лимиты из новой операции и из формы, сохранив проверку пары
`Contract` + `Contract.Edit` и транзакционную привязку тега.

Добавлены PostgreSQL integration assertions: поиск короткой подстроки повторно
использует существующий тег, а новый тег сохраняет начальные/конечные пробелы.
Figma `449:1381` — список договоров, не состояние страницы/диалога тега; поэтому
эти Razor handlers остаются `partial` до проверки реального detail UI. Проверено:
backend unit 97/97, PostgreSQL HTTP integration 48/48, frontend 76/76, frontend
typecheck, ESLint затронутого UI, Next production build и backend format check.
Браузерный detail comparison не получен: локальный список договоров требует
staff-сессию, которой нет в demo-режиме. Матрица: 425 partial, 58 not-audited,
12 not-applicable, 0 complete из 495.

## 5 декабря 2026 — подключение пакета к договору

Сверил `CreateServicePackageModal` со старым `ContractsAppService`: модалка
отправляла только ID пакета, а сервер копировал даты из самого договора. Убрал
редактирование дат из формы и сделал целевую операцию серверной: association
получает сохранённые даты договора. Старые date-поля API оставлены необязательными
для совместимости, но не влияют на запись. Добавил PostgreSQL integration
проверки обычного запроса и запроса с перевёрнутым диапазоном, оба должны сохранять
даты договора. Проверки завершились успешно: backend unit 97/97, PostgreSQL HTTP
integration 48/48, frontend 76/76, frontend typecheck, ESLint затронутого UI,
Next production build, backend format check и `git diff --check`. Операции модалки
помечены `partial`, поскольку открытое состояние не найдено в NEW Figma, а
authenticated browser comparison контракта остаётся недоступным. Матрица после
аудита: 427 partial, 56 not-audited, 12 not-applicable, 0 complete из 495.

## 5 декабря 2026 — ticket type/section modal и fallback договора

Сверил Razor `EditTicketTypeModal` и `EditTicketSectionModal` с методами
`TicketsAppService` и NEW деталями заявки. Новый экран свёл два модальных выбора
в правую панель и вызывает Nest type/section actions. В проверке fallback для
раздела нашёл отличие: старый ABP contract repository автоматически исключал
soft-deleted договоры, а новый raw SQL мог выбрать более поздний удалённый договор.
Добавил `NOT IsDeleted` и HTTP integration с двумя договорами и разными счётчиками,
чтобы подтвердить выбор активного договора. Старый пустой section выбор был
no-op, новый right menu очищает раздел; оставил это видимым расхождением для
продуктового решения, не меняя полезную текущую возможность очистки.

Операции добавлены в parity matrix как partial: modal state не найден в проверенной
NEW Figma детали, и требуется browser comparison. Проверки после правки ожидаются;
точное состояние очищения раздела в старой форме остаётся открытым вопросом.
Проверено: backend unit 97/97, PostgreSQL HTTP integration 48/48, frontend
backend-linked tests 54 passed / 32 intentionally skipped, backend format check.
Новый integration подтверждает fallback к non-deleted контракту. Матрица после
аудита: 431 partial, 52 not-audited, 12 not-applicable, 0 complete из 495.

## 5 декабря 2026 — профиль пользователя клиента и активный договор

Сверил `DetailsEmployee.OnGetAsync/OnPostAsync` с NEW profile `407:15032` и
целевыми customer-user routes. Нашёл пропущенное условие старого экрана:
пакеты организации показывались только если у tenant был активный `in progress`
договор в пределах дат. Новая карточка раньше брала `ServicePackagesData`
напрямую, поэтому могла показывать пакеты при истёкшем/отсутствующем договоре.
Теперь карточка читает `GET /contracts/active/first` и показывает значения только
после успешной проверки; добавлены проверки с активным и отсутствующим договором.

Razor handlers добавлены в parity matrix как partial. Остались сравнение браузера
с Figma, сверка всей организации и отдельного edit/avatar modal, а также явное
решение по более строгому `EmployeeManagement.Edit` и tenant scope нового PUT.
Проверено: frontend 79/79, typecheck, ESLint трёх затронутых файлов и Next
production build (маршрут профиля присутствует). Матрица: 433 partial,
50 not-audited, 12 not-applicable, 0 complete из 495.

## 5 декабря 2026 — модалки редактирования клиента и пользователя клиента

Проверил `EditCustomerModal` и `EditEmployeeModal`. Модалка клиента реально
обновляет TenantProfile, однако новый editor не показывает старое отдельное поле
`DisplayName`; при этом новый editor редактирует дополнительные метаданные и
контактное лицо. В пользовательской модалке видимые поля не сохраняются: POST
не вызывает `UpdateAsync`, а поле загрузки аватара закомментировано. Реальное
редактирование профиля выполнялось отдельной формой `DetailsEmployee`, уже
перенесённой в профильный edit mode; для пользовательской модалки отмечены её
старые no-op семантика и более строгие новые права/tenant scope.

Четыре handler добавлены в матрицу как partial. Теперь 437/495 операций имеют
частичную проверку (88,3% от всех строк), 46 ещё не аудированы, 12 неприменимы;
полностью подтверждённых строк пока 0, потому что матрица оставляет complete
только после проверки реализации и паритета. Это покрытие аудита строк, а не
процент завершённой миграции. Browser/Figma сравнение и проверка отдельных
полей customer editor остаются открытыми.

## 5 декабря 2026 — каталог разделов заявок

Сопоставил `TicketSections` index/create/edit handlers с Next `LiveCatalog` и
Nest section management API. Права CRUD совпадают по отдельным grants, сущность
глобальная, а таблица сохраняет сортировку Name asc и постраничный режим.
Добавил unit проверки количества записей, проекции DTO, сортировки/offset/page
size и отказа на неподдерживаемой сортировке до обращения к БД. Полный backend
suite завершился: 99/99.

Четыре операции добавлены в матрицу как partial: ещё открыты HTTP проверки CRUD
прав, delete-conflict на используемом разделе и сравнение с Figma/browser. Также
зафиксировал старую двойную попытку удаления в host path; целевой путь выполняет
одну операцию. Матрица после этого аудита: 441 partial, 42 not-audited,
12 not-applicable, 0 complete из 495.

## 5 декабря 2026 — назначение специалиста на заявку

Сопоставил старую GiveTicketModal с правой панелью новой карточки заявки. Нашёл,
что новая форма брала список из editor-каталога под `SpecialistManagement.Get`,
хотя старый список требует `EmployeeManagement.Get`; она также не исключала
пустое ФИО. Добавил отдельный Nest `GET /ticket-specialists` под старым read
grant, возвращающий host EmployeeProfile IDs, использующиеся в
`Tickets.ResponsibleId`; панель переключил на него и добавил сортировку фамилий
и фильтр пустых имён.

Добавлены unit-проверки options query/DTO и UI-правил, а также HTTP integration
assertions для read permission и ID, который затем принимает assign endpoint.
Проверено: backend unit 100/100, frontend 80/80, frontend typecheck и ESLint
затронутого UI/model, backend format check. HTTP integration assertion
скомпилирована, но DB-backed suite после изменения не запускалась. Матрица после
этого аудита: 443 partial, 40 not-audited, 12 not-applicable, 0 complete из 495.

### Интеграционная проверка назначения специалиста

Прогнал `backend/tools/test-local.ps1`: скрипт поднимает отдельный временный
PostgreSQL, запускает unit и HTTP integration, затем останавливает БД. После
уточнения fixture тест создаёт host-сотрудника штатным `/employees` API и
проверяет список/назначение его EmployeeProfile ID. Результат: unit 100/100,
HTTP integration 48/48, включая read-denial для tenant actor, assignment grants,
history, workload и not-pick-up. Обновил evidence в матрице и аудите заявок.

## 5 декабря 2026 — сообщение клиенту из деталей заявки

Сверил `WriteMessagePreviewModal` и `TicketMessageAppService.SendMessageAsync` с
inline-композером нового ticket detail. Старая форма передавала скрытый профиль
автора и отдельно создавала notification после сообщения. Новый route получает
автора из сессии, проверяет видимость заявки и атомарно сохраняет сообщение с
уведомлением; client/staff URL ведут на соответствующие новые экраны. Это
закрывает spoofing скрытого ID и окно частичной записи старой реализации.

`OnGetAsync` и `OnPostAsync` добавлены в матрицу как partial. Текущий изолированный
прогон: backend unit 100/100 и PostgreSQL HTTP integration 48/48; frontend 80/80,
typecheck и targeted ESLint ранее прошли на соответствующем UI. Остаются Figma/
modal визуальная сверка и проверка точного лимита текста. Матрица: 445 partial,
38 not-audited, 12 not-applicable, 0 complete из 495.

## 5 декабря 2026 — клиентский список заявок по NEW Figma

Получен screenshot и design context NEW Figma `116:14586`. Сверены публичная
страница `Tickets/Index`, её статусные вкладки, MyTicket/favorite counts, GET
параметры и AJAX-поиск с Next customer list. В таблице приведены к макету подписи
статуса и пакета услуг; удалены отсутствовавшие в Figma checkbox/bulk-favorite
контролы; поиск сохраняет legacy numeric-ID matching. Фильтр-панель по пакету
услуг подключена к пакетам tenant-scoped snapshot; SVG фильтра сохранён локально.

Проверки: frontend typecheck, targeted ESLint, 80/80 frontend tests и
`git diff --check` прошли. Сверка остаётся partial: расходятся count badges,
начальная сортировка и ID/name контракт package-фильтра; не выполнен browser /
responsive walkthrough. Матрица: 446 partial, 37 not-audited, 12 not-applicable
из 495.

## 5 декабря 2026 — ticket confirmation and preview views

После успешной отправки оценки клиентский ticket detail теперь показывает отдельное
подтверждение «Спасибо за вашу оценку!» с кнопкой ОК, как старый
`RatingSuccessModal`. Также сверены print iframe, его DetailsPreview read markers,
пустая лицензированная заглушка `ComposeModal` и оба history partial. Их handlers
добавлены в матрицу как partial: у ComposeModal нет реальной операции отправки;
PDF заменяет старый iframe без подтверждённого визуального parity; пагинация и
relative-time истории требуют browser-сверки.

Матрица после этого среза: 452 partial, 31 not-audited, 12 not-applicable из 495.
Финальная проверка затронутого UI: frontend typecheck, targeted ESLint, 80/80
frontend tests; `git diff --check` без whitespace errors (Git сообщает только о
настройке LF/CRLF в рабочем дереве).

## 5 декабря 2026 — каталог пакетов в списке клиента

Комментарии к NEW Figma `116:14586` уточнили, что список показывает весь каталог:
пакеты, связанные с любым неудалённым договором tenant, идут первыми, затем
остальные в заданном порядке важности; новая заявка видна до назначения специалиста.
Nest и Next `/portal` snapshots теперь возвращают tenant-scoped `servicePackages`
с active-флагом по семантике старого `GetListActiveServicePackagesByTenantIdAsync`
(без фильтра по сроку договора). Sidebar выводит полный список с зелёными
маркерами активных и красными маркерами остальных пакетов; активные позиции
перемещаются вверх без потери Figma-приоритета.

Проверено: backend unit 101/101, disposable PostgreSQL HTTP integration 48/48,
frontend tests 81/81, frontend typecheck. Остались count badges, начальная
сортировка заявок, ID/name parity package-фильтра и browser/responsive walkthrough.
Матрица остаётся 452 partial, 31 not-audited, 12 not-applicable из 495.

## 5 декабря 2026 — сортировка списка заявок клиента

Сверен `TicketsPublicAppService.GetTicketsListAsync`: старый DataTable открывал
список по теме по возрастанию и принимал сортировку по теме, дате, номеру,
пакету и статусу. Новый control «Сортировать» теперь предлагает оба направления
для каждого из этих полей; начальный порядок — тема по возрастанию. Для номера
используется числовое сравнение, для русских текстовых полей — локаль ru.

Проверено: frontend tests 82/82, typecheck, targeted ESLint и `git diff --check`.
В матрице снят открытый пункт о начальной сортировке. Счётчики списка, точный
ID/display-name контракт фильтра пакета, браузерный walkthrough и responsive /
Figma state review остаются открытыми. Состояния матрицы: 452 partial,
31 not-audited, 12 not-applicable, 0 complete из 495.

## 5 декабря 2026 — фильтр пакета в списке клиента

Razor `IndexModel` связывает `servicepackageid` как GUID, а
`TicketsPublicAppService.GetTicketsListAsync` фильтрует через
`Contract.ServicePackages.ServicePackageId`. Старый `Index.js` не передавал этот
параметр в DataTable API, хотя страница уже держала его в URL. В новом Figma
фильтре значения теперь берутся из каталога пакетов, option value — ID, а
пользователь видит локализованное имя. Portal snapshot Nest и Next передаёт для
каждой заявки оба массива: имена и ServicePackageId из tenant-scoped связей
договоров. Demo snapshot сохраняет те же поля.

Проверено: frontend tests 83/83, typecheck и targeted ESLint; backend unit
101/101 и disposable PostgreSQL HTTP integration 48/48 прошли. Отдельный unit
проверяет проекцию ID/имени, а frontend test — совпадение ID и отказ от
совпадения только по одинаковому отображаемому имени. Остаются count badge
semantics и живая сверка UI/Figma в браузере.

## 5 декабря 2026 — legacy-счётчики списка и бейджи клиента

Nest и Next `/portal` snapshots теперь возвращают `ticketNavigationCounts` по
старым сервисам: `MyTicket` считает все non-deleted записи tenant; открытые
статусы считают все записи tenant, закрытые для просмотра статусы — только
заявки текущего автора; избранное считается по ссылкам клиентского профиля.
Бейджи категорий используют эти server values, а заголовок списка сохраняет
число отображаемых строк. Integration сравнивает весь snapshot object с прямыми
PostgreSQL запросами при реальном HTTP вызове.

В NEW Figma `116:14586` глобальный бейдж «Мои заявки» показывает 2, категории
«Мои заявки» и «Требуют уточнения» показывают по 1, календарь — 5. Вывод, что
глобальная заявка равна New + MoreDetails, основан на этих числах и не подтверждён
комментарием Figma; календарный бейдж берёт число событий snapshot. Оставил это
как проверяемое визуальное предположение до walkthrough.

Проверено: frontend 85/85, typecheck, targeted ESLint; backend unit 101/101 и
PostgreSQL HTTP integration 48/48; `git diff --check`. Матрица: 452 partial,
31 not-audited, 12 not-applicable, 0 complete из 495.

## 5 декабря 2026 — лента уведомлений по NEW Figma

Сверен NEW узел `240:2075`. Вместо таблицы для сотрудников и администраторов
теперь выводится лента: группировка по дню в часовом поясе Europe/Moscow,
категории с персональными unread-счётчиками, автор из полей создателя,
поиск, пагинация и ссылка через owner-checked `/Inbox?handler=Redirect`, которая
отмечает уведомление прочитанным до безопасного перехода. Клиентский inbox
оставлен на своей старой функциональной странице: NEW-макет клиентских
уведомлений отсутствует.

Открытый разрыв данных: старый `UserNotificationItemDto` хранит заголовок,
ссылку, автора, категорию и время, но не текст сообщения или отзыв; старый
`SetRatingTicketAsync` игнорирует `Comment` и не создаёт уведомление об оценке.
Поэтому визуальный каркас Figma перенесён, однако body/звёзды/комментарий оценки
и producer такого события не выдумывались и остаются незакрытыми до решения по
модели событий. Матрица по-прежнему помечает эти операции как `partial`.

Проверено: targeted frontend notifications UI — 4/4, typecheck и ESLint без
ошибок. Browser-просмотр на live backend и точное сравнение ширины/мобильных
состояний остаются отдельным следующим шагом.

TenantProfileSeeder audit: legacy SeedAsync contains no executable statements, so the row is recorded as not-applicable in the matrix generator. Tenant profile creation/provisioning remains implemented by separate CRUD flows; this audit closes only the empty seed-contributor source row.

Client ticket list legacy-link parity: the public ticket index's status ID,
service package, subject and zero-based skipPage query parameters are now read by
the NEW client list. Special legacy tokens map to favorites/drafts/all tabs;
status GUIDs filter by the source TicketStatusId, and named status aliases map
to display states. The portal snapshot now includes each ticket's status ID.
Unit and snapshot assertions cover this mapping. The old dynamic sidebar and
authenticated browser navigation remain open; the matrix row stays partial.

Calendar event-list permission parity: the legacy period-event methods require
authentication but not `Event.Get`; only ticket-linked event lookup requires
that grant. Nest now applies `Event.Get` only to `ticketId` queries while the
period route remains authenticated and tenant-scoped. Added a unit regression
for both sides of that boundary and recorded the client calendar page audit.

User Excel export parity: the Razor handler always exports the first 100 rows,
ignoring paging values because its bound view model has no page fields. Nest now
pins the report query to skip 0/take 100 even when a direct request supplies
larger values. It retains the old filter mapping and default creation ordering,
matches the five columns/widths, writes Actualization as date-only and uses a
31-character Excel-valid dated sheet name. XLSX parsing tests verify the emitted
workbook as well as query bounds and filters; user-directory browser download
and Figma comparison remain open.

Staff customer-user creation page audit: `Users/CreateUser` loads the selected
customer, requires the three name fields, job, email, phone, birthday, login and
password, delegates creation to `CreateUserByTenantIdAsync`, and returns to the
customer details page. The NEW customer profile page had been posting through a
different creation path that assigned the client role and wrote a creation
security log. It now posts the legacy field mapping to Nest `POST /users`, uses
`AbpIdentity.Users.Create` for both visibility and API authorization, and
returns to the customer details page. A focused payload test covers the legacy
DTO names and tenant assignment; existing PostgreSQL integration covers the
target operation's identity/profile transaction, tenant assignment, role and
security-log behavior. Figma visual states and browser walkthrough remain open,
so both Razor handler rows stay `partial`.

Staff employee edit-page audit: `Employees/EditEmployee` loads the profile and
role catalogs, splits FIO by literal spaces only when there are one to three
parts, updates the password only when supplied, changes roles only when the
submitted set is non-empty, uploads a supplied avatar after profile update,
and redirects to the directory on success. The NEW employee screen maps the
same fields to the existing Nest update/avatar routes and now redirects to the
directory. A parity difference was fixed: the old service ignores an empty
phone, while Nest had cleared it; blank work-phone fields are now omitted by
the form and ignored by the backend. A PostgreSQL regression assertion covers
the empty-phone case. Figma detail-state comparison and authenticated browser
walkthrough remain open, so the two page-handler rows are still `partial`.

Public ticket preview and ancillary-view audit: `DetailsPreview` loads ticket,
catalog, attachments and ordered history data and writes client/specialist read
markers; the print modal embeds that page in an iframe. The new ticket detail
flow performs the read work through Nest, and its print action now opens an
inline PDF in a separate tab so the browser print control is available. The
default PDF URL still downloads as before. The public ComposeModal is a static
licensed-expiry mockup with no submit operation; ticket creation remains on the
real `/client/question` flow. RatingSuccess is a confirmation-only page model;
the new client detail confirms only after a saved rating. Both history partial
handlers are empty, while their Razor partials show paging, author/read states,
relative time and attachments. Added all six handlers to the generated audit
map; PDF integration now asserts both inline print and default-download modes.
Figma print layout, modal geometry, relative-time presentation, public-history
caller status and browser page transitions remain open. Matrix: 461 partial,
21 not-audited, 13 not-applicable, 0 complete out of 495.

Employee route inventory follow-up: `Employees/Details` is a stale authenticated
shell whose handler only binds the ID; the view contains a hidden input and
references a `DetailsEmployee.js` asset absent from the repository. No internal
link targets it. The NEW employee directory links to `/employees/:id`, which
loads the functional LiveEmployeeProfile screen. This old shell's intended
Figma mapping remains unresolved. Added `/employees/details/:id` as a
compatibility route to the same functional employee profile, preserving the old
route shape. The handler remains partial because the old shell has no matching
Figma profile frame.
`CustomerUserProfile.GetShortFullName` is declaration-only; active client name
projections do not call it, while the separate EmployeeProfile helper is used
for ticket responsible names. It is now classified not-applicable. Regenerated
matrix: 462 partial, 19 not-audited, 14 not-applicable, 0 complete.

About routes: both legacy `/About` pages require login but render only the page
title. The staff shell had incorrectly linked to the client About route, whose
demo-specific text is unsuitable for staff. Added a title-only `/about` page
and corrected the staff link; the client page remains at `/client/about`. Both
handler rows are now mapped as partial because no About frame appears in the
Figma inventory and client copy has not been compared against an approved
source. Matrix: 464 partial, 17 not-audited, 14 not-applicable, 0 complete.

Ticket status seed parity: the legacy `ServerDbMigrationService` ran
`IDataSeeder` for host and tenant databases; `ContractSeederContributor` then
inserted seven public ticket statuses when their exact names were absent. The
Nest target previously had no equivalent, so a fresh database could have no
ticket statuses. Added `db:seed-ticket-statuses` with all legacy labels, icons,
styles and public flags. It is idempotent, serializes concurrent calls with a
PostgreSQL advisory transaction lock, and never modifies a same-name imported
status. Run it after the legacy import (or after schema migration on a fresh
database) to avoid seeding defaults ahead of source rows. Integration coverage
checks all seven defaults, preservation and rerun behavior; runtime import/seed
cutover is still unexecuted. The matrix now audits the seeder row as partial.
Regenerated inventory: 465 partial, 16 not-audited, 14 not-applicable, 0
complete out of 495; this is audit coverage, not an implementation percentage.

Closed the matrix's remaining `not-audited` source rows after inspecting their
full C# bodies and target equivalents. Eight EF `GetKeys` helpers are covered by
matching Prisma composite primary keys; `ContractStatus.SetStatusId`, the
unused `ExistingUserException`, and the empty setting provider have no
standalone runtime behavior. The Identity tenant helper is represented by
direct `TenantId` writes in Nest user flows. Generic ticket type/section CRUD
and ABP module registrations are mapped to their Nest services, but remain
partial for API/runtime parity. Regenerated inventory: 470 partial, 25
not-applicable, 0 not-audited, 0 complete. Every source inventory row is now
examined; fully certified parity is still zero because caller/UI/runtime checks
remain open across partial rows.

Answer Templates Figma follow-up (5 December): retrieved NEW `461:14497`
design context/screenshot and corrected the live table to use the single pencil
column shown in Figma. Preserved the old permission-gated delete operation as a
row action on hover/focus/touch. The Summernote toolbar order and safe inline
text-color handling now match legacy behavior. Frontend typecheck, targeted
ESLint, 91/91 frontend tests and production build pass. Browser screenshot
comparison could not be completed because computer use stopped before
navigation after failing to confidently identify Chrome's current URL. Modal
geometry, exact old modal error response, and duplicate invocation behavior in
the old delete helper remain open. The matrix remains an audit inventory and
must not be read as a functional completion percentage.

Answer-template DELETE follow-up (5 December): compared the legacy
`CrudAppService.DeleteAsync` delegation with ABP 8.0.4 `EfCoreRepository.DeleteAsync(id)`,
which returns normally when the ID is absent. Nest previously returned 404 for
the same case. It now removes metadata and the template with `deleteMany` inside
one transaction and returns success for both first and repeated DELETE requests.
Disposable PostgreSQL HTTP regression covers the second request while retaining
the `AnswerTemplate.Delete` grant. The full runner passed 110/110 unit and 50/50
HTTP/PostgreSQL integration tests, including fresh Prisma deployment; backend
typecheck and targeted Prettier checks passed. Repository-wide `format:check`
still reports five pre-existing files outside this change. The old host helper's
second delegate invocation has not been reproduced inside the ABP runtime.

Phone confirmation state parity: the legacy `CustomerUserProfilesAppService.UpdateAsync`
calls `IdentityUser.SetPhoneNumber(phone, false)` for every profile update, so
`AbpUsers.PhoneNumberConfirmed` becomes false even when the phone is unchanged.
Both Nest mappings of this operation now clear the flag. The disposable
PostgreSQL integration suite sets the flag true before each update and verifies
it is false afterward. The local C# Account/Identity contracts expose no
phone-code send/confirm operation, and the default
`RequireConfirmedPhoneNumber` policy is false; no SMS workflow was invented.
Official ABP v8.0.4 source: `AccountAppService` only provides registration and
password-reset methods, while `IdentityUserAppService` changes phone through
`SetPhoneNumberAsync` and exposes no phone confirmation endpoint.
Backend verification: 104/104 unit tests and 48/48 PostgreSQL integration tests.

Admin ticket list Figma follow-up: retrieved design context/screenshot for NEW
`194:16368`. The ticket table now shows the same local status SVGs as the ticket
detail page, and the two toolbar sort buttons absent from Figma were removed;
header sorting remains available. The list audit and generated matrix record the
visual evidence. Frontend unit suite passed 92/92, TypeScript and targeted
ESLint passed, and the production build includes `/tickets`. Authenticated
browser screenshot comparison remains open.

Employee ticket list Figma follow-up: retrieved NEW `194:16708`. The employee
route now has its own four tabs and single-column layout. Its active tab filters
the signed-in specialist's assigned tickets and excludes `Answered`, matching
`GetMyTicketStatusByResponsibleIdAsync`; the closed tab selects `Answered`, and
the favorite tab uses the specialist's personal favorites. Added the validated
`statusGroup=active|closed` list query to Nest and PostgreSQL integration checks
for both branches and invalid values. Demo browser walkthrough verified all four
tabs and exposed table overflow; desktop CSS now fits all eight columns within
the panel while mobile keeps horizontal scrolling. Exact Figma-sized viewport
and authenticated live click-through remain open.

Ticket list follow-up (5 December): the status column now uses the same exported
NEW Figma SVGs as the detail page. Demo workload recency is anchored to the
fixture's latest ticket date, so historical static fixtures still exercise the
legacy 30-day activity-count rule. At the demo administrator route, browser
accessibility inspection confirmed seven ticket tabs, 16 assigned tickets,
specialist workload counts (including 11 for Morozov), and the list structure;
the employee route showed its four tabs and one active ticket for the selected
specialist. The toolbar's absent sort buttons remain removed and the table gets
a desktop fit rule while mobile retains horizontal scrolling. Frontend tests
passed 93/93, typecheck, targeted ESLint, and production build passed. A later
visual comparison used the actual NEW frame size 1920×946 and corrected the
ticket tab height, table column ratios, toolbar sizing, panel height, and demo
sidebar to match the Figma geometry. The screenshot confirms the panel at
`x=239,y=203,1438×682`, tabs at `x=264,y=303,164×35`, and the sidebar footer at
`y=626` / `y=697`. The demo fixture still has 7 new tickets instead of Figma's
13, so its rows, pagination and specialist counts are not data-parity evidence.
The screenshot used demo mode; authenticated live-data browser verification
remains open. Frontend tests 93/93, typecheck, targeted ESLint, and production
build passed after these changes.

## 5 December 2026 — customer directory NEW Figma follow-up

Reconciled NEW Figma `370:934` with the legacy `Customers/Index.cshtml` and
`Index.js`. Both lists have the same five visible fields: status, customer
name, region, service package, and responsible manager. The Nest list now uses
the legacy `shortName` as the linked label, removes the non-legacy actions
column, and keeps host-only client deletion in the existing customer editor.
The legacy `Мои клиенты` action is retained inside the filter panel so its
`CurrentUser.Id` manager filter remains reachable without changing the Figma
toolbar. Demo mode now renders the same five-column table and provides local
search/filtering, paging, and CSV export instead of the previous unrelated
contact/INN/creation-date table.

This remains a partial parity item: the Figma-sized demo browser screenshot is
now compared, but authenticated live-data behavior has not been walked through;
the demo has eleven synthetic fixture rows versus Figma's 3,215 customers, so
counts, packages, pagination, and actual data are not evidence of production parity.
The region/service-package filters are supported by the Nest route as a
Figma-derived extension; the old `SearchParams` omitted them. Customer
directory query tests passed as part of the 93/93 frontend suite. TypeScript,
targeted ESLint, production build, and `git diff --check` passed after the view
changes. The retrieved Figma frame is 1920×861 with a 1650 px content panel, an
82 px toolbar, and a 1598 px table; the five column widths are 105/620/244/346/
283 px. Browser comparison at 1920×861 now confirms the customer panel at
`x=240,y=203,1650×615`, the table at `x=265,y=285,1598` wide, ten 37 px rows
starting at `y=322`, and pagination at `x=1719,y=722`. The initial screenshot
had an oversized panel/table, 43 px package rows, and only five visible entries;
CSS and demo fixtures were corrected. A local search smoke test returned the
matching synthetic row, and clearing search restored ten rows. Main geometry
matches the Figma reference, but this is not authenticated production-data or
pixel-by-pixel evidence; live walkthrough and data parity remain open.

## 5 декабря 2026 — initial contact validation parity

The full-page customer creation editor now requires the same initial contact
fields as legacy `CreateCustomer`: full name, job post, email, login, and
password. Nest rejects an absent contact, blank job post, and email matching the
password before creating the tenant; phone and birthday stay optional. The
separate compact `CreateCustomerModal` remains a distinct UI gap. Integration
coverage now verifies rejected requests leave no tenant behind and that a valid
contact creates its Identity user/profile. Backend unit tests passed 104/104 and
PostgreSQL HTTP integration passed 48/48; frontend typecheck and targeted ESLint
passed. Matrix rows remain `partial` pending compact-modal and Figma/browser
review; status totals remain 470 `partial`, 25 `not-applicable`, and 0 `complete`.

## 5 декабря 2026 — customer display name edit parity

The legacy `EditCustomerModal` exposes `TenantProfile.DisplayName` separately
from short and long names. The customer edit-form API now returns it, accepts an
optional update, and the edit page renders a required control; create mode keeps
the legacy default of `DisplayName = ShortName`. PostgreSQL integration verifies
existing display-name load, update persistence, read-after-write, and the create
default. Backend unit suite passed 104/104, PostgreSQL HTTP integration passed
48/48, frontend typecheck and targeted ESLint passed. Matrix entries remain
`partial` for the other legacy modal fields and Figma/browser interaction review.

## 5 декабря 2026 — contract email validation parity

The old `EditCustomerModal` treats organization contract email as a plain string:
its model has no `EmailAddress` annotation and the generated control is text.
Removed the added email-format restriction from the editor API and switched the
field back to text. PostgreSQL integration updates the field to a non-email
string and confirms exact persistence. Backend unit suite passed 104/104,
PostgreSQL HTTP integration passed 48/48; frontend typecheck and targeted ESLint
passed. The customer edit modal remains partial for remaining fields and visual
review.

## 5 декабря 2026 — legacy compact customer creation

Added `POST /customers/compact-modal` for the old `CreateCustomerModal` server
contract. It uses the legacy permission pair `CustomerManagement.Create` and
`EmployeeManagement.Create`, sets login equal to admin email, leaves the profile
name/job blank, rejects identical email/password, and returns HTTP 204. Tenant,
profile, localized contract statuses, user, client role and grants, security log
and `tenant.created` job commit in one transaction. PostgreSQL integration checks
all of those effects and validation rollback. Backend suite passed 104/104 unit
and 49/49 HTTP integration tests; frontend typecheck passed. The compact modal's
visual frame/entry point is not confirmed in NEW Figma and remains open.

Legacy compact-modal follow-up: matched Identity `Name`/`Surname` nulls versus
empty CustomerUserProfile name strings, added required nonempty `DisplayName` and
password DTO checks, and preserved the legacy `EncryptedPassword` property when
encryption is configured. Integration uses the configured test cipher to decrypt
and compare the stored password. Final backend run: 104/104 unit and 49/49
PostgreSQL HTTP integration tests passed.

## 5 декабря 2026 — журнал событий клиента по NEW Figma

Сверен NEW Figma frame `433:15545`: вместо таблицы журнал показывает события,
сгруппированные по московским календарным дням, с раскрытием групп, временем,
именем автора и ссылкой на номер заявки. В карточке клиента подключена эта
лента: события сортируются внутри дня по убыванию времени, ссылки из legacy DTO
переводятся на новый маршрут заявки, группы сворачиваются, пустое состояние и
постраничная навигация сохранены. Добавлены адаптивные стили строк и заголовков
групп; браузерное сравнение с Figma ещё требуется.

Проверки: frontend test suite 98/98, TypeScript typecheck, targeted ESLint и
`git diff --check` прошли. Модель отдельно проверяет границы московского дня,
порядок событий, подписи сегодня/вчера и отображение времени. Строка
`GetCustomerEventsAsync` остаётся `partial`, поскольку runtime/browser walkthrough
и точное визуальное совпадение ещё не проверены.

## 5 декабря 2026 — HTTP integration для BK News

Добавлен authenticated PostgreSQL HTTP сценарий для `GET /bk-content/news`.
Mock provider проверяет API key, `includeFields`, `published`, страницу и размер,
а HTTP ответ сверяется по полному legacy DTO: заголовок, URL, краткое описание,
полная обложка, назначения и дата. Тот же сценарий подтверждает 401 без сессии.
Полный прогон `backend/tools/test-local.ps1 -Port 55457`: unit 104/104 и HTTP
integration 49/49 прошли. Это закрывает HTTP route coverage для News; parity с
реальным `bk.kv34.ru`, provider error/status семантика и неиспользуемый старым UI
BK-контракт остаются открытыми.

## 5 декабря 2026 — отзыв OIDC grants при смене пароля

Сброс пароля клиентского профиля выполнялся отдельным путём и отзывал только
локальные и legacy Next-сессии. Теперь в той же PostgreSQL-транзакции удаляются
OIDC `Grant` аккаунта, привязанные по `grantId` access/refresh tokens и его
provider `Session`. Общий `AuthService` использует это при смене, восстановлении
и административном сбросе пароля, а также при штатной блокировке host identity;
profile-active compatibility action сохраняет прежнюю политику, не отзывающую
локальные и OIDC provider sessions. Добавлен индекс JSON account ID и обновлена ожидаемая цепочка
migrations.

Интеграция создаёт grant, AccessToken, RefreshToken и Session сбрасываемого
аккаунта плюс чужой grant; после HTTP reset первая четвёрка отсутствует, чужой
grant сохранён. `backend/tools/test-local.ps1 -Port 55457`: unit 104/104 и
PostgreSQL HTTP integration 49/49; backend typecheck и Prettier трёх изменённых
TypeScript-файлов прошли. Самоподписанный resource JWT нельзя отозвать выборочно
до истечения его TTL 1 час, если потребитель не проверяет revocation; реальные
клиентские logout/revoke journeys ещё требуют отдельного walkthrough.

Follow-up verification: административная блокировка host identity теперь тоже
проверена на provider state в PostgreSQL HTTP integration. Сценарий создаёт
Grant, связанные AccessToken/RefreshToken, provider Session и отдельный grant
чужого аккаунта; после блокировки первые четыре записи удалены, чужой grant
сохранён. Повторный полный `backend/tools/test-local.ps1 -Port 55457` прошёл:
104/104 unit, 49/49 HTTP integration, все Prisma migrations включая индекс
accountId применились на свежей базе; временный PostgreSQL остановлен скриптом.

## 5 декабря 2026 — OIDC UserInfo claims parity

Authorization Code + S256 PKCE integration теперь запрашивает все legacy
identity scopes и проверяет UserInfo по Identity fixture: `sub`,
`preferred_username`, `name`, `given_name`, `family_name`, email/email_verified,
phone_number/phone_number_verified и роль `admin`. Fixture временно записывает
подтверждённые email/phone и непустую фамилию; `TestContext.after` возвращает
исходные Identity значения даже при падении assertion. Это подтверждает claim
mapping на durable PostgreSQL flow;
claims-поведение реальных production clients и verification endpoint всё ещё
нужно сверить отдельно.

Повторный `backend/tools/test-local.ps1 -Port 55457` после добавления assertions
прошёл: 104/104 unit, 49/49 HTTP integration; fresh-schema migration/deploy
проверки прошли, временный PostgreSQL остановлен скриптом.

OIDC protocol follow-up: настройки `oidc-provider` по умолчанию выключали
Introspection и Revocation, хотя старый seeder выдаёт auth-code клиентам права на
оба endpoint. Nest provider теперь включает обе возможности. Тот же PostgreSQL
flow подтверждает `active=true` и subject через introspection, отзывает opaque
access token и затем получает `active=false` и HTTP 401 от UserInfo. Первый
эксперимент до включения feature получил 404 и обнаружил этот runtime gap;
после исправления полный прогон снова зелёный: 104/104 unit, 49/49 integration.

RP-initiated logout теперь проходит для confidential `Server_Web`: authorization
code принимается только на зарегистрированный HTTPS `/signin-oidc`, token
endpoint требует client secret, GET logout выдаёт XSRF confirmation, POST
завершает сессию и возвращает `state` на зарегистрированный
`/signout-callback-oidc`. PostgreSQL подтверждает удаление provider Session.
Локальная фикстура использует `https://web-client.test`, не открывая внешний
доступ. Полный disposable suite: 104/104 unit, 49/49 integration; миграции и
fresh-schema deploy прошли.

## 5 декабря 2026 — визуальная модалка рейтинга пользователя

Сверен NEW Figma node `419:16303`: модалка 330×267 px, фирменные серые звёзды,
крестик и ручка изменения размера подключены из локальных SVG в
`frontend/public/design/new/`. В `customer-user-page.tsx` звёзды работают как
доступная radio group с клавиатурной навигацией; отправка и backend-контракт не
менялись. Проверки: `npm run typecheck`, целевой ESLint, `npm test` (99/99),
`npm run build` — успешно. Осталось браузерное сравнение с Figma; поэтому строка
матрицы паритета остаётся частичной, а не объявляется закрытой.

## 5 декабря 2026 — CustomerUserProfilesAppService.UpdateAsync

Повторно сверил C# `DetailsEmployee` page handler и
`CustomerUserProfilesAppService.UpdateAsync`: страница требует только входа,
а сервис обновляет профиль по глобальному ID с отключённым IMultiTenant-фильтром;
отдельный `EmployeeManagement.Edit` и tenant-scope в исходном сценарии отсутствуют.
Nest оставляет этот legacy контракт; новое ограничение на edit grant/route tenant
было бы расхождением и было отменено после проверки исходника. PostgreSQL
integration уже проверяет cross-tenant обновление и связанные поля. Попутно
обновлён устаревший OIDC тест страницы входа: он проверяет фактический заголовок
`Вход — ИПС Консалтинг`. `backend/tools/test-local.ps1 -Port 55643` прошёл:
104/104 unit и 49/49 HTTP integration.

## 5 декабря 2026 — Figma: неактивный договор при создании заявки

Для NEW node `158:13376` выровнено окно предупреждения: фирменные bell/close
SVG, 735×491 px, центр по области портала справа от сайдбара, mobile offset off.
Ссылка ведёт в рабочее продление договора с поддержкой файлов через Nest.
Typecheck, frontend suite 100/100 и production build прошли; браузерный снимок
для pixel comparison ещё не сделан. Отдельно проверено, что старый
`ComposeModal` — не вызываемый no-op макет с alert и не имеет живых callers;
его пустой handler теперь помечен `not-applicable`, а NEW экран проверяется
отдельно по Figma node.

## 5 декабря 2026 — Strapi-публикации клиентского кабинета

Сверил старый `news.js` с текущей главной клиента: исходный сценарий загружает
по пять статей и новостей с `page=0&take=5`, затем открывает slug на внешних
страницах BK. Новый клиентский mapper терял slug, внутренние карточки не
соответствовали источнику. Каталог при этом должен сохранять настроенный
`/api/library` authenticated handoff в live-режиме.
Теперь slug сохраняется, ссылки статей и новостей ведут на legacy BK URL,
каталог использует существующий защищённый redirect (прямая ссылка только в
demo), а запросы используют исходные размер и номер страницы. Проверки: frontend
typecheck, целевой ESLint и repository test;
Figma/browser и live Strapi сравнения остаются открытыми.

## 5 декабря 2026 — избранные заявки по NEW Figma

Сверены design context и screenshots `209:1733` (администратор) и `215:14378`
(сотрудник). В обоих избранных списках Figma вместо метки и типа показывает
`TicketListItemDto.Subject` под заголовком «Название»; остальные шесть колонок
совпадают, employee view не содержит workload sidebar. Добавлены отдельная
семиколоночная схема, сортировка по теме, per-view column preferences и CSS
ширины по Figma; Nest DTO уже отдавал Subject. Для demo `/employee/tickets`
исправлено принудительное скрытие workload rail независимо от выбранной demo
сессии. При 1920×946 локальная таблица имеет колонки в целевом порядке и ширины
в пределах примерно 1% от Figma; оба browser screenshots проверены при
1920×946, и employee экран остаётся без workload rail. Полный frontend suite —
107/107, typecheck и production build прошли. Содержимое fixture отличается от
макета; authenticated live-data и точный pixel-diff остаются открытыми.

## 5 декабря 2026 — вкладка статистики клиента

Экран статистики клиента перестроен из трёх карточек в табличную компоновку по
legacy Razor и Figma: месяц, ограничения, типы и разделы; добавлены выбор
диапазона дат, пустое состояние и прокрутка таблицы. Фильтр периода применяется
к отображаемым месяцам на клиенте, исходный Nest API сохранён без изменений:
он, как и legacy `GetStatisticsAsync`, возвращает январь 2023 — текущий месяц.
Excel по-прежнему формируется серверным отчётом по этому полному периоду, как
старый метод после переопределения диапазона. Проверки после правки: frontend
typecheck и полный набор тестов 107/107 прошли. Снимок приложения при совпадающем
Figma viewport и сравнение наполненного XLSX ещё не сделаны; пункт остаётся
частичным.

## 5 декабря 2026 — вкладка статистики клиента: demo-маршрут и интерактивность

Локальная браузерная сверка выявила, что `/customers/:id` в demo-режиме
рендерил отдельную статическую страницу с неработающими вкладками. Перевёл её
на те же профильные вкладки и общий компонент статистики, что используют live
экраны. В demo статистика агрегирует только заявки выбранного клиента из
демо-фикстур; фикстуры ограничений отсутствуют, поэтому лимиты не подменяются
выдуманными числами. Фильтр периода проверен в браузере: выбор октября 2026
скрывает сентябрьскую запись, возврат к декабрю 2024 восстанавливает её.
Таблица сгруппирована по годам, счётчики оформлены как в Figma, область списка
имеет прокрутку. Frontend typecheck и suite прошли (107/107); production build
прошёл до финальной стилизации счётчиков, повторный build требуется. Визуальный
снимок проверен в доступном локальном viewport; точный pixel diff при 1920×946,
live-данные и сравнение наполненного XLSX ещё не выполнены, поэтому пункты
остаются частичными.

## 5 декабря 2026 — таблица пользователей клиента

Повторно сверены NEW Figma `398:13640`, `CustomerDetailTables.js`, DTO
`CustomerUserProfileDto` и текущий Nest list. Таблица приведена к шести
колонкам и относительным ширинам макета; статусные символы заменены на
исходные 16×16 Figma SVG, а список размеров страницы — на legacy набор
10/25/50/75/100. Условное действие удаления убрано из строки: его нет ни в
старой таблице, ни в Figma; permission-gated удаление остаётся на странице
профиля пользователя. Обнаружен незакрытый источник данных: Figma показывает
«Направление деятельности», но legacy DTO этого поля не содержит и старый
табличный renderer его не выводит (только sorting alias `shortName` сортирует
по `TenantProfile.ShortName`). Не подставляю туда название компании.
Для профиля пользователя (`407:15032`) переставлены действия согласно макету:
заявка, редактирование, удаление, событие, блокировка, оценка. После изменений
typecheck прошёл, frontend suite — 107/107, production build завершился; `git
diff --check` не нашёл ошибок форматирования. Demo-браузер подтвердил работу
вкладки, но в выбранном демо-клиенте нет пользователей, поэтому заполненную
таблицу и пиксельный паритет в браузере проверить не удалось. Пункты остаются
`partial` до источника направления деятельности, live-данных и viewport review.

## 5 декабря 2026 — создание пользователя клиента по NEW Figma

Figma `419:16112` и legacy `CreateEmployeeModal` выявили, что новый экран
отправлял форму в общий `POST /users` под `AbpIdentity.Users.Create`, хотя
старый сценарий вызывает `CreateWithIdentityUserAsync` под
`EmployeeManagement.Create`. Переключил страницу на `POST /customers/:id/users`
и ту же permission-проверку, чтобы сохранялись клиентская роль, email-проекция
профиля и зашифрованный legacy-пароль в одной транзакции. Форма теперь следует
Figma-порядку: клиент, ФИО, должность, телефон, E-mail, дата рождения, логин,
временный пароль; поле ФИО использует существующий literal-space parser,
телефон и день рождения необязательны, как в старом модальном окне. Страну,
город, адрес и примечание оставил только в режиме редактирования, где они есть
в legacy update model. Добавил PostgreSQL integration case для создания без
телефона и даты рождения, включая проверку null в профиле и Identity, и UI
contract test на endpoint, права, FIO split, порядок и optional fields.
Проверки прошли: frontend typecheck, frontend suite 108/108 и production build;
backend test-local — 106/106 unit и 49/49 PostgreSQL integration. Созданный
временный профиль удаляется в конце сценария, чтобы не менять ожидания соседних
проверок. Заполненное browser/Figma сравнение формы остаётся открытым; детали
Identity password policy и серверный минимум проверены в следующем аудите.

## 5 декабря 2026 — серверная валидация временного пароля клиента

Повторно сверил `CreateEmployeeModal` с `ServerWebModule`: Razor view model
отклоняет пароль короче 10 символов, но global Identity settings специально
ставят `RequiredLength=1`, сохраняют `RequireLowercase=true` и отключают
обязательные цифру, uppercase и non-alphanumeric. Новый Nest endpoint ранее
принимал 8-символьный пароль, то есть слабее самой старой формы. В customer
create DTO поднял минимум до 10 и убрал отдельный лимит 1024, отсутствовавший
на legacy view model; общий `POST /users` и его контракт не менял. Интеграция
проверяет отказ на 9 символах и создание с 10-символьным `lowercase1`, чтобы
зафиксировать отсутствие новых требований к классам символов. Целевой frontend
UI contract test прошёл 1/1, backend typecheck и полный disposable
`test-local.ps1 -Port 55561` прошли (106/106 unit, 49/49 HTTP integration).
Визуальная браузерная сверка ещё открыта: Windows browser controller не смог
надёжно определить URL окна Chrome.

## 5 декабря 2026 — порядок полей формы пользователя клиента по Figma

Получил свежий screenshot и high-fidelity design context NEW узла `419:16112`.
Скриншот показал, что прежняя реализация ставила временный пароль сразу после
клиента, хотя макет располагает его последним после логина. Переставил пароль
в конец формы и обновил UI contract test, чтобы фиксировать полный порядок:
клиент, ФИО, должность, телефон, E-mail, дата рождения, логин, временный пароль.
Проверка локального браузера на том же viewport остаётся открытой. Figma
показывает кнопку добавления телефона, поэтому целевой UI расширен динамическими
полями; это новая Figma-функция, поскольку legacy профиль хранил один номер.

Продолжение browser check: Figma screenshot загружен из узла `419:16112` и
показал визуально неверное место временного пароля; порядок в коде исправлен.
Локальный маршрут `http://127.0.0.1:3030/customers/volga/users/new` открылся,
но показал `Требуется вход` вместо формы. Аутентифицированную браузерную сессию
не обходил; pixel comparison на локальном рендере поэтому не выполнен. После
перестановки пройдены полный frontend suite (108/108), production build,
отдельный typecheck и targeted ESLint (0 ошибок, 2 `<img>` предупреждения).

## 5 декабря 2026 — динамические телефоны пользователя клиента

Реализован показанный на Figma `419:16112` контрол добавления/удаления
телефонов в создании и редактировании пользователя клиента. Список отправляется
и читается целиком; первый номер остаётся в `AbpUsers.PhoneNumber` для старых
клиентов, дополнительные значения хранятся упорядоченно в
`CustomerUserProfiles.ExtraProperties.PhoneNumbers`. Существующие профили без
этого свойства читаются через старое поле. Другие `ExtraProperties`, включая
`EncryptedPassword`, сохраняются. Старый клиент при обновлении профиля очищает
расширенный список, даже если запрос не содержит `phoneNumber`: это исключает
устаревшие значения и сохраняет legacy replacement semantics. Это расширение
Figma; старый KV.Server хранил один телефон.

Добавлены UI-контрактные проверки динамических строк и PostgreSQL HTTP проверки
create/read/update, Identity projection, сброса `PhoneNumberConfirmed`, очистки
расширения при старом одиночном PUT с номером и без него, и сохранения
зашифрованного пароля.
Проверки: frontend typecheck, backend typecheck; frontend suite 108/108; полный
backend runner 106/106 unit и 49/49 HTTP integration, включая применение всех
Prisma миграций на чистой базе. Матрица остаётся `partial`: локальный маршрут
формы по-прежнему за авторизацией, поэтому authenticated browser walkthrough и
визуальное сравнение Figma ещё не выполнены.

## 5 декабря 2026 — адрес email MFA для технических Identity-аккаунтов

Проверил customer-user логин, у которого `AbpUsers.Email` имеет технический
адрес `login@kv.system`, а настоящий email находится в `CustomerUserProfile`.
Email MFA и подтверждение адреса используют только подтверждённый контактный
email профиля; OTP никогда не помещается в outbox для технического Identity
адреса. Добавил отдельную PostgreSQL integration assertion для отсутствия
такого сообщения. Полный backend runner прошёл: 106/106 unit и 49/49 HTTP
integration; поведение уже реализовано, теперь защищено отрицательной
регрессией. Production SMTP credentials и доставка остаются операционным
пунктом.

## 5 декабря 2026 — атомарность ответа и уведомления владельцу заявки

Для `POST /tickets/:id/reply` добавлен fault-injection в PostgreSQL: тестовый
trigger принудительно отклоняет запись уведомления уже после формирования
TicketHistory. API возвращает 500, а транзакция не оставляет ни историю ответа,
ни уведомление. Временная тестовая заявка удаляется после проверки. Это закрывает
ранее отмеченный B01 пробел проверки rollback; поведение в коде уже было
транзакционным. Полный backend runner прошёл: 106/106 unit и 49/49 HTTP
integration, включая fresh-schema Prisma deploy.

## 5 декабря 2026 — календарь клиента: создание и отметка личных событий

Figma NEW `114:13599` показывает кнопку «Создать событие» и счётчик календарных,
рабочих и праздничных дней над списком выбранной даты. На `/client/calendar`
добавлены date picker и форма по legacy `CreateEventVM` (заголовок, описание,
дата); grid и шапка событий переставлены по макету. `POST /portal/events`
требует текущую клиентскую сессию и существующий профиль, сам назначает tenant,
автора и `EventType=None`, сохраняет `completed=false` в `ExtraProperties`.
Обновление completion не требует глобального `Calendar.Edit`, но сервер
проверяет `CreatorId` и tenant у конкретного события. Проверка сначала поймала
ошибочное предположение о `CustomerUserProfiles.IsDeleted`; у этой таблицы
такого столбца нет, фильтр удалён, после чего запрос прошёл PostgreSQL.

Проверки: frontend typecheck; `tests/client-portal.test.mjs` — 17/17; backend
unit — 110/110; полный `backend/tools/test-local.ps1 -Port 55708` — 50/50
HTTP/PostgreSQL integration, включая создание, tenant/creator scope и отметку
completion. Пиксельное сравнение authenticated browser, responsive и пустые/
ошибочные состояния календаря остаются открытыми.

## 5 декабря 2026 — OIDC device verification endpoint

Сверил legacy `ServerWebModule`: production host явно включает
`EnableVerificationEndpointPassthrough`. Nest OIDC provider раньше не
объявлял device authorization endpoint и не имел страницы ввода кода. Добавлены
`POST /connect/device`, `GET/POST /connect/verify`, русские страницы ввода,
подтверждения и завершения, no-store и строгие CSP заголовки. Discovery
публикует `/connect/device`; Swagger client по-прежнему не получает
`device_code` grant без явной регистрации. При этом ни один из трёх клиентов,
создаваемых legacy seeder, не запрашивает device grant, поэтому полный
RFC 8628 flow для реально зарегистрированного клиента не подтверждён.

`backend npm test` прошёл 110/110, в том числе discovery, verify form,
заголовки и отказ старому Swagger-клиенту с незарегистрированным grant.
`backend npm run typecheck` и targeted Prettier прошли. Полный RFC 8628
round-trip для явно зарегистрированного клиента и миграция динамических
OpenIddict applications остаются открытыми; user-code endpoint теперь
реализован, но OIDC-паритет в целом остаётся частичным.

## 5 декабря 2026 — OIDC device flow и явный реестр клиентов

Завершён локальный RFC 8628 HTTP round-trip для клиента из
`OIDC_ADDITIONAL_CLIENTS_JSON`: устройство получает `device_code` и `user_code`,
пользователь вводит код, входит, подтверждает доступ, после чего клиент
обменивает device code на access token. Discovery и страницы подтверждения
проверены; legacy `Server_Swagger` по-прежнему не получает незаявленный device
grant. Дополнительный реестр проверяет JSON, уникальность client ID и явный
список поддержанных grant types. Runtime-документация описывает конфигурацию,
обязательные redirect URI, хранение/ротацию секретов и отсутствие автоматического
импорта `OpenIddictApplications`.

Первый запуск поймал отсутствующий обязательный `redirect_uris` в тестовом
клиенте; поле добавлено, повторный OIDC test прошёл. Полный backend unit suite:
110/110. Остались PostgreSQL HTTP integration после изменения конфигурации,
проверка конфигурации против реального списка legacy applications/секретов и
внешних OIDC клиентов. Глобальный перенос остаётся незавершённым: матрица всё
ещё учитывает частичные строки и открытые production/browser проверки.

## 5 декабря 2026 — preview rich-text в таблице шаблонов ответов

Получен design context и screenshot списка Figma `461:14497` по верному file key
из `docs/figma-inventory.md`. Исправление прошлого обращения: прежний отказ
Figma был вызван опечаткой в file key, а не правами аккаунта.

Старая `AnswerTemplate.Description` хранится как rich HTML, а Figma-строка
показывает читаемый текст. В `/answer-templates` таблица раньше передавала HTML
строку в React text и могла показывать теги. Добавлен безопасный preview: удаляет
теги, comments и script/style blocks, декодирует стандартные и числовые entities;
React продолжает экранировать итоговый текст. Title tooltip использует тот же
preview. Иконки Excel и фильтра выровнены с 16×16 SVG canvas из Figma.

`frontend/tests/answer-template-preview.test.mjs` покрывает inline/block rich text,
entities и executable blocks. Проверки: frontend suite 113/113, frontend
TypeScript typecheck, проверка наличия локальных SVG и их исходных размеров.
Browser screenshot comparison и состояния модального окна остаются открытыми.

## 5 декабря 2026 — tenant.created: проверка legacy error semantics

Сверил целевой handler с исходным
`TenantCreatedDistributedEventHandler.HandleEventAsync`: C# ловит любое
исключение при создании `TenantProfile`, пишет в лог и возвращается, поэтому
событие подтверждается; оно не повторяется после такой ошибки. Сохранил это
поведение в `applyTenantEvent` и добавил disposable PostgreSQL fault injection:
ошибка INSERT откатывается до savepoint, NextInboxMessages фиксирует ack, а
повторный `messageId` становится дублем без профиля. Ранее изменённая логика,
которая должна была бы повторить transient DB error, отменена как несовместимая
с legacy handler. Повреждённый PostgreSQL text (`NUL`) остаётся в той же ветке.

Существующий `tenant.deleted` integration отдельно проверяет обратное поведение:
FK failure пробрасывается, вся inbox-транзакция откатывается, повтор после очистки
зависимой заявки успешно удаляет профиль. Проверки: `database/tools/verify-backend.ps1`
с PostgreSQL 18 — 93/93 frontend backend-integration tests; typecheck ранее
прошёл для изменённого TypeScript. Живая RabbitMQ-повторная доставка после
ошибки не запускалась; staging подтверждает только успешные события.

## 5 декабря 2026 — восстановление NextJobs после истечения lease

Disposable PostgreSQL integration теперь моделирует состояние NextJobs после
остановки процесса: незавершённая задача доступна, но имеет действующий
`LockedUntil`; `runJob()` не получает её и не увеличивает Attempts. После
истечения lease два параллельных `runJob()` дают ровно одного владельца,
задача завершается с Attempts=1, а очищенный lease не позволяет повторно
подхватить completed row. Проверено вместе с прежними retry/backoff тестами для
story и avatar S3 cleanup. `database/tools/verify-backend.ps1` на PostgreSQL 18:
94/94 backend integration; runtime migrations 004–006 применены к одноразовой
базе. Остались принудительное завершение отдельного процесса сразу после
внешнего эффекта, повтор RabbitMQ на live broker и восстановление production
очереди.

## 5 декабря 2026 — повтор NextJobs после S3 side effect и сбоя фиксации

Добавлена fault-injection проверка, где S3 DELETE успешно удаляет объект, но
запись `CompletedAt` в PostgreSQL отклоняется. Worker освобождает lease,
сохраняет ошибку и откладывает job; после доступности job повторно запускается,
идемпотентно удаляет уже отсутствующий объект и фиксирует завершение с
Attempts=2. Инъекция ограничена disposable PostgreSQL-тестом и очищается даже
при падении assertion.

Первый вариант теста возвращал S3 HTTP 500 и ошибочно ожидал retry NextJobs;
AWS SDK сам повторил DELETE, после чего worker штатно закрыл job. Тест заменён
на отказ записи завершения, который точно задаёт нужную границу между внешним
эффектом и фиксацией результата. `database/tools/verify-backend.ps1` с PostgreSQL
18 прошёл: runtime migrations 004–006 и 96/96 backend integration tests. Второй
сценарий моделирует остановленный процесс после успешного S3 DELETE: незавершённая
job остаётся под действующим lease, другой worker её не забирает, а после
истечения lease повторно выполняет идемпотентное удаление и фиксирует завершение.
Состояние очереди и внешний эффект проверены на disposable PostgreSQL/S3 stub;
принудительное завершение отдельного OS-процесса и live RabbitMQ failure replay
остаются открытыми.

## 5 декабря 2026 — фильтр периода статистики клиента

Сверил NEW Figma `398:14184` с активным маршрутом `/customers/:id/statistics`.
Nest уже отдаёт помесячные секции, типы и ограничения за январь 2023 — текущий
месяц; экран фильтрует данные включительно по календарным месяцам и группирует
их по году. Добавил отдельную модель фильтра и frontend-регрессии для обеих
границ месяца, очистки любой даты, некорректной даты и обратного диапазона.
Удалил неиспользуемую Next-ветку со старым несогласованным ответом
`{constraints, tickets}`, чтобы для статистики оставался один очевидный путь.

Проверки: frontend suite 117/117, typecheck, targeted ESLint и `git diff --check`
прошли. Макетные/браузерные состояния при точном Figma viewport, live-данные,
диапазон по границам месяца и полная сверка Excel-выгрузки остаются частью
открытого аудита.

## 5 декабря 2026 — legacy public-avatar lookup scope

Повторно прочитал исходный `ContentFileController.GetPublicAvatarImage` и
`EmployeeProfileAppService.GetEmployeeByIdAsync`: `EmployeeProfile` не реализует
`IMultiTenant`, поэтому service lookup по responsibleId глобальный; при этом
проверяется `EmployeeProfileManagement.Get`. S3 остаётся в текущем tenant scope
запроса. Убрал ошибочное ограничение профиля текущим tenant и исключение по
soft-deleted Identity account. Nest теперь ищет профиль глобально, а объект
читает по caller tenant и avatar ID. Отсутствующий профиль и null/missing blob
в legacy дают 500 из-за null dereference / `File(null, image/jpeg)`; эти ответы
сохранены.

Disposable PostgreSQL/S3 integration покрывает tenant-профиль, host-профиль с
совпадающим объектом в tenant bucket, permission 403, отсутствие профиля и
аватара. Выполнены backend unit/integration runner и Prisma deploy на чистую
схему после коррекции; live S3 не проверялся.
## 5 декабря 2026 — ограничение пароля администратора тенанта

В `KV.Server.Web/Pages/Tenants/CreateModal.cshtml.cs` у поля
`AdminPassword` задан `[MaxLength(128)]`. Перенёс ту же границу в Nest
`TenantProfileProvisionDto` и новое поле `/tenants`; прежний предел 1024
принимал ввод, который старый экран отклонял. HTTP integration теперь отправляет
129 символов и проверяет 400 до создания Tenant, TenantProfile или admin
Identity. Полный `backend/tools/test-local.ps1 -Port 55839` завершился: 110/110 unit, 50/50 HTTP integration и Prisma deploy на чистую схему; новый 129-character regression прошёл. Backend typecheck прошёл.
## 5 декабря 2026 — таблица профилей тенантов

Сверил `Tenants/Index.js` со страницей `/tenants`: колонка действий раньше
стояла после полей, а legacy-таблица ставит её первой; изменил порядок на
«Действия, Краткое наименование, Полное наименование, Адрес». Delete confirm
приведён к `Global:Notify:DeleteConfirm` из `ru.json`. Legacy сортировка
`ShortName asc` и отдельные grants действий сохранены. Добавил frontend
регрессию на порядок колонок, текст подтверждения и сортировку; 2/2 теста,
typecheck и ESLint прошли. Полный PostgreSQL сценарий создания тенанта с
новым пределом пароля прошёл в backend runner: 110/110 unit, 50/50 integration.
## 5 декабря 2026 — permission/error parity создания тенанта

Сверил `CreateModalModel.OnPostAsync`: страница требует только вход, вызывает
`TenantAppService.CreateAsync` и `CRUDTenantProfile.CreateAsync`, а любые ошибки
этих сервисов перехватывает и возвращает 400. Provision route раньше отвечал
403 через controller guard и скрывал кнопку для пользователя без grant. Перенёс
проверки `AbpTenantManagement.Tenants.Create`, `TenantProfileManagement` и
`TenantProfileManagement.Create` в service до транзакции; отказы преобразуются
в 400, кнопка «Новый тенант» видна, как в Razor. Unit проверяет отсутствие
транзакции при недостающих правах; PostgreSQL HTTP integration подтверждает 400
для tenant reader и успешный host provision/login. Полный runner прошёл:
111/111 unit, 50/50 HTTP integration и fresh-schema Prisma deploy. Frontend UI
регрессия 2/2, typecheck и targeted ESLint прошли.
Fault injection добавлен в `/tenant-profiles/provision`: PostgreSQL trigger отклоняет
вставку admin `AbpUsers` после вставок Tenant и TenantProfile. API возвращает
legacy HTTP 400; SQL assertions подтверждают откат Tenant, TenantProfile,
AbpUser и `tenant.created` outbox job. Тест удаляет trigger/function в `finally`.
Повторный полный backend runner после проверки: 111/111 unit, 50/50 HTTP
integration, чистый Prisma deploy; всё прошло.

# Продолжение работы с другого устройства

Обновлено: 6 декабря 2026. Репозиторий: DanikChub/bk_server.

## Локальный показ 6 декабря

После `git pull` ветка `main` обновлена до `5523d50`. На этом компьютере
поднят резервный стенд на `http://127.0.0.1:3010/client/login` с шестью
демонстрационными аккаунтами. Пароли хранятся в игнорируемом
`database/.local/local-showcase-accounts.json`. Для показа используйте
`demo.client` с организацией `Альфа`, `demo.specialist` с пустым полем организации
и `demo.other` с организацией `Вектор`.

Шестиролевой HTTP-прогон прошёл с реальными Next.js и NestJS, отдельной PostgreSQL
и локальным тестовым S3-совместимым хранилищем. Проверены создание заявки с файлом,
ответ сотрудника, возобновление, уведомления, права, изоляция организаций, скрытие
внутренних сообщений, скачивание, ZIP/PDF/XLSX и выход. Отдельно прошли production
build Next и Nest, 122 frontend-теста, 96 тестов runtime frontend, 114 Nest unit
и 50 Nest HTTP integration. ESLint frontend выдал три предупреждения об `<img>`.

Исправлены проверка схемы перед Prisma baseline для БД с runtime-миграциями 004–006,
CI-проверка связки Next/Nest и выбор `isdayoff` в Nest при расчёте календаря для
заявок. Сквозная команда `./database/tools/verify-backend.ps1 -WithHttp` проверена на
изолированном PostgreSQL. Публичный стенд с этого компьютера дважды дал тайм-аут по
HTTPS, SSH тоже дал тайм-аут. Последняя проверенная версия запущена локально.

После перезапуска компьютера на этой машине восстановить локальный стенд можно из
корня репозитория:

```powershell
./backend/tools/local-postgres.ps1 -PostgresBin 'C:/Program Files/PostgreSQL/17/bin' -Port 55539
node --env-file=backend/.env database/.local/run-local-showcase.mjs
```

Внешняя приёмка, рабочие данные и полный паритет KV.Server остаются открытыми.

## Текущее состояние для продолжения в Codex

Текущая цель пользователя не закрыта: полностью перенести прикладные сценарии
KV.Server и все связанные Figma-интерфейсы, включая права, интеграции, фоновые
процессы, миграцию данных и эксплуатацию. Большой пакет миграции сохранён
в `5523d50`, изменения для локального показа находятся в рабочем дереве. Локальные `.env` и
`**/.local/` намеренно не входят в Git.

Матрица `docs/migration-parity-matrix.csv` содержит 495 методов: 469 со статусом
`partial`, 26 `not-applicable`; полностью закрытых записей пока нет. Поэтому
общий процент готовности не измерен. Для следующего прохода читать
`docs/backend-completion-audit.md`, `docs/backend-migration-scope.md`, матрицу,
`docs/backend-parity-progress.md` и тематические `*-parity-audit.md`; статус
`partial` не повышать без проверки реализации, прав, границ tenant, side effects
и тестового evidence.

Последняя работа по клиентской переписке: история загружается отдельным запросом
на одну видимую заявку, с tenant/visibility checks и только её вложениями;
внутренние сообщения клиенту не выдаются. Длинные обычные сообщения сворачиваются
от 500 символов. Отображение истории согласовано с PublicWeb: смена статуса —
bubble-сообщение, назначение/недозвон/изменение лимита — системные строки. На
6 декабря прошли backend unit 113/113, frontend tests 122/122, backend и frontend
typecheck, targeted ESLint. PostgreSQL HTTP integration после последней небольшой
правки mapping не запускался; последние отдельные DB-runner результаты см.
`docs/backend-parity-progress.md`. Figma screenshot детали ранее был получен,
но точный browser screenshot/pixel-diff и адаптивные/ошибочные состояния ещё
открыты; последний новый вызов Figma MCP завершился transport error.

После клонирования на другом компьютере: `git pull`, прочитать этот раздел и
указанные аудиты; секреты и базы данных отдельно подготовить локально по
`.env.example`. Не запускать baseline SQL поверх существующей рабочей базы.

## Развёрнут демонстрационный стенд

Адрес: https://consulting-lk.103-74-92-127.sslip.io/client/login
Сервер `103.74.92.127`, SSH root, каталог `/opt/consulting-lk`.
Старый IP `186.246.6.56` для стенда не используется. Собственного домена нет.
Подробности и сценарий показа: `docs/showcase.md`. Сквозная HTTPS-проверка
с реальным S3 и шестью аккаунтами прошла. В браузере проверены клиент и специалист.
Настроены Caddy/Let's Encrypt, PostgreSQL, RabbitMQ, app и worker.
Production-данные не использовались. Пароли в Git не сохранялись.

На исходном компьютере `database/.local/showcase-access.md` содержит доступы,
`database/.local/showcase-accounts.json` — приватный JSON для проверок.
Оба игнорируются Git. S3-конфигурация исходно передана пользователем в
`C:/Users/chaba/.ssh/consulting-lk-s3.env`; приватный SSH-ключ:
`C:/Users/chaba/.ssh/consulting_lk_yandex` (зашифрован, не в репозитории).
Утилиты запуска в `database/.local` также не входят в репозиторий.
Новые воспроизводимые файлы: `deploy/compose.showcase.yaml`, `deploy/Caddyfile`,
`frontend/scripts/seed-showcase.ts`, `frontend/scripts/verify-showcase.mjs`.
Standalone-упаковка PDFKit/fontkit исправлена в `next.config.ts`.

## Задача пользователя

Полностью перенести прикладную логику локального `KV.Server` на TypeScript,
Next.js, PostgreSQL, Drizzle/pg, S3 и отдельный worker с RabbitMQ. Уже выполненный
перенос таблиц не заменяет перенос поведения. Пользователь разрешил необходимые
действия и просит работать самостоятельно. Полнота переноса пока не достигнута.

## Что сохранено

Дополнение 18 ноября: исправлены B01–B12 из повторного аудита (см.
`docs/backend-parity-progress.md`), добавлены email MFA/восстановление пароля,
каталог разрешений, создание заявки от имени клиента, полное редактирование,
составная правая панель, фильтры менеджера, отдельные ZIP истории, админские
аватары/профили, очистка S3 через worker и исправление месячной статистики.
Новые миграции: 005 и 006; `npm run db:statistics` — явный пересчёт существующих
договоров после резервной копии. Проверено 36 backend и 45 frontend тестов.
Конкурентный тест выявил и помог устранить взаимную блокировку FK/агрегатов.

Ровно пять старых календарных/контентных настроек разрешены пользователем к
переносу в закрытый конфиг демосервера; не коммитить их. Старый календарь: 403,
нет оплаченной подписки. Библиотеки apps.kv34.ru/bk.kv34.ru: timeout с сервера.
Добавлен явный `WORK_CALENDAR_PROVIDER=isdayoff`, работающий по датам пятидневной
недели РФ. Боевой SMTP и внешние SSO-настройки пока не подключены.

- `frontend/src/server`: авторизация, совместимость ASP.NET Identity хешей,
  TOTP, сессии, tenant-изоляция, роли/grants, организации, пользователи и сотрудники,
  договоры/пакеты/лимиты, заявки/история/назначения/избранное/рейтинг, события,
  уведомления, истории, статистика, PDF/XLSX, файлы и интеграционные адаптеры.
- `frontend/src/app/api`: настоящие серверные маршруты. По умолчанию интерфейс
  использует API. `NEXT_PUBLIC_DATA_MODE=demo` включает прежние демоданные.
- Файлы и создание заявки/ответа объединены multipart-командой с транзакцией
  и компенсацией S3 при откате. Сохранены старые ключи объектов.
- Отдельный worker: outbox, повторные попытки, расписание активности клиентов,
  публикация/приём tenant-событий RabbitMQ и дедупликация входящих сообщений.
- `database/migrations/004_next_runtime.sql`: добавочные runtime-таблицы.
  Исходные `database/init.sql`, функции и триггеры сохранены.
- `.env.example`, Dockerfile, compose, bootstrap и воспроизводимые проверки.

## С чего начать на новом устройстве

1. Клонировать репозиторий и получить последний commit `main`.
2. Прочитать `frontend/AGENTS.md`, `docs/backend-runtime.md`,
   `docs/backend-migration-scope.md` и `docs/admin-and-roles.md`.
3. `cd frontend`, `npm ci`. Для контейнеров предусмотрен Node.js 24.
4. Создать локальный `frontend/.env.local` по `.env.example`, указать собственные
   подключения. Секреты и рабочая БД через GitHub не передаются.
5. На базе с перенесённой схемой выполнить `npm run db:migrate`, затем
   `npm run db:bootstrap`. Пустая БД требует предварительного `database/init.sql`.
6. Запустить `npm run dev` и отдельно `npm run worker`.

Демонстрационный стенд уже развёрнут (см. выше). Production БД не переключалась.
На новом устройстве нет автоматически перенесённых локальных `.env` и данных.

## Исходные проверки до исправлений 18 ноября

На 15 ноября 2026 прошли production build, TypeScript, ESLint, 45 frontend-тестов,
19 backend-тестов на отдельном PostgreSQL 17 и HTTP-проверка production-сервера
(вход, сессии, Origin, валидация, права клиента, скрытая история, PDF, выход).
S3 в интеграционных тестах — локальный HTTP fake. Реальные внешние подключения
не проверены. Compose config проверен, сборка/запуск контейнеров не проверены.

Повторение: из frontend `npm run typecheck`, `npm run lint`, `npm test`,
`npm run build`; из корня на Windows с PostgreSQL 17:
`./database/tools/verify-backend.ps1 -Port 55446 -WithHttp`.
Последний скрипт использует отдельный временный кластер и останавливает его.

## Следующая работа

Последняя сверка: 2 декабря 2026. Локальный `main` совпадает с `origin/main`;
существующие незакоммиченные изменения сохранены. Матрица содержит 495 операций:
129 `partial`, 366 `not-audited`. После проверки договоров проходят 16 backend
unit, 29/29 disposable PostgreSQL integration и 47 frontend tests; оба typecheck,
frontend lint и backend format check прошли. HTTP integration включает фильтры
активности и сортировку договоров по имени первого пакета в обе стороны.

Дополнительная сверка PublicWeb edit-composition: список договоров готовился в
модели, но не отображался на Razor-странице. При одном договоре отправлялся
скрытый ID; если договоров несколько, сервис при публикации черновика выбирал
договор с наиболее поздним окончанием. Nest повторяет этот сценарий и сохраняет
тип/раздел месячных агрегатов; интеграция проверяет публикацию без ContractId и
выбор последнего договора. Figma MCP по-прежнему отвечает ограничением Starter
для файла, хотя `whoami` подтверждает Pro/Dev; визуальный паритет экранов пока
не подтверждён.

Продолжена field-by-field сверка `UsersAppService.GetUserByIdAsync`: Nest
`GET /users/:profileId` теперь возвращает старый `CustomerUserProfileDto`, включая
профильный email, `TenantProfile.DisplayName`, audit-поля и null-поля INN/KPP/Site.
Identity email вынесен отдельно. Генератор и CSV-матрица обновлены; permission и
Figma-различия остались явно отмеченными. После изменения прошли 16/16 backend
unit, 29/29 disposable PostgreSQL integration, backend typecheck и format check.

Порядок полного переноса:

1. Довести исходную карту: C# Application/Public/Web сценарии, права, DTO,
   tenant-фильтры, таблицы и триггеры, фоновые задачи и все экраны/состояния Figma.
   На каждый сценарий вести связь `старый код → экран → Nest/Next → данные и
   побочные эффекты → проверка паритета`.
2. Закрыть фундаментальные профили и доступ: Identity, роли/grants, организации,
   пользователи и сотрудники. Продолжить детальную сверку `UsersAppService` в
   `docs/identity-parity-audit.md`; проверить прямые grants пользователей,
   employee flows и field-by-field DTO/permission parity. Экран ролей, grants
   редакторы и роль-селекторы уже подключены к NestJS.
3. Перенести договоры, статусы, сервисные пакеты, теги и лимиты.
4. Перенести заявки полностью: клиентский и staff workflow, доступ, назначение,
   статусы, история/слайды, переписка, избранное, файлы и S3.
5. Перенести календарь, события, уведомления, RabbitMQ/outbox и расписания worker.
6. Закрыть интеграции, контент, OAuth/OIDC, recovery/MFA, отчёты PDF/XLSX и
   статистику; сверить старые внешние протоколы и реальные настройки провайдеров.
7. Отдельно перенести и сверить SQL Server importer
   `KV.Server.Migration/KvMigrationService.cs`, эксплуатацию и безопасный план
   переключения данных.
8. Пройти каждый Figma-экран по ролям и состояниям, затем сквозные регрессионные
   сценарии, отчёты на рабочих объёмах, S3/RabbitMQ и эксплуатационные процедуры.

На 2 декабря повторно создана Figma session; `whoami` сообщает Pro/Dev, но даже
после этого `get_metadata` возвращает Starter tool-call limit и ссылку на team
`1266001210693595902`, отличающуюся от Pro-команды `1052498333307190411`.
Визуальный паритет нельзя считать подтверждённым, пока доступ не исправлен и не
прочитаны фреймы, состояния и assets. Продолжать остальную сверку по локальным
исходникам, инвентарю и коду.

Дополнительно сверена форма и `CreateUserByTenantIdAsync`: добавлено обязательное
поле даты рождения для host-формы, профильный email остаётся `null`, target не
назначает default-role и не пишет `UserCreated` security log. Интеграционный тест
проверяет host-create → tenant-assign, пароль длиной 1, запись identity email,
`LockoutEnabled=false`, отсутствие default-role и `UserCreated` log. Nest требует
`UserManagement.Create` и `AbpIdentity.Users.Create`; сверка старой Razor-страницы
показала, что явно задана только внутренняя проверка `AbpIdentity.Users.Create`,
поэтому право target API — более строгая граница и остаётся открытой частью аудита.
Backend unit прошли 16/16,
PostgreSQL integration 29/29 на disposable PostgreSQL 18, frontend tests 47/47,
frontend lint, backend/frontend typechecks и backend format check прошли после
последних изменений. Открыты точные ABP audit timestamps и distributed entity
events; создание пока `partial`.

Продолжен аудит `UsersAppService`: блокировка и разблокировка теперь обновляют
аудит `CustomerUserProfile` и `AbpUsers` атомарно, поэтому фильтр actualization
видит изменение статуса; интеграция проверяет профили с разными profile/identity
ID, timestamp и выдачу в списке. `DeleteUserAsync` теперь успешно no-op для
отсутствующего профиля как в C#. После этих изменений повторно прошли backend
unit 16/16 и PostgreSQL integration 29/29; frontend код не менялся в этом шаге.
Права удаления/чтения остаются строже legacy и отмечены в матрице для следующего
решения, не скрыты под статусом паритета.

После сверки исходных методов исправлена эта разница: `GET /users` оставляет
`UserManagement.Get`, но больше не режет список по host; карточка пользователя и
удаление профиля не требуют собственных permission и доступны кросс-tenant
аутентифицированному субъекту, как методы C#. Создание требует только
`AbpIdentity.Users.Create`, принимает tenant actor, создаёт Identity-пользователя
в исходном tenant с его password policy и назначает переданный target tenant.
Tenant-интеграция проверяет создание из одной организации в другую, чтение,
общий список и удаление профиля из соседней организации. Форма создания
показывается по Identity permission. Матрица и identity audit синхронизированы.
Повторно прошли backend typecheck, unit 16/16, PostgreSQL integration 29/29 и
frontend typecheck. Остаются внешние эффекты ABP UOW/events, Figma-визуальная
проверка и весь остальной объём переноса; цель не завершена.

Сверены блокировка и разблокировка `UsersAppService`: через legacy endpoint
Nest больше не отзывает AuthSession и не пишет `UserBlocked/UserUnblocked` log;
меняются только `AbpUsers` и аудит `CustomerUserProfiles` в общей транзакции.
Общий административный `/access/users/:id/active` сохраняет прежний Nest workflow.
Добавлены DB-проверки отсутствия отзыва сессии/security log. Backend unit 16/16,
PostgreSQL integration 29/29 и backend format check прошли.

Проверен контракт `CreateUpdateUserDto`: `TenantId` nullable. Nest API и транзакция
теперь поддерживают также tenant → host перенос, подтверждённый PostgreSQL
integration. В Razor форме телефон обязателен и ограничен 12 символами; новая
форма теперь повторяет эти ограничения и передаёт `PhoneNumber`, который ранее
терялся при отправке. Backend unit/integration, backend/frontend typecheck и
frontend lint прошли.

Продолжена сверка `CustomerUserProfilesAppService.UpdateAsync`: `/customers/:id/users/:userId`
теперь ищет профиль по profile ID вне tenant scope, не требует method permission,
обновляет полное состояние профиля и связанный Identity phone, а пустой email
оставляет без изменений. Интеграционный сценарий меняет профиль другой организации
из tenant-контекста без edit grant и проверяет поля, телефон и audit modifier.
Backend unit 16/16, PostgreSQL integration 29/29, typecheck и format check прошли;
frontend typecheck/lint также прошли после изменения формы.

Сверен `CustomerUserProfilesAppService.DeleteAsync`: сохранён host-only
`EmployeeManagement.Delete`, но удаление ищет профиль глобально по ID, как C# с
отключённым tenant filter. Identity только soft-delete; `IsActive`,
`SecurityStamp` и существующие сессии не меняются. Тест удаляет запись через
несовпадающий company ID и проверяет эти инварианты вместе с запретом нового
входа. Backend unit 16/16, PostgreSQL integration 29/29, backend typecheck и
format check прошли.

По новому сообщению пользователя ещё раз проверен Figma Pro доступ: `whoami`
подтверждает Dev seat и admin в команде `1052498333307190411`. Новый запрос
`get_design_context` для пользователей клиента `398:13640` всё ещё возвращает
Starter call-limit и upgrade-link на другую team `1266001210693595902`. Локальная
Figma inventory обновлена; визуальный этап начнётся сразу после того, как
подключённый MCP станет отдавать кадры. Это ограничение интеграции Codex/Figma,
а не отсутствие Pro у аккаунта.

2 декабря продолжен первый блок Identity: сверены `EmployeeAvatarController` и
Nest employee-avatar routes. Старый контроллер требует вход, но не отдельный
permission, ищет host-профиль и возвращает `KV.Server/.../img/default.png`, когда
профиль или файл отсутствует. Nest read routes теперь также требуют только вход
и отдают тот же fallback; загруженные S3-аватары продолжают читаться по profile ID
и Identity ID. Fallback-файл поставляется в `backend/assets`. Интеграционный
сценарий проверяет точные байты default image и чтение аватара client-сессией без
`EmployeeProfileManagement.Get`. Проверки: backend typecheck и format check,
unit 16/16, disposable PostgreSQL integration 29/29. Матрица и identity audit
синхронизированы. Полный перенос по-прежнему не завершён.

После сверки `GetEmployeeByIdentityIdAsync` Nest `GET /employees/by-identity/:id`
также стал authenticated-only и разрешает чтение host employee profile из
tenant-сессии, как C# метод без отдельного permission. Интеграционный сценарий
проверяет ответ без `EmployeeProfileManagement.Get`, переиспользуя созданную
сессию клиента. Для ускорения дальнейшие задачи вести целыми пользовательскими
потоками, а не отдельными методами; число `partial` строк матрицы — прогресс
аудита/реализации, не процент завершённого переноса.

Продолжена сверка списка заявок с `TicketListItemDto` и двумя C# list services.
Nest теперь формирует `Code` с legacy `KB-` prefix, выбирает для staff DTO
первый TicketTag по ключу и оставляет public `LastTagName` пустым; поля
`ServicePackageName/Style` остаются null, как в старом mapping. Disposable
PostgreSQL интеграция проверяет эти отличия, включая заявку с двумя тегами.
Проверки прошли: unit 16/16, integration 29/29, typecheck и format check.
Положительная manager-связь, остальные DTO fields и Figma list states всё ещё
открыты.

Для `TicketsAppService.GetTicketsListAsync` добавлена SQL-сортировка
`lastTagName asc/desc`: страница сначала строится из первого TicketTag по ключу,
а затем загружаются DTO; обе стороны порядка проверены двумя заявками с разными
тегами на disposable PostgreSQL. Прогон: unit 16/16, integration 29/29,
форматирование прошло.

Затем добавлена public-сортировка `servicePackageName asc/desc` через первый
пакет договора по ключу `ServicePackageId`; явно сохранено старое размещение
пустых связей (в начале при asc и в конце при desc). Интеграция проверяет три
заявки с alpha/beta package links и без пакета. Прогон после изменений: unit
16/16, PostgreSQL integration 29/29.

В том же интеграционном сценарии закрыты положительные manager filters: прямой
`TenantProfiles.ResponsibleManagerId` проверен через EmployeeProfile, а
`TenantProfileManagers` — через manager CustomerProfile; оба возвращают
соответствующую заявку и тестовые связи удаляются/восстанавливаются.

Завершена field-by-field проверка legacy `TicketListItemDto`: все поля из C# DTO
и `FullAuditedEntityDto`, включая null values, full-name spacing, даты,
`LastTagName` и непополняемые service-package свойства сверяются с SQL projection
модели. Это также выявило и исправило отличия: Nest раньше схлопывал пустые части
полного имени, подменял null строковые поля пустыми строками и подставлял имя
статуса вместо null `DisplayName`. Новые UI aliases оставлены. Для timestamp
assertions DB wall time приводится к UTC явно, без локального timezone pg parser.
Повторные проверки прошли: unit 16/16, integration 29/29.

Пагинация списка сопоставлена с ABP `PagedAndSortedResultRequestDto`: page size
по умолчанию 10, верхняя граница `MaxMaxResultCount` 1000. Nest DTO скорректирован
с default 30 / cap 200 на default 10 / cap 1000; новая staff UI продолжает явно
запрашивать 30. Disposable integration проверяет default на 12 строках, запрос
`maxResultCount=12`, вторую страницу и отказ для 1001. Backend unit 16/16,
integration 29/29.

Не объявлять перенос завершённым по одному успешному build или тестам. Не запускать
baseline SQL поверх существующей рабочей базы.

2 декабря целым блоком перенесён `TagsAppService`: Nest обслуживает global tag
list/create и ticket tag list/add/remove, сохраняет `Ticket` плюс методовые права,
проверяет видимость заявки по principal, переиспользует точное имя и идемпотентно
создаёт связь `TicketTags`. Legacy `/api/v1` tag aliases для заявок и договоров
переключены с Next SQL на Nest; дублирующий Next tag module и тест удалены после
переноса сценария в PostgreSQL HTTP integration. Проверки: backend/frontend
typecheck, backend format check, unit 16/16, disposable PostgreSQL integration
29/29. Figma MCP опять вернул Starter tool-call limit при подтверждённом ранее Pro
seat; Figma editor states и runtime проверка compatibility proxy остаются открыты.

Продолжена сверка списания часов ответа сотрудника. `CreateAdminTicketHistoryAsync`
создаёт запись `ContractSettings` после spent-history row, если месяц отличается
от месяца глобальной последней настройки; наследует её `Max` либо использует
`Spent + 10`, не фильтрует lookup по договору/типу и не сравнивает год. Nest reply
теперь воспроизводит этот порядок в одной транзакции. Интеграция проверяет
прошлый→текущий месяц, наследование Max и `ContractConstraintsByMonths.Sum` и
`MaxCount`; `backend/tools/test-local.ps1` снова прошёл 16/16 unit и 29/29
PostgreSQL integration. Перенос остальных `TicketHoursSpentHistoryAppService`
списков/агрегатов продолжается: четыре метода (`SetSpentTimeAsync`, два списка
лимитов и отображение лимитов по договору) добавлены в NestJS; для них добавлены
HTTP assertions. Последний локальный тестовый процесс потерял управляющую сессию до
возврата отчёта; повторный запуск с отдельным портом затем прошёл 16/16 unit и
29/29 integration, включая эти assertions. Открыты сверка DTO/callers, tenant и
permission краёв, Figma состояния.

Затем повторно сверены `TicketFileAppService` callers, Next `/api/v1` compatibility
proxy и клиентский портал: initial/draft/reply files, metadata snapshot, отдельная
загрузка/список вложений истории, скачивание, ZIP и PDF уже идут через Nest; старые
file/PDF URL проксируются без Next SQL. Обновлены ticket parity audit и generated
source-operation matrix. `backend/tools/test-local.ps1 -Port 55514` прошёл 16/16
unit и 29/29 integration, включая public initial files, reply/separate history
uploads, видимые клиенту download/ZIP, отказ для внутренней истории и S3 rollback;
`backend npm run format:check` прошёл. Визуальный паритет вложений и PDF по Figma
ещё открыт.

Проверка всех методов `TicketFileAppService` обнаружила generated API
`GetPdfFileStreamAsync(ticketId,fileId)`: в репозитории есть C# метод и proxy, но
нет страницы-caller. В Nest добавлены его route и `/api/v1` alias; `TicketAttachments.Get`
обязателен, `fileId` задаёт имя и content type, а PDF bytes идут через общий Nest
renderer. Integration проверяет route и legacy headers. Точное тело .NET PDF не
подтверждено: исходник передаёт `TicketDetailsDto` в Razor view, объявленный как
`DetailsPreviewModel`. Это ограничивает точность сравнения; method остаётся partial.
После сверки tenant-scope в Nest сохранена legacy выборка текущего tenant и
`TicketAttachments.Get`; повторный прогон `backend/tools/test-local.ps1 -Port 55518`
прошёл 16/16 unit и 29/29 integration. `backend npm run format:check` проходит,
`frontend npm run typecheck` проходит.

2 декабря перенесён `NotificationAppService` в `backend/src/notifications` на
Prisma. `/api/v1/notifications` переключён с Next SQL на Nest; старый SQL-модуль
удалён. Рабочий экран уведомлений теперь загружает реальные список, категории и
счётчики, поддерживает поиск/категории/пагинацию и индивидуальное/групповое
прочтение. Сохранены PascalCase DTO и C#-имена фильтров/пагинации/сортировки;
user ID всегда берётся из principal, чужая запись скрывается как 404. Проверки:
frontend typecheck, lint выбранных экранов и 47/47 UI tests; backend typecheck,
format:check и 16/16 unit. Финальные integration assertions по DTO-фильтрам
прошли на disposable PostgreSQL: 29/29 integration. Figma визуальная сверка и
аудит всех producer call sites остаются открытыми.

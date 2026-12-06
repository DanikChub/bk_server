# Identity и права доступа: сверка паритета

Область аудита — старый `KV.Server` на ABP Identity 8.0.4 и целевой NestJS API в
`backend/`. Next.js `frontend/src/server` содержит отдельный API-адаптер; пока
экраны не переключены на NestJS, его код не считается доказательством переноса в
целевой backend.

## Реализовано в NestJS

- Совместимый вход по хешам паролей ASP.NET Identity V2/V3, транзакционные
  счётчики неудачных попыток и блокировка, устойчивые к перезапуску bearer-сессии,
  смена пароля, отзыв сессий и аудит security-событий.
- Эффективные разрешения объединяют grants провайдера пользователя `U` и ролей
  `R`; назначения ролей проверяются на tenant пользователя.
- Каталог включает локальные permission providers из старого C# и 10 встроенных
  прав ABP Identity 8.0.4.
- NestJS API предоставляет каталог, список и создание ролей, чтение/замену прямых
  grants ролей и пользователей, назначение ролей пользователю, блокировку и сброс
  пароля. Реализация и маршруты: [AccessController](../backend/src/access/access.controller.ts),
  [AccessService](../backend/src/access/access.service.ts),
  [AuthService](../backend/src/auth/auth.service.ts).
- Проверка scope запрещает tenant-пользователю читать и изменять учётные записи
  и роли другой организации. Интеграционные сценарии находятся в
  [auth.test.ts](../backend/test/integration/auth.test.ts).

Публичные адреса начинаются с `/api`; например,
`GET/PUT /api/access/users/:id/permissions` и
`GET/PUT /api/access/roles/:id/permissions`.

## Открытые пункты

### `UsersAppService` — детальная сверка

- `GetListAsync` переведён на `GET /users`: фильтры по ФИО, должности, клиенту,
  актуализации, договору, блокировке и ответственному менеджеру; сортировка и
  постраничный вывод. В host-интерфейсе подключены режим «Мои пользователи»,
  сортировка по ФИО по умолчанию и исходные размеры страниц 10/25/50/75/100.
  `SearchDirection` в старом C# не применяется; DTO возвращает `direction: null`.
  Как и C#, Nest отключает tenant-ограничение: любой аутентифицированный субъект
  с `UserManagement.Get` получает кросс-tenant список. Интеграционный запрос из
  tenant-контекста это проверяет.
- `BlockUserAsync` и `UnBlockUserAsync` принимают ID профиля, а не Identity ID.
  Новый `PUT /users/customer-profiles/:profileId/active` разрешает связь
  `CustomerUserProfiles.Id → IdentityUserId`, обновляет аудит профиля в одной
  транзакции с Identity, как и старый сервис; интеграция проверяет отличающиеся
  ID и то, что обновлённый профиль появляется в actualization-day directory.
  Этот legacy route не отзывает сессии и не пишет security log, как старый C# метод.
- `DeleteUserAsync` физически удаляет только `CustomerUserProfile` и оставляет
  `AbpUsers`; это соответствует `AuditedAggregateRoot` без `ISoftDelete`.
  Если профиля нет, C# не делает ничего; Nest теперь также возвращает успешный
  no-op. Nest очищает nullable-ссылки перед удалением из-за ограничений PostgreSQL.
  Старый метод не имел отдельного `[Authorize]`; Nest также не требует отдельного
  permission и удаляет профиль в любом tenant-контексте. Проверено удаление
  профиля другой организации аутентифицированным tenant-пользователем.
- `CreateUserByTenantIdAsync` создаёт Identity-аккаунт и профиль для переданного
  tenant. Поля совпадают с формой: username, password, email, ФИО, должность,
  телефон и обязательная дата рождения. `TenantId` nullable в C# DTO, Nest тоже
  допускает null и тогда переносит созданного пользователя в host tenant. Как в C#,
  email сохраняется в Identity,
  а `CustomerUserProfile.Email` остаётся null. В проверенной цепочке
  `IdentityUserAppService.Create` нет назначения default-role; Nest для этого
  endpoint не назначает роль и не пишет свой `UserCreated` security log. ABP
  создаёт пользователя с `CurrentTenant.Id` вызывающего субъекта, затем метод
  переносит его в переданный tenant. ABP `IdentityUserCreateDto` ограничивает
  пароль 32 символами,
  но не задаёт минимальную длину; `ServerWebModule` задаёт host default-политику длиной 1
  и отключает требования к цифре, заглавной букве и пунктуации. DTO также оставляет
  `LockoutEnabled=false` по умолчанию. Nest берёт исходный tenant и парольную
  политику из tenant текущего пользователя, затем назначает целевой tenant. Форма
  повторяет обязательность телефона и лимит 12 символов из старого Razor view и
  передаёт `PhoneNumber` в API; сам application-service DTO не объявлял его
  обязательным.
  Старые `CreateUserByTenantIdAsync` и `CreateUserModel.OnPostAsync`
  явно не требуют `UserManagement.Create`; ABP вложенный
  `IdentityUserAppService.Create` требует `AbpIdentity.Users.Create`. Страница
  карточки организации требует authentication. Nest требует только
  `AbpIdentity.Users.Create` и принимает tenant actor. Интеграция проверяет
  создание из одной организации с переносом профиля в другую и из tenant в host.
  Интеграция проверяет
  аудит создателя профиля и Identity, односимвольный пароль, hash, lockout=false,
  назначенный tenant ID и отсутствие роли/security log. Старый метод вызывает
  `SaveChangesAsync` после переноса tenant, но до вставки профиля; оба изменения
  остаются в одном ABP unit of work. Открыт лишь точный порядок audit timestamps.
  `ServerApplicationModule` выбирает только `Tenant` для distributed entity events,
  поэтому отдельной публикации Identity/Profile entity events нет.
- `GetUserByIdAsync` ищет по ID профиля и возвращает `CustomerUserProfileDto`.
  Целевой `GET /users/:profileId` теперь возвращает поля этого DTO, включая
  `TenantProfileDisplayName` из `TenantProfile.DisplayName`, профильный email,
  телефон Identity, адрес/примечание, даты аудита, активность и null-поля
  `INN/KPP/Site`; Identity email добавлен отдельно как `userEmail`. HTTP
  integration проверяет эти поля. Метод C# не имеет собственного permission и
  отключает tenant-фильтр; Nest повторяет это. При отсутствии профиля Nest
  возвращает `null`, как AutoMapper получает null-источник. Интеграция проверяет
  чтение другой организации из tenant-контекста.

В матрице паритета эти шесть методов отмечены `partial`, поскольку остаются
различия побочных эффектов, внешних событий ABP и части DTO/поисковых краёв.
Поля `GetUserByIdAsync` сверены с AutoMapper-профилем.
Figma-узлы списка, карточки и создания пользователя ещё не прошли визуальную
сверку.

Экран `/roles` подключён к NestJS: список и область ролей, создание,
переименование, удаление и редактирование явных role grants по каталогу
разрешений. Создание/редактирование сотрудника получает роли из API и сохраняет
multi-select, совпадающий с C# `RoleNames`; пустой набор ролей не снимает прежние
назначения, как и в старом `EmployeeProfileAppService`. Карточки сотрудника и
пользователя клиента показывают отдельный редактор прямых `U` grants; endpoint
`PUT /access/users/:id/permissions/replace` валидирует область пользователя и
заменяет grants атомарно, не меняя grants его ролей.

| Сценарий | Состояние целевого NestJS | Что требуется для паритета |
|---|---|---|
| Роли: список, карточка, создание, переименование, удаление, grants | Реализовано в NestJS API и `/roles` | `GET/POST /api/access/roles`, `GET/PATCH/DELETE /api/access/roles/:id`, пакетная атомарная замена grants на `PUT /api/access/roles/:id/permissions/replace`. Статические роли блокируются; переименование переносит grants; удаление очищает grants и связи по FK. UI управляется `AbpIdentity.Roles.*`. Проверки Figma и сравнение всех ABP-встроенных краёв ещё открыты |
| Пользователи и сотрудники: список, карточка, редактирование, удаление | Частично | Для пользователей перенесены `GET /api/users`, `GET /api/users/:id`, `POST /api/users`, `DELETE /api/users/:id` и `PUT /api/access/users/:id/active`; фильтры, DTO и действия покрыты PostgreSQL интеграцией. Для сотрудников перенесены список, создание, карточка, роли и редактирование (`GET/POST/PUT /api/employees`, `GET /api/employees/:id/roles`) с правами `EmployeeProfileManagement.Get/Create/Edit`; интеграция проверяет создание, кириллический поиск, карточку, роли и смену пароля со сбросом сессии. `GetEmployeeByIdentityIdAsync` не имеет отдельного method permission; `GET /employees/by-identity/:id` теперь повторяет authenticated-only и возвращает host-профиль из tenant-сессии. Чтение и загрузка аватаров реализованы; чтение не требует отдельного permission и подставляет старый `default.png`, загрузка остаётся под `EmployeeProfileManagement.Edit`. Остаются другие выборки и удаление сотрудника (в этом C# app service отдельного метода удаления нет). Старый `DeleteUserAsync` физически удаляет профиль, не удаляя Identity-учётку; Nest сохраняет это поведение и очищает nullable-ссылки перед удалением. Шифрование пароля сотрудника включается только при наличии прежних параметров `LEGACY_PASSWORD_ENCRYPTION_*`; конфигурацию окружения ещё нужно сверить перед эксплуатационным паритетом. |
| Прямые grants `U`, grants `R`, назначение ролей | UI прямых `U` grants на карточках; role grants на `/roles` | Сохранение заменяет только прямые grants и не меняет grants ролей; visual review Figma остаётся открытым |
| Установка роли «Клиент» и начальных прав при создании организации | Реализовано для создания | `POST /api/customers` атомарно создаёт tenant, профиль, четыре статуса, первого пользователя, роль/grants и security log; списки и управление организацией ещё не перенесены |
| MFA/2FA и recovery-коды | Перенесено в NestJS API и интерфейс `/security`, `/client/security` | `GET /api/auth/two-factor` сообщает состояние; `POST /api/auth/two-factor/setup` создаёт совместимый секрет и otpauth URI; `enable` проверяет TOTP и выдаёт 10 recovery-кодов ASP.NET Identity; `disable` и перевыпуск принимают TOTP либо одноразовый recovery-код. Nest DTO и login UI допускают оба формата. Настройки доступны сотрудникам и клиентам; в настройке показывается секрет для ручного ввода, включение требует валидный TOTP, коды восстановления показываются после создания/перевыпуска и не загружаются повторно. `/api/nest` открывает только точные self-service 2FA маршруты. PostgreSQL интеграция проверяет настройку, неверный и верный TOTP, вход обоими видами кода, одноразовое погашение, recovery-код для перевыпуска/отключения и очистку кодов. Email MFA доставляет код на подтверждённый контакт из клиентского/сотруднического профиля или подтверждённый обычный host `Identity.Email`; для `@kv.system` подтверждение технического адреса не принимается. Интеграция проверяет подтверждение контакта и фактического адресата. Визуальная сверка настройки с Figma остаётся открытой. |
| Восстановление пароля по ссылке, подтверждение email/телефона | Сброс пароля и подтверждение email перенесены; отдельный phone-code flow в локальном исходнике не найден | `POST /api/auth/forgot-password` возвращает одинаковый ответ для неизвестного пользователя, ищет контактный email в профиле, ставит хешированный одноразовый токен на 30 минут в outbox и ограничивает запросы. `POST /api/auth/reset-password` соблюдает tenant password policy, потребляет токен один раз и отзывает обе сессии. Защищённые `POST /api/auth/contact-email/confirmation` и `/confirm` подтверждают актуальный email клиента/сотрудника или host адрес и используются для email MFA. Интеграция проверяет tenant, replay, пароль, отзыв сессий, адрес доставки MFA и неверный код подтверждения. Отдельная отправка и проверка phone code отсутствуют в локальных Account/Identity service contracts; default `RequireConfirmedPhoneNumber` равен false. Метод обновления клиентского профиля сбрасывает `PhoneNumberConfirmed=false`, теперь это поведение проверено интеграцией Nest. Остаётся эксплуатационная настройка боевого SMTP. |
| OpenIddict/OAuth/OIDC и сторонние identity-клиенты | Частично перенесено; Authorization Code + PKCE и Server audience подтверждены через disposable PostgreSQL | Источники проверены: `KV.Server.Domain/OpenIddict/OpenIddictDataSeedContributor.cs`, `KV.Server.Web/ServerWebModule.cs`, `KV.Server.DbMigrator/appsettings.json`. Seeder создаёт scope `Server` с resource `Server`; общие scopes: `address`, `email`, `phone`, `profile`, `roles`, `Server`. Клиенты: `Server_Web` и `Server_PublicWeb` — confidential, authorization_code + implicit, callback `{RootUrl}/signin-oidc`, logout callback `{RootUrl}/signout-callback-oidc`; `Server_Swagger` — public authorization_code, callback `{RootUrl}/swagger/oauth2-redirect.html`. Nest подключает provider на `/connect/*`, discovery/JWKS, durable Postgres adapter, PKCE authorization code, legacy response types, custom login/consent interaction и account claims через Identity; runtime secrets не берутся из старых appsettings. Unit HTTP flow проверяет S256 PKCE, login, consent, UserInfo opaque access token с preferred_username, name, given_name, email/email_verified и roles, а также отдельный JWT resource token с `aud=Server` и replay rejection; disposable PostgreSQL integration проверяет сохранение Interaction и токенов, UserInfo, `aud=Server` и replay rejection. Полный disposable suite прошёл: 104/104 unit и 49/49 HTTP integration. Introspection и revocation теперь включены и проверены на активном/отозванном opaque access token. Остаются production client journeys, claims parity за пределами проверенного UserInfo набора, device-flow end-to-end for explicitly registered clients и сверка реальных production client URIs/secrets/callback consumers. Authorization Code, introspection/revocation и RP-initiated logout с HTTPS callback/state теперь подтверждены на disposable PostgreSQL для Server_Web. Старый seeder регистрирует authorization_code + implicit, без grant type refresh_token; refresh flow не является подтверждённым требованием этих трёх клиентов. Resource JWT нельзя отозвать через RFC 7009 endpoint и нельзя выборочно сделать недействительным до exp без downstream revocation check. Смена/сброс пароля теперь в одной PostgreSQL-транзакции удаляет OIDC grants аккаунта, связанные access/refresh tokens и provider sessions; штатная host-блокировка использует тот же cleanup. Интеграция проверяет очистку grant, связанных access/refresh tokens и provider Session после password reset и административной host-блокировки; отдельный grant другого аккаунта сохраняется. TTL resource JWT составляет 1 час; потребитель должен проверять срок exp, так как JWT не сверяет статус с provider при каждом запросе. TTL для access token (1h), identity token (20m), authorization code (5m) и refresh token (14d) сопоставлены с default OpenIddict settings. `Server_App` с password grant присутствует в DbMigrator/test-console конфигурации, но не создаётся показанным seeder-ом; проверить живую БД/потребителя до поддержки этого клиента. |
| JWT для внешнего ресурса и выход | Перенесено в Nest API; потребитель внешнего JWT не проверен | `GET /api/custom-account/AuthorizeResource` выдаёт HS512 с `UserName`, `nbf/iat/exp` и шестичасовым TTL; URL ограничен `EXTERNAL_ALLOWED_ORIGINS`, ключи берутся из окружения. Старые `custom-account/AuthorizeResource` и `SignOff` проксируют в Nest, а logout отзывает также legacy `NextSessions`. Нужна проверка claims и logout у реального внешнего потребителя |
| UI по макетам Figma | Частично перенесено | Страницы пользователей, сотрудников и ролей, включая прямые grants, подключены к NestJS. NEW экран создания сотрудника `463:15479` сверён с макетом: порядок горизонтальных полей, фото, роли, даты и кнопки совпадают; при отсутствии роли Administrator пустой список ролей больше не блокирует создание, поскольку legacy service допускает пустой `RoleNames`. Остаются browser/pixel-проверки всех экранов, responsive, ошибок и состояний каждой роли. |

## Проверки и границы доказательства

### OIDC: проверенные исходные контракты

Список выше различает сгенерированные ABP приложения и конфигурацию, которая
встречается только в миграторе или тестовом клиенте. `OpenIddictApplications`,
`OpenIddictAuthorizations`, `OpenIddictScopes` и `OpenIddictTokens` уже есть в
legacy PostgreSQL и Prisma baseline. NestJS теперь поднимает отдельный OIDC
provider и сохраняет его модели в `backend.oidc_provider_models`; существующие
OpenIddict application/token rows пока не импортируются в runtime provider.
HTTP flow test проходит login interaction, S256 PKCE, обмен authorization code,
UserInfo и повторный обмен кода (должен быть отвергнут). Та же цепочка прошла в
Nest на disposable PostgreSQL: тест проверяет сохранённые Interaction/token
модели. `tools/test-local.ps1 -Port 55457` завершился с 104/104 unit и 49/49
integration. Production client journeys и compatibility tokens ещё не проверены.
URI корней production-клиентов задаются конфигурацией
мигратора, поэтому перед переключением authority нужно сверить записи в живой
базе, reverse-proxy origins и фактические callback URL всех потребителей.

В NestJS есть модульные и HTTP-интеграционные тесты; конкретный охват каждого
сценария описан в [backend README](../backend/README.md) и самих тестах. Предыдущая
проверка Next.js API относится только к этому адаптеру и не доказывает паритет
NestJS. Пока интерфейс не переведён на NestJS и список старых Identity API не
сверен построчно, весь Identity-модуль остаётся незакрытым.

# PostsAppService (Strapi) API parity

Source: `KV.Server/src/KV.Server.Application/Posts/PostsAppService.cs`, its
`IPostsAppService` contract and article/news response DTOs. Target:
`backend/src/content/`.

## Transferred

- `GET /content/articles` and `GET /content/news` use the global bearer-session
  guard, matching `[Authorize]` on both C# methods. They do not add a per-method
  permission grant, which the source methods do not declare.
- Requests use the configured Strapi base URL and Authorization value. Articles
  sort by `createdAt:desc`, news by `publishedAt:asc`; each method sends its
  original populate list and `page`/`take` parameters. `take` defaults to 5;
  omitted required `page` binds to .NET `Int32` zero. Nest preserves that API
  default, validates values within the .NET `Int32` range, and does not impose a
  page-size cap. The current UI explicitly requests page 1.
- Articles project the same source fields from `data[].attributes`. The C# DTO's
  `CategoryName` and `TypeMaterial` are not mapped by the AutoMapper profile, so
  the Nest DTO returns them as null. News retains the legacy `id` / `attributes`
  item shape.
- ABP `PagedResultDto` is constructed with `response.Data.Count`; therefore
  `totalCount` is the current page's item count, not the provider's metadata
  total. Nest returns only `{ totalCount, items }` and ignores Strapi `meta` in
  this compatibility response.
- C# does not check the provider HTTP status before deserializing its body. Nest
  likewise accepts a valid provider payload even with a non-2xx status. C# catches
  `JsonSerializationException` from provider-body deserialization and returns an
  empty page. Nest now does the same for an unparsable JSON body;
  structurally invalid but parseable payloads remain rejected as bad gateway.

## Evidence and open work

- `backend/test/content.test.ts` checks provider URL/query/header, article field
  projection, null DTO fields, response envelope, current-page count for both
  resources, .NET page/take defaults and integer limits, uncapped page size,
  non-2xx valid payload compatibility, and malformed inputs.
- Disposable PostgreSQL HTTP integration verifies unauthenticated 401 and the
  authenticated legacy DTO. Current `backend/tools/test-local.ps1 -Port 55550`
  passes 78/78 unit and 47/47 integration tests.
- `frontend/src/entities/client-portal/api/http-repository.ts` now reads the
  `{items,totalCount}` Nest DTO and adapts both the PascalCase article projection
  and Strapi news `attributes` into the home/library view model. The frontend
  repository test verifies both rendered records and API routes. Legacy
  `/api/v1/content/{articles|news}` requests also proxy to the same Nest service;
  the duplicate Next content adapter was removed.
- The live Strapi service is not configured in the disposable test environment.
  The C# DTO declares `List<Seo>` on the provider model and `string[]` on the
  article result, while its AutoMapper profile assigns that property directly
  and no explicit `Seo` converter was found. The local environment has no
  `dotnet` executable, so the actual AutoMapper result could not be executed;
  Nest currently passes through the provider SEO value. This field remains an
  explicit parity gap until the original .NET mapping can be run or inspected
  with its real provider response. A live-provider DTO comparison is also open.

## Отдельная интеграция старого BK API

`Bk/Articles/ArticlesAppService` и `Bk/News/NewsAppService` — второй, независимый источник публикаций, не Strapi-контракт `PostsAppService`. Для него добавлен защищённый Nest endpoint `GET /bk-content/articles|news`: он повторяет BK endpoint, query API key, `includeFields`, `published=true`, clamp размера 50, вычисление страницы и legacy DTO преобразования. Сохраняет provider `total`, а даты публикации парсит по `yyyy-MM-dd` с `DateTime.MinValue` fallback. Запрос теперь также применяет ABP границы DTO: `SkipCount` до `Int32.MaxValue`, `MaxResultCount` 1–1000 до clamp 50. Для News отсутствующая/пустая обязательная цепочка `thumbnail.items.First()._pieces.First().item.attachment._urls` завершается ошибкой вместо DTO с отсутствующей обложкой. Legacy `/api/v1/legacy-content/:kind` проксирует запрос в Nest; Next-side provider adapter удалён.

Unit-проверки покрывают исходящий URL/параметры, clamp, skip/take и его предельные значения, статью, thumbnail/purpose новости, дату, ошибки конфигурации, malformed provider envelope и отсутствие обязательной thumbnail-цепочки. Authenticated PostgreSQL HTTP suite проверяет anonymous 401 и successful article response с mock BK provider; последний прогон `backend/tools/test-local.ps1` прошёл 75/75 unit и 47/47 integration. Текущий portal library UI использует другой source, а в старом UI найден только сгенерированный API proxy без caller этих двух методов. Открыты: живое сравнение с `bk.kv34.ru`, News HTTP flow, точные HTTP status для сбоев NSwag/внешнего провайдера и Figma states. Статус паритета остаётся partial.

## 5 декабря 2026 — BK News HTTP сценарий

Disposable PostgreSQL HTTP integration теперь отдельно проходит анонимный отказ
`GET /bk-content/news` и authenticated ответ через mock BK API. Проверены query,
страница и размер, API key, полный `NewsDto` включая вложенный thumbnail, purpose
и дату. Прогон test-local: 104/104 unit и 49/49 integration. Live provider,
ошибки/HTTP статусы NSwag-клиента и отсутствие caller в старом UI всё ещё требуют
отдельной проверки; статус двух методов остаётся partial.

## 5 декабря 2026 — пользовательский сценарий материалов на главной

Повторно сверил старый `PublicWeb/wwwroot/js/news.js`: кабинет получал ровно
пять новостей и пять статей из Strapi (`page=0`, `take=5`) и открывал их slug
на `bk.kv34.ru/news/{slug}` и `/posts/{slug}`. Исправлен новый portal adapter:
он сохраняет slug и строит те же ссылки, а главная и `/client/library` открывают
реальные внешние материалы. Каталог сохраняет существующий `/api/library`
authenticated handoff через `AuthorizeResource` в live-режиме и ведёт напрямую
на BK только в demo-режиме. Внутренний переход больше не выдаёт detail-page за
legacy-сценарий.

Frontend repository test проверяет обе записи, URL с многоуровневым article
slug, `page=0&take=5` и news slug. Typecheck, целевой ESLint, тест репозитория
и `git diff --check` прошли. Live Strapi payload и Figma/browser-паритет экрана
библиотеки остаются незакрытыми; поэтому операции Posts и главная клиента
остаются `partial`.

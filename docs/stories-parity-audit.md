# Stories parity audit

Дата: 2 декабря 2026.

## Перенесено

- Management API: paged/unpaged story lists, story detail/create/update/delete,
  slide list/paged list/detail/create/update/delete, upload and image download.
- Client API: active stories paged list, all stories with slides, group lookup,
  slide lookup and image download. Both the C#-compatible `/api/v1/stories`
  routes and Nest routes use the same Prisma/S3 implementation.
- The unpaged `StoriesClientAppService.GetListStories` has no `[Authorize]`
  attribute. Nest `/stories/client/all` is explicitly anonymous too; the paged
  list, grouped list, slides and image download remain authenticated.
- Legacy `api/content/stories/{id}` image URLs are rewritten at the client home
  story viewer to the new asset endpoint.
- Staff UI: `/stories` and `/stories/{id}/slides` provide permission-gated CRUD,
  paged lists with the legacy 10-row page size and sort columns, PNG/JPEG/WebP
  upload and image previews. The sidebar shows the section only with
  `StoriesManagement.Get`.
- Client home reads the `News` and `Services` groups into the two Figma banner
  slots. With no available stories it shows the matching static banner. The
  outer carousels use independent legacy-style randomized delays; the viewer
  advances story photos every three seconds, tracks progress, supports arrow
  keys and closes on Escape.
- Image replacement/deletion schedules the existing `story.delete-image` job;
  the worker checks whether the object is still referenced before removing it.
- Legacy admin form behavior is preserved: story group is limited to News or
  Services, new stories default to Archived (`StoryStatus.Archived = 0`) and
  order 1, new slides default to order 1, and both image URL fields are optional.
  The URL editor accepts relative uploaded asset paths as well as external URLs.

## Evidence

- C# sources: `StoriesClientAppService.cs`, `StoriesManagementAppService.cs`,
  public `Pages/Index.cshtml` and `wwwroot/js/createStories.js`.
- Nest integration covers upload/download, active/archive filtering, group reads,
  management list, create/read/update/delete slide and story, tenant denial and
  cleanup job creation. It checks a 12-slide management list paged 10 at a time,
  `ImageUrl asc` sorting across pages through the lowerCamelCase query key, and
  lowerCamelCase story sorting. It also checks that the full client story list
  works without a bearer token.
- Prior `backend/tools/test-local.ps1` evidence included 75/75 unit and 47/47
  disposable PostgreSQL integration, including 12-slide management pagination
  and `ImageUrl asc` sorting across two pages.
- A direct comparison of all six Stories Razor page models against the staff
  manager found and corrected the create defaults, News/Services selector and
  image validation mismatch. The same disposable PostgreSQL integration now
  verifies that a story can be created with a null cover image. Latest checks:
  97/97 backend unit, 48/48 PostgreSQL integration, backend/frontend
  typechecks, targeted ESLint, and a Next production build.
- Latest checks after the story form changes: backend typecheck and formatting
  check pass; frontend typecheck, targeted ESLint, all 56 frontend tests, and
  production build pass; disposable PostgreSQL backend suite passes 97/97 unit
  and 48/48 integration tests.
- The NEW client home frame `106:15389` is now available from Figma MCP. Its
  desktop geometry is reflected in the page: 61px topbar, x=240 content edge,
  1103:539 banner columns, 18px gap and 1103:423 left-banner aspect ratio.
  Latest frontend validation after the home changes: 100/100 tests, typecheck,
  targeted ESLint and a 52-route production build pass. The local authenticated
  story-group routes return 401 without a client session.

## Still open

- NEW Figma provides the static home frame but not the old Zuck story-viewer
  interaction states. Desktop banner geometry has been compared; exact viewer
  visuals, all responsive breakpoints and a populated-story browser flow remain
  unverified.
- C# client `GetSlidesAsync` has an ineffective descending sort call (LINQ result
  is discarded); Nest leaves the corresponding unpaged story/slide queries
  unordered too. The paged client list still supplies a Nest default story sort
  if the request omits `Sorting`, which needs a captured ABP request to settle.
- Browser-level checks against an authenticated host and tenant account remain
  outstanding; API integration exercises the tenant access boundary and story
  authorization. The current local browser has no client session, so it cannot
  verify the carousel with live story and slide data.

The 19 Stories Application operations and 10 Stories Razor page operations are
marked `partial` in `docs/migration-parity-matrix.csv`; UI/Figma visual validation
and browser walkthrough remain open.

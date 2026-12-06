# Client calendar parity audit

## Legacy behavior

Sources: `KV.Server/src/KV.Server.PublicWeb/Pages/Calendar/Index.cshtml(.cs)` and
`Calendar.js`.

The page starts on the current month and day. Changing month loads all events in
the current tenant for the selected period and calls `GetCountDaysAsync` for
calendar, working, weekend, and holiday counts. The event query uses strict
start/end comparisons. The day panel shows the selected date and events; the
Today control returns to the current date.

## New implementation

The adapted Figma frame `2:8729` is the client calendar, not the staff calendar
at `/calendar`. It is wired to `/client/calendar`. The page now follows the
frame's two-column composition: month controls and a bordered weekday grid on
the left, day-count totals beneath the grid, and the selected date plus that
day's event checklist on the right. Previous/next controls cross month and year
boundaries; the month label opens the native month picker. Dates outside the
visible month remain muted and non-interactive, matching the legacy calendar.
Event markers reflect completed and important states; checklist completion
continues to call the owner-scoped legacy-compatible API.

The frame was read from Figma design context with its screenshot. The new
calendar styles were mapped to the existing portal CSS and tokens. A browser
screenshot of the updated route still needs a final visual review.

The staff administration calendar is implemented at `/calendar` from Figma
nodes `471:15930` and `471:16612`. The default state shows the month grid,
event markers, date-grouped event cards and a create button; the second state
opens the creation form. The form sends `title`, `description`, `EventDate` and
optional `TenantId` to Nest `POST /events`. Host users can choose an organization
when they also have customer-list access; tenant users are restricted by the
service to their own tenant. The organization selector follows the customer
API's 1000-item pages through `totalCount` and includes inactive but non-deleted
organizations. The Figma form has a start/end date range while the
legacy `CalendarEvent` stores one `EventDate`; the current UI interprets an
inclusive range as one event per day. That interpretation is inferred from the
design and still needs confirmation against the original calendar's intended
behavior. Nest `POST /events/range` writes all dates in one SQL statement inside
one transaction, so the series cannot be partially created on database failure.

The existing client calendar remains at `/client/calendar` and is a distinct
workflow with completion controls and working-day summaries.

`frontend/src/views/client-portal/ui/calendar-page.tsx` now initializes from
local current date, reloads event and workday data for each selected month, shows
weekday/weekend/holiday totals, and renders the selected day. The repository
calls the Nest `/events` period route and `/calendars/count-days`; event periods
remain scoped to the authenticated tenant by `EventsService`. Event completion
controls are enabled only for the signed-in user's own events, matching the
existing owner-scoped completion endpoint.

The workday counts use the configured production calendar and a persistent year
cache. The C# service, Nest service, and legacy Next compatibility adapter now
resolve only the year from `startDate`, then filter those dates through the
range end. A request that crosses New Year therefore does not load the next
year's calendar, matching the old service. Both new adapters also preserve its
cache expiration formula: current time plus the interval from `startDate` to
January 1 of the following year. Deadline calls that cross New Year inherit the
same behavior. Live provider configuration and visual comparison to Figma remain
open.

## Verification

- Backend unit tests check date buckets, midpoint-to-even rounding, start-year
  selection, and legacy relative cache expiry; the suite passes 90/90.
- Frontend disposable PostgreSQL integration stubs `production-calendar.ru` and
  checks provider year, response mapping, persistent expiry, cache reuse, and a
  range crossing New Year; the full backend integration suite passes 78/78 with
  no skips.
- Frontend repository test checks event normalization, completion metadata,
  month request, and calendar summary.
- Staff calendar creation and calendar-grid rendering are wired to the existing
  Nest events API; screenshot comparison in an authenticated browser and the
  date-range semantics remain open.
- After the staff calendar implementation, frontend typecheck, targeted ESLint,
  all 56 frontend tests, and production Next build passed; `/calendar` is present
  in the production route manifest.
- PostgreSQL integration now verifies an inclusive three-day series, exact event
  dates, tenant assignment, reversed-range rejection, and the 366-day maximum.
- Backend unit tests verify one SQL insert for the full series, the
  `Calendar.Create` gate, and validation before any transaction/write.
- The frontend page-loader test collects 2505 organizations across three pages,
  retains inactive entries, and aborts remaining requests when the route closes.
  It also checks the customer API's exact sort key and absence of an active-only
  filter. `npm run test:backend` passes 49 tests; 32 database-dependent tests are skipped
  when the PostgreSQL test URL is absent.
- Existing PostgreSQL integration covers tenant event listing and authenticated
  client access to calendar counts.
- Frontend typecheck, touched-file ESLint, and backend-client repository suite
  passed (28 passed, 32 database-gated skips).

# Customer domain parity audit

Sources: `KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs`,
its DTOs and permission definitions, `backend/src/customers/`, and the current
customer UI under `frontend/src/views/customers/`.

## Separate TenantProfile CRUD service

`CRUDTenantProfileAppService` is a separate legacy application service, not an
alias for `CrudCustomerAppService`. Its generated API backs
`KV.Server.Web/Pages/Tenants/Index.js` and tenant selectors in contract modals.
It requires the `TenantProfileManagement` group and the matching child grant;
Create and Delete are host-only. Since `TenantProfile` is not `IMultiTenant`,
the ABP repository does not apply a tenant scope. Its generic delete is a soft
delete and does not execute the tenant lifecycle performed by customer deletion.

The Nest compatibility API now exposes paged list, get, create, update, delete,
and the unpaged `tenant-profile-list` route in `tenant-profiles.controller.ts`.
It uses the legacy four-field DTO, source permission names, supplied profile ID,
repository soft-delete filter, and audit metadata. The separate `/customers`
workflow remains responsible for provisioning an `AbpTenant`, users, defaults,
and lifecycle events. Unit and PostgreSQL HTTP regressions cover DTO projection,
paging, permissions, soft-delete, create identity, and audit fields. Exact ABP
sorting/validation edge cases and visual parity for the Tenants screen remain
open; no matching Next.js `/tenants` screen was found in the current frontend.
The NEW Figma inventory has `Клиенты` (`370:934`) and `Новый клиент`
(`370:14382`), whose implementation target is the existing `/customers` flow;
the create form's visible fields and desktop geometry have now been compared
against the Figma frame. The form remains partial pending responsive and
authenticated browser-to-database walkthroughs.
The disposable PostgreSQL HTTP suite now covers the TenantProfile routes through
the real Nest guard: missing grants are denied, tenant Get is granted, tenant-side
Create remains denied even with an explicit row grant, host CRUD succeeds, strict
DTO rejection is enforced, and soft-delete leaves the associated `AbpTenant`
untouched. Figma context and screenshot for `370:14382` are available; the
current form searches existing organizations for subordinate links and shows
saved organization names after edit-form reloads. Full interaction parity stays
open.

## Legacy public methods and current status

| Legacy method | Legacy behavior / access | Current NestJS route | Status |
| --- | --- | --- | --- |
| `GetAsync` | Details with region, contact, responsible manager; `CustomerManagement.Get`; disables `IMultiTenant` | `GET /customers/:id` | ID-based lookup is global after the same grant check; PostgreSQL integration verifies denial without grant and cross-tenant read with grant |
| `GetListCustomersBySearchAsync` | Searches company, contact, manager, region and tax IDs; manager filters; paging/sorting; `CustomerManagement.Get`; `TenantProfile` is not `IMultiTenant` | `GET /customers` | Grant-gated global list now matches the source data scope; integration checks no-grant denial, active filter and foreign-customer visibility. Exact dynamic-sort edge cases and the newer region/package filter UI remain open |
| `GetListAsync` | Generic customer list used by `GenerateCustomerTableAsync`; company and tax filters, `ManagerId`, active flag, paging and short-name ordering; `CustomerManagement.Get`; global `TenantProfile` query | Customer XLSX report | Nest report preserves the live Next directory filters (search, region, package, responsible-manager surname and ID) and the global query; PostgreSQL integration checks filtered export and cross-tenant access under the grant. This mapping follows the current screen state; the legacy Excel caller/query must still be checked to determine whether every newer UI filter belongs in strict legacy parity. ABP dynamic sorting and unexposed direct endpoint compatibility remain open |
| `CreateAsync` | Creates company profile, client role and four localized contract statuses under host-only `CustomerManagement.Create` | `POST /customers/editor` | Complete for the mapped DTO and create side effects: active profile, description, region/manager, role grants, localized statuses, atomic rollback, and tenant creation event are covered. `POST /customers` remains the separate combined provisioning operation |
| `UpdateAsync` | Generic update maps `CreateUpdateCustomerDto` onto the company profile under `CustomerManagement.Edit`; `TenantProfile` has no `IMultiTenant` scope | `PUT /customers/:id` | Tenant actors with `CustomerManagement.Edit` can update any existing company by ID, matching the generic ABP repository lookup. Integration verifies cross-tenant no-op replacement; CreatorId DTO mapping and full AutoMapper field parity remain open |
| Customer editor create/update | Saves company fields, contact account, responsible manager and `NextCustomerUi` metadata; creation also provisions tenant, client role and contract statuses | `POST /customers/editor`, `PUT /customers/:id/edit-form` | Form reads and writes through NestJS. Disposable PostgreSQL HTTP integration covers metadata, company updates, contact login/password changes, role synchronization for responsible managers, and create-without-contact; Figma visual and field-level UI parity remain open |
| Customer editor option data | Lists regions, active host specialists, and eligible subordinate companies | `GET /catalogs/regions`, `GET /specialists`, `GET /customers` | Editor option reads use NestJS. Region/specialist HTTP responses and list authorization are covered in the disposable integration run |
| Customer editor read model | Loads company, contact account, manager, and UI metadata | `GET /customers/:id/edit-form` | Implemented in NestJS; customer editor screen now reads this route |
| `DeleteAsync` | Deletes tenant tickets, contracts and customer profiles, then ABP soft-deletes the company profile; host-only `CustomerManagement.Delete` | `DELETE /customers/:id` | Implemented transactionally. Tickets/contracts and tenant/company rows are soft-deleted; restrictive references are nulled before customer profiles are physically deleted. Tenant users are disabled, their security stamps are rotated, existing Next sessions are removed, and `tenant.deleted` is queued for the legacy distributed-event consumer. |
| `GetCustomerEventsAsync` | Paged event feed in strict date range; maps history types to localized actions and ticket links; `CustomerManagement.Get` | `GET /customers/:id/events` | Implemented and covered by PostgreSQL integration checks for ordering, action mapping, link and paging |
| `GetContractsByCustomerIdAsync` | Customer contracts with name/date/status filters and dynamic sort; disables `IMultiTenant` only for host; `CustomerManagement.Get` | `GET /customers/:id/contracts` | Tenant actors requesting another customer get an empty page through the `Contract` tenant filter; host queries do not require a matching TenantProfile. The customer Contracts tab now exposes the legacy name, strict start/finish date and status filters; status options use a tenant-scoped `GET /customers/:id/contracts/statuses` read with the same grant, without additionally requiring `Contract.Get` |
| `GetStatisticsAsync` | Monthly ticket-section/type and constraint totals; implementation replaces supplied periods with 2023-01 through current time; `CustomerManagement.Get` | `GET /customers/:id/statistics` | Global aggregate query by supplied TenantId; no TenantProfile existence check, matching C# after `IMultiTenant` is disabled |
| `GetStatisticsConstraintByContractIdAsync` | Per-contract monthly constraint totals; only `[Authorize]` is declared; input is contract ID only | `GET /customers/:id/contracts/:contractId/statistics/constraints` | Authenticated only; Nest ignores the route's customer ID and looks up aggregate rows globally by contract ID; missing IDs return an empty list |
| `GetActiveCustomerServicePackagesAsync` | Globally queries contracts with the supplied TenantId and `ContractFinishDate > IClock.Now`; `CustomerManagement.Get` | `GET /customers/:id/service-packages` | Matches the source filter: no TenantProfile existence check or actor-tenant constraint; contract soft-delete filtering remains active. PostgreSQL integration verifies a deleted contract contributes no package |
| `GetActiveServicePackagesByContractIdAsync` | Globally queries a contract by ID with `ContractFinishDate > IClock.Now`; `CustomerManagement.Get` | `GET /customers/:id/contracts/:contractId/service-packages` | Matches the source: the route's customer ID is ignored, and missing/expired/deleted contracts return an empty list; PostgreSQL integration verifies the soft-delete case |
| `UpdateResponsibleManagerByTenantIdAsync` | Sets company responsible employee under `CustomerManagement.Edit`; disables `IMultiTenant` and silently no-ops when the company is missing | `PUT /customers/:id/responsible-manager` | Dedicated Nest route now performs the same global ID lookup and nullable FK update. `PUT /customers/:id/edit-form` separately handles the Details-page role side effect; full page workflow and Figma state remain partial |
| `UpdateContactUserProfileAsync` | Looks up the company globally and links the supplied customer profile ID under `CustomerManagement.Edit`; disables `IMultiTenant` on both repositories, silently no-ops for a missing company, and clears the link when the profile ID is missing | `PUT /customers/:id/contact` | Nest now uses global profile lookup; foreign profiles can be linked, unknown profile IDs clear the contact, and missing companies no-op. Integration verifies all three cases and confirms no extra security log |
| `FirstOrDefaultByTenantIdAsync` | Reads the current tenant profile for the authenticated public profile page; no explicit method-level grant | Portal snapshot | Portal now derives the organization from the authenticated tenant and returns the fields shown on the page. Profile contract cards retain localized `StatusTitle`, use creation-time descending order, mark a contract active only inside its start/finish window, truncate elapsed percentage like the Razor caller, and search only the contract name. Remaining: confirm Figma status styling and compare the complete CustomerDto/default-field projection |
| `GetCountResponsibleManagerByCustomerUserProfileIdAsync` | Counts live companies assigned to an employee so the Details POST removes the responsible-manager role only after the final assignment | `PUT /customers/:id/edit-form` | Complete for the count and role side effect: assignment grants the role; clearing the final company assignment removes it; updates run atomically |
| `CreateClientRoleAsync` | Creates client role and its initial grants as part of company setup | `POST /customers` provisioning | Provisioning exists; exact parity with original role-creation flow remains under audit |
| `CustomerUserProfilesAppService.GetListAsync` | Paged company-user profiles with first/last/middle name, birthday and job-title filters; dynamic sorting; `EmployeeManagement.Get` | `GET /customers/:id/users` | Implemented with tenant scoping, C# filters/sort fields and default page size; PostgreSQL integration coverage verifies tenant profile projection and filtering |
| `CustomerUserProfilesAppService.GetColleaguesByIdentityUserIdAsync` | Resolves the supplied Identity user with multi-tenancy disabled, then returns same-tenant profiles where `CustomerUserProfiles.Id != IdentityUser.Id`; soft-deleted linked users are filtered and inactive users remain visible | `GET /users/colleagues/:identityUserId`; client portal snapshot | PostgreSQL integration preserves the original comparison when the IDs differ, confirms an inactive linked user remains, excludes a profile from another tenant and a profile linked to a soft-deleted Identity user, and returns an empty list for a missing Identity ID. Portal snapshot excludes the signed-in customer profile by profile ID and adds `lastSeenAt` from the colleague’s latest `LoginSucceeded` security log for NEW Figma `131:17454`; this is a Figma-only extension, not a legacy DTO field. Browser comparison remains open |
| Public client profile page (`Profile/Index.cshtml.cs#OnGetAsync`) | Loads own profile, organization, same-tenant colleagues, contracts filtered by name and monthly contract limits; authenticated | `/client/profile` via `/portal` snapshot | The profile screen now shows last-visit text per colleague from successful login records, matching NEW Figma `131:17454`; the prior unsupported colleague modal was removed. It excludes the current profile, expands contract monthly aggregates and filters by contract name. Authenticated browser/responsive comparison and empty states remain open |
| `CustomerUserProfilesAppService.GetCustomerByUserNameAsync` / `GetAsync` | Reads by exact Identity username / CustomerUserProfile primary key, maps Identity and TenantProfile fields; no explicit method-level grant | `GET /users/customer-profile?userName=`; `GET /customers/:id/users/:profileId` | Partial: Nest now returns the legacy DTO projection by username and reads by profile primary key even when it differs from Identity ID. Username lookup remains global across tenants like the C# query; it preserves unordered first-match behavior if the same username exists in multiple tenants. Customer-card lookup is scoped and requires `EmployeeManagement.Get`, stricter than the C# method. |
| `CustomerUserProfilesAppService.CreateWithIdentityUserAsync` | Creates Identity user, customer profile and client role under `EmployeeManagement.Create` | `POST /customers/:id/users` | Implemented transactionally using the Nest Identity registration flow; the create page now uses this customer-specific route and permission. NEW Figma `419:16112` single-FIO input is split with the legacy literal-space rules. Phone and birthday remain optional, matching the old modal. The route enforces the legacy form's 10-character password minimum and retains the old relaxed Identity character-class policy; PostgreSQL integration checks both. Browser visual comparison remains open |
| `CustomerUserProfilesAppService.GetIdentityUsersByTenantIdAsync` | Lists non-deleted Identity users for the supplied tenant under `EmployeeManagement.Get`; disables the multi-tenant filter | `GET /users/identities?tenantId=` | Implemented in Nest; integration verifies the selected tenant account appears in the list. Separately, the old Next `/api/v1/identities` paged directory is preserved through `GET /users/identity-directory` with `UserManagement.Get`, host-only scope, search and profile-presence flags |
| `CustomerUserProfilesAppService.GetRolesByIdAsync` | Resolves CustomerUserProfile.Id to IdentityUserId and returns assigned Identity roles under `EmployeeManagement.Get`; disables the multi-tenant filter | `GET /users/customer-profiles/:profileId/roles` | Implemented by profile ID, including profile IDs that differ from Identity IDs; integration verifies the assigned client role |
| `CustomerUserProfilesAppService.GetIdentityUserByIdAsync` | Resolves CustomerUserProfile.Id to IdentityUserId and returns the safe Identity user DTO under `EmployeeManagement.Get`; disables the multi-tenant filter | `GET /users/customer-profiles/:profileId/identity` | Implemented; excludes password hash and security stamp; integration verifies identity mapping with a divergent profile ID |
| `CustomerUserProfilesAppService.GetUserPasswordAsync` | Reads `EncryptedPassword` from the customer profile under `EmployeeProfileManagement.Create`; returns `Пароль не задан` when absent | `GET /users/customer-profiles/:profileId/password` | Implemented with configured legacy encryption; UI displays a permission-gated reveal control. Encryption key configuration is required for decryption |
| `CustomerUserProfilesAppService.ResetUserPasswordByIdAsync` | Validates and replaces the Identity password and stores reversible encrypted password in profile `ExtraProperties` under `EmployeeManagement.Edit` | `PUT /users/customer-profiles/:profileId/password` | Implemented transactionally; rotates security stamps, updates audit/password timestamps, clears lockout failures, revokes active sessions and records a security log. Integration verifies old-password rejection and session revocation |
| `CustomerUserProfilesAppService.UpdateAsync` | Updates profile name, job, address, note, birthday, non-empty profile email and linked Identity phone by profile ID; disables the multi-tenant filter and has no method permission | `PUT /customers/:id/users/:userId` | Now resolves by profile ID across tenants without a method permission, and matches the C# null/empty update behavior. A PostgreSQL integration calls it from a tenant actor without edit permission against another tenant profile and checks profile/Identity fields and audit modifiers. |
| `CustomerUserProfilesAppService.DeleteAsync` | Physically deletes the customer profile and soft-deletes its Identity user under host-only `EmployeeManagement.Delete`; disables the multi-tenant filter | `DELETE /customers/:id/users/:userId` | Resolves globally by profile ID; route company segment is compatibility-only. It clears nullable FK references, soft-deletes Identity without changing `IsActive`/`SecurityStamp` or explicitly revoking sessions, and tests deletion with a mismatched company ID plus login denial. |
| `CustomerUserProfilesAppService.GetCustomerUserProfileListAsync` | Unpaged profile DTO list with linked Identity data; host-side caller disables multi-tenancy and modal filters host profiles with a surname | `GET /users/customer-profiles` | Implemented as an unpaged profile list with Identity/organization projection; manager selector applies `TenantId == null`, surname filter, and surname sort. Integration covers host and tenant rows |
| `CustomerUserManagerAppService.GetListByTenantIdAsync` | Paged `CustomerUserProfileDto` list from `TenantProfileManagers`, under `ManagerManagement.Get`; default page size 10 | `GET /customers/:id/managers` | Implemented with legacy DTO projection and paging. Integration covers empty/populated lists and auth denial. Figma visual comparison remains open |
| `CustomerUserManagerAppService.AddManagerByTenantIdAsync` | Inserts a manager relation under `ManagerManagement.Create`; modal candidate list separately calls `GetCustomerUserProfileListAsync`, requiring `EmployeeManagement.Get` | `POST /customers/:id/managers` | Implemented; add accepts only non-deleted host profiles, matching the old modal's `TenantId == null` selection. The new UI now gates the add form on both grants so it does not display an unusable empty selector when candidate-list access is denied. Integration verifies host-profile add and tenant-profile rejection; frontend permission test covers all grant combinations |
| `CustomerUserManagerAppService.DeleteManagerByTenantIdAsync` | Deletes the exact manager relation under `ManagerManagement.Delete`; missing relation is a no-op | `DELETE /customers/:id/managers/:managerId` | Implemented; integration verifies deletion and repeated-delete no-op |

The legacy `CreateManagerModal` GET prefilled the customer ID and loaded host
customer-user profiles with a nonempty surname under `EmployeeManagement.Get`;
its POST passed the selected profile and customer IDs to the separately protected
`ManagerManagement.Create` service. The new customer managers tab uses the same
candidate filter/order and checks both grants before exposing the selector. The
modal is integrated into the tab because there is no corresponding NEW Figma
modal state. The old manager list disables `IMultiTenant`, while the replacement
limits tenant actors to their own customer's list; this isolation difference and
the tab's browser/Figma comparison remain open, so the two Razor page operations
are only partially audited.
| Customer user profile screen flows | Figma has separate user list, user profile and create-user frames (`398:13640`, `407:15032`, `419:16112`); legacy details show password and the profile update modal | `/customers/:id` users tab; `/customers/:id/users/:userId`; `/customers/:id/users/new` | Profile has a separate read mode with summary, organization sidebar and paged/searchable tickets for the linked Identity user; editing remains a separate mode, with event and password actions. The old DetailsEmployee GET only exposed TenantProfile service packages when `GetFirstActiveContractAsync` found a current `in progress` contract. The new profile now calls `GET /contracts/active/first` and gates its package badges on that result. NEW node `407:15032` was previously inspected through Figma MCP. Presence and rating are Figma-derived additions. Open: account-field/data source reconciliation, modal/state parity, browser walkthrough and exact responsive comparison. Source check confirms the legacy update page requires authentication only and the application service updates by global profile ID with multi-tenancy disabled; the Nest route preserves that contract and integration covers the cross-tenant update behavior. |
| Customer profile ticket tab (`TicketsAppService.GetTicketsListAsync`) | Company-scoped, soft-delete-filtered ticket list with status and creator visibility, manager/creator/assignee and domain filters, sorting and paging; `Ticket.Get` | `GET /customers/:id/tickets` | Customer screen route now includes C# request filters and precedence rules, common sort fields, visibility and paging. The general `/tickets` endpoint, public list service and `lastTagName` sort remain unported. Integration checks cover the customer projection and core filters. |
| Customer-user details ticket table (`TicketsAppService.GetTicketsListAsync` via `EmployeeDetailsTicket.js`) | Authenticated host page calls the staff list API with `IdentityUserId`; C# disables multi-tenancy, applies optional `TenantId` and creator-ID filters, and pages/sorts the joined ticket projection. Razor table defaults to `code asc`; its search input has no handler in the page script. | `GET /tickets` with linked `identityUserId`, `tenantId`, paging, sorting and search | Profile query uses the linked Identity ID and selected organization, 10-row pages, Figma subject/exact-ID search, status/tag/date columns and Figma's newest-first order. PostgreSQL HTTP integration covers the combined tenant, Identity user, subject, paging and sorting query. Known source conflict: the Razor default is ticket-code ascending while Figma shows newest first; source search input is inert while the Figma search control is active. |

## Screen migration state

- The customer directory now exposes long/short name, address, and responsible
  surname filters, the legacy current-user manager filter, selectable page size
  (10/25/50/75/100), and short-name ordering. The XLSX link carries the same
  applied filters. The NEW Figma list (`370:934`) uses five columns: status,
  customer name, region, service package, and responsible manager. Region and
  service-package filters were omitted from the old `SearchParams` mapping, so
  their Nest list/export support is recorded as a Figma-derived extension, not
  proven legacy endpoint parity.
- The host customer list reads and filters through the NestJS route. The visible
  row-level delete control was removed: neither the legacy `Customers/Index.js`
  nor NEW Figma has an actions column, and the permission-gated delete workflow
  is available in the customer editor. The older `Мои клиенты` shortcut remains
  available inside the filter panel to preserve its manager-ID query without
  adding a toolbar item absent from NEW Figma. Demo mode now uses the same five
  columns and functional local search, filters, pagination, and CSV export; its
  eleven synthetic fixture rows do not represent production count or data
  parity. Browser comparison at Figma's 1920×861 frame confirms the main panel,
  table, ten visible row positions, and pagination geometry. Authenticated
  production data and row-content parity remain open.
- The client user list (`398:13640`) now uses the six Figma columns and their
  measured relative widths, the original green-check/gray-minus status assets,
  and the legacy 10/25/50/75/100 page-size choices. Its row-level Delete action
  was removed because it is absent from both the old `CustomerDetailTables.js`
  and the Figma table; permission-gated deletion remains on the user profile.
  One Figma column, `Направление деятельности`, still has no source field:
  `CustomerUserProfileDto` has none and the old table never rendered it (the
  old sorting alias instead uses `TenantProfile.ShortName`). The new API does
  not invent a value for it, so the cell is empty until a canonical data source
  is established. Exact viewport/browser comparison and authenticated row data
  remain open; the list is still partial.
- The user profile (`407:15032`) presents the action bar in this Figma order:
  create ticket, add event, block/unblock, edit, delete, rate. Each action keeps
  its existing permission and availability checks; deletion remains outside the
  user-list table. Its desktop frame has a 1,258 px main column, a 348 px
  organization column with a 30 px gap, three distinct profile/action panels,
  and 116/127/157/146/146/182 px action controls. The profile summary displays
  all stored phone numbers in order. The customer-user profile now uses local
  Figma SVGs for those actions and matches the observed section/action geometry;
  responsive and authenticated browser comparison remains open.

## Important parity risks

- The legacy company create method and the current NestJS create route have
  different request boundaries. The legacy CRUD DTO has no first-user fields;
  contact/user creation is a separate application service. The current route
  atomically provisions both. The exact Figma create flow must determine whether
  to preserve the split or expose a combined UI operation backed by separate
  domain operations.
- Legacy company deletion physically deletes customer profiles. Before doing so,
  the old Next implementation clears `TenantProfiles.ContactUserProfileId`,
  `Tickets.CustomerUserProfileId` and
  `TicketSpecialistFavorites.CustomerUserProfileId`; the database cascades the
  dependent client favorites, messages and manager links. The Nest route now
  mirrors that relationship cleanup, soft-deletes tickets/contracts and tenant
  and company rows, disables tenant users, rotates security stamps, removes
  active Next sessions, records `CustomerDeleted`, and enqueues the same
  `tenant.deleted` worker event. The event handler must be retained in deployment.
- The customer profile's company details, subordinate-company names, and user list,
  tickets, contracts, statistics, events and service packages now use NestJS
  through the same-origin Next.js proxy. Customer editor read and write operations
  now use NestJS. Customer-user list actions and profile/create screens now call
  the Nest routes; visual comparison with the saved Figma frames remains
  unverified. Top-level identity-user list, create, profile read, activation and profile
  deletion now call NestJS. Employee list and create also call NestJS; employee profile
  actions, report export and ticket details still use
  legacy Next.js APIs; general and public ticket-list endpoints remain to be
  ported.
- The connected Figma account is on Pro, but Figma MCP still rejects reads with
  a Starter-plan tool-limit error. This prevents a fresh visual audit; the saved
  inventory is a starting point, not verified evidence of current designs.

## Generic customer update parity

`CrudCustomerAppService.UpdateAsync` delegates to ABP's generic `CrudAppService`
and maps `CreateUpdateCustomerDto` onto the existing `TenantProfile`. Only
`ShortName` and `LongName` have required/max-length DTO validation; `Address`
has the entity's 2000-character limit but is nullable, and `DisplayName` is
nullable. Omitted nullable DTO fields map to null, while omitted `IsActive`
maps to false. The DTO does not validate Email format, INN/KPP length, phone
length, or SiteUrl format. The Nest PUT now follows these full-replacement
defaults and accepts those legacy values. HTTP integration verifies required
names, permission denial, null/false replacement, and the long/unformatted
optional values. The dedicated editor endpoint remains separate and keeps its
own request contract.

The legacy entity does not implement ABP `IMultiTenant`, and `GetAsync`
explicitly disables the filter. Both legacy customer list methods likewise
query all non-deleted `TenantProfile` rows for any actor with
`CustomerManagement.Get`; their `TryDisableMultiTenantAsync` helper does not
scope this entity. Nest directory and report list queries now preserve that
global lookup. The Nest generic GET and PUT also rely on their matching
`CustomerManagement.Get` / `.Edit` grants and use global ID lookup;
the editor-specific GET and PUT remain scoped to the caller's own tenant. This
preserves the two distinct legacy pathways. The Nest update DTO still omits
legacy `CreatorId`; exact base AutoMapper and audit-field behavior remains open.
The generic Nest PUT does not write an explicit `CustomerUpdated` Identity
security log because the legacy override only delegates to ABP's base update.

## Next customer-domain work

1. Compare customer-user list, profile and create screens to the saved Figma nodes;
   finish top-level user editing and migrate the employee management screens/actions.
2. Migrate report export, ticket details,
   general/public ticket endpoints and the remaining ticket sort behavior
   against the C# DTOs and permissions.
3. Reconcile every customer matrix row with source behavior and integration
   evidence.

## Customer directory filter continuation

The legacy customer filter modal exposes long name, region, service package, and
responsible manager. `Index.js` writes all selected values into the browser URL,
but its table request allowlist omits `Region` and `ServicePackage`, so those two
controls do not reach the legacy API. The new directory now carries a region
name query and a service-package ID through the Nest list endpoint and XLSX
export; package matches use non-deleted, non-draft contracts whose package link
has a finish date later than now, matching the legacy table's visible package
date rule. New catalog reads are protected by `CustomerManagement.Get`.

The list table now uses the legacy columns: active status, short name, region,
currently visible service packages, and responsible manager. Disposable
PostgreSQL integration verifies region-name filtering, catalog reads, active
package filtering, exclusion after expiry, and exact responsible-manager name
plus identity matching. Browser rendering and fresh Figma comparison remain
open. The service-package filter is a completed intended-control path; it
cannot be claimed as an exact legacy API behavior because the legacy table
dropped it.

Active customer package endpoints retain the `ContractFinishDate > Clock.Now`
rule. PostgreSQL integration confirms that expired packages disappear from the
customer active-package list and the contract-specific endpoint returns `200`
with an empty array, matching the C# `FirstOrDefault` path.

## Customer event list

`CrudCustomerAppService.GetCustomerEventsAsync` uses a strict creation-time
window (`StartPeriod < CreationTime < EndPeriod`), sorts newest first, and
defaults `MaxResultCount = 0` to 10. The Nest query already uses strict `gt` / `lt`
filters, and the event action mapping, subject, creator, URL, nullable
description, and page-size fallback match the C# projection. A disposable
PostgreSQL HTTP integration inserts rows exactly at both boundaries and one
inside; only the interior row is returned. Existing integration assertions cover
the type 2/type 4 action mapping, subject/URL, total count, and page size.

HTTP integration now verifies that the route denies a tenant user without
`CustomerManagement.Get`, then allows that user's own and a foreign tenant after
an explicit grant. The method does not require the tenant profile to exist;
unknown IDs yield an empty event page, like the source's ticket-history query.
It also checks the assigned-responsible type 2
action, type 5's exact trailing space (including an internal history row), and
the C# `MaxResultCount = 0` fallback to 10 from 11 matching rows.
The legacy DTO's `/tickets/details/:id` URL did not match the new `/tickets/:id`
route, so the customer journal now translates it at navigation time. Frontend
regression tests cover the mapping without changing the service response.

The Nest method now matches the C# scope semantics: it relies on the
`CustomerManagement.Get` permission, filters only by the requested tenant ID,
and does not impose a tenant-principal ownership check or require a matching
TenantProfile. Browser journal layout and Figma state parity remain open.

## Customer monthly statistics

`CrudCustomerAppService.GetStatisticsAsync` disables only the multi-tenant
filter; ABP's soft-delete filter remains active for the included `Contract`
navigation. It groups section, ticket-type, and constraint aggregates for the
customer, emits every month from January 2023 through the current month, and
fills missing constraint types with zero values. Nest used the same month range
and projections but initially counted aggregates from soft-deleted contracts.
All three Prisma relation filters now require `Contracts.IsDeleted = false`.

Disposable PostgreSQL integration adds section/type/constraint aggregates to a
soft-deleted contract and confirms they do not appear in the response; existing
assertions verify active contract sums and missing-constraint zero-fill. A tenant
user is denied without `CustomerManagement.Get`, then allowed to request another
TenantId and a missing TenantProfile after the grant, matching the C# global
filter behavior. Month-range edge cases and Figma layout remain open.

Продолжение аудита GetAsync / GetListAsync: сверка с C# AutoMapper выявила разные значения ResponsibleFullName. Детальная загрузка явно заполняет его интерполяцией имени; CRUD list не мапит его и оставляет null. Оба варианта ResponsibleManager используют исходную интерполяцию с пробелами, включая пустой профиль. Nest разделил эти ответы; disposable PostgreSQL HTTP integration покрывает tenant detail и список. Остальные фильтры, сортировки и поля generic списка ещё требуют построчной сверки.

## Contract constraint statistics

`GetStatisticsConstraintByContractIdAsync` has generic C# `[Authorize]` with no
named permission. Nest likewise requires authentication but has no
`CustomerManagement.Get` route requirement. Integration now logs in as the
tenant client without that customer permission, calls the statistics route for
its own listed contract, and checks the month/type/max/sum result.

The legacy method receives only `contractId` and aggregates matching rows. Nest
now ignores the extra customer ID in the compatibility URL, does not require the
contract to exist or be active, and returns an empty list when no aggregate rows
match. Integration calls the endpoint with a foreign route customer ID and with
a missing contract ID; both follow the source contract. DTO null-name behavior
for dangling constraint-type references remains open.

## Customer deletion

The C# `CrudCustomerAppService.DeleteAsync` disables only multi-tenancy, then
deletes matching non-deleted tickets and contracts through repositories,
physically deletes all customer profiles, and calls the base soft-delete for
the company profile. The Nest route keeps those entity delete modes and performs
the operations in one transaction. It also clears restrictive historical FK
references before profile deletion.

HTTP integration verifies that a tenant user is denied (`403`) by the host-only
`CustomerManagement.Delete` permission and exercises the host delete path:
tickets/contracts are soft-deleted, profiles are physically removed, company
and ABP tenant rows are marked deleted, restrictive references are cleared,
tenant users are disabled, old sessions stop authenticating, and one
`tenant.deleted` job plus `CustomerDeleted` audit row are recorded.

The delete implementation remains partial for parity audit. The C#
`TenantDeletedDistributedEventHandler` listens for `EntityDeletedEto<TenantEto>`
and hard-deletes the `TenantProfile`; that is a separate tenant-lifecycle event,
not an effect emitted directly by `CrudCustomerAppService.DeleteAsync`, whose
base call only soft-deletes the company profile. Nest's durable `tenant.deleted`
job publishes the configured RabbitMQ routing key with the `Entity.Id` envelope
expected by that handler. The new-stack consumer records the message in its
inbox and idempotently hard-deletes the local profile, matching the C# handler.
The delete and inbox insert share one transaction: a restrictive foreign-key
failure rolls both back, so RabbitMQ delivery can retry after dependencies are
removed. The publisher waits for broker confirms and routes the event as
mandatory; an unrouted event is retried through the job queue.

This verifies the bridge shape from source, not a live RabbitMQ delivery. User
deactivation, stamp rotation, session revocation, audit logging, and deleting
the ABP tenant remain additional Nest lifecycle behavior beyond this C# service
method; the row stays partial until runtime delivery and the expanded tenant
deletion contract are verified end to end.

## Customer creation

C# `CreateCustomer.cshtml.cs` and `CreateCustomerModal.cshtml.cs` create an
`AbpTenant` using a generated GUID string as its name, then call
`CrudCustomerAppService.CreateAsync` with the tenant ID, company DTO fields,
and `IsActive=true`. The application service inserts the `TenantProfile`,
creates the `Клиент` role and 11 grants, and inserts four contract statuses in
the caller's unit of work. Nest editor creation now maps the same company fields,
including `Description`, uses an active profile and a separate generated tenant
name, seeds the same role/grants and status codes, and commits them atomically.
The full-page creation editor requires an initial contact with full name, job
post, email, login, and password. Its API rejects a missing contact, blank job
post, and email equal to password before starting the tenant transaction;
phone and birthday remain optional. Contact registration assigns the same
tenant client role.

The legacy page's tenant insertion raises `EntityCreatedEto<TenantEto>`; the
page also inserts its `TenantProfile` before completing the same unit of work,
so the source `TenantCreatedDistributedEventHandler` can see an existing profile
when the event arrives and catches/logs the duplicate insert. Nest queues the
matching `tenant.created` envelope as an outbox job, and its consumer skips an
already-present profile idempotently. `TenantProfile` does not implement
`IMultiTenant`, so the C# current-tenant scope does not filter this insert in
the target's shared database. The staging audit records two RabbitMQ
`tenant.created` deliveries; the disposable PostgreSQL test checks that the
outbox carries the same tenant ID and name and verifies the consumer's
catch-and-log behavior for a failed insert. The updated savepoint handling has
not been rechecked on staging.

Status titles follow the same English and Russian resource strings. Nest resolves
UI culture from `ui-culture` / `culture` query parameters, then the ABP culture
cookie, then weighted `Accept-Language`, with Russian as the default. The Next
proxy forwards only the accepted language and supported culture cookies; the
query string is preserved. Unit tests cover provider precedence and weighted
headers. PostgreSQL HTTP tests confirm Russian defaults, English via
`?culture=ru&ui-culture=en` even when the header prefers Russian, and English
via `?culture=en` on the standard customer create route. Creation with and
without contact, DTO field updates, host create permission, tenant denial, and
invalid-address rollback are covered in the disposable integration suite.

The legacy full-page `CreateCustomer` name parser is now reproduced in Nest:
periods become word separators, whitespace is collapsed, and the original
four-or-more-token middle-name loop is preserved (including its legacy
concatenation/omission behavior). The new editor contact password field also
has the source show/hide affordance and 12-character generator with all four
configured classes. Unit coverage exercises FIO edge cases and generated
password classes. Nest now preserves the legacy `CreateCustomerModal` server
contract at `POST /customers/compact-modal`: it defaults login to admin email,
allows an unnamed account, rejects email equal to password, provisions tenant,
profile, statuses, role/grants, identity and lifecycle job in one transaction,
and returns NoContent. When legacy password encryption is configured, it also
stores the encrypted password property on the customer profile. PostgreSQL
integration verifies those effects. The live customer directory now has a
separate compact dialog with the legacy fields, required company values,
email/password equality validation, pending/error/success states and responsive
layout. It is shown only when both `CustomerManagement.Create` and
`EmployeeManagement.Create` grants are present; Nest enforces both grants
independently. Frontend 108/108 tests, typecheck, targeted ESLint and disposable
PostgreSQL integration pass. Integration verifies tenant denial, 204 response,
no-name/email-as-login projection, localized statuses, role grants, optional
legacy password encryption, lifecycle job and validation rollback.
Authenticated headless-Chrome UI-to-PostgreSQL verification confirms the live
list exposes the button to a host admin, valid form submission returns 204,
displays success and reloads the created organization. SQL confirms the admin
email/login, unnamed identity and profile, four localized statuses, client role
and 11 grants, and tenant-created outbox job. The Razor form's optional contact
email is plain text; an invalid-looking value was accepted and stored. Equality
is rejected in the UI with no API call, Escape closes the dialog, desktop
geometry is centered at 960×635 on 1920×1670, and a 390×844 mobile viewport has
one column and no horizontal overflow. The button gate is unit-tested against
missing permissions and either permission in isolation; a PostgreSQL HTTP test
also creates a host account with only `CustomerManagement.Create`, confirms the
other grant is absent, and verifies Nest returns 403. Tenant actors are likewise
denied. Exact old Bootstrap modal geometry/states remain open; the compact modal
is not in the confirmed NEW Figma flow. The separate full-page editor remains
distinct and requires the legacy initial contact fields.

## NEW Figma client creation form (`370:14382`)

The form now includes the visible organization, region, subordinate, contact,
responsible-manager and note fields. At the Figma frame's 1920×1670 viewport, the
panel measures `(x=240, y=203, width=1650)`; ordinary fields span `x=549..1680`,
and the subordinate input plus control spans `x=549..1708`. The subordinate
control searches the server-side customer list after two characters, offers
existing records, and permits adding only one unambiguous exact name match;
this follows the Nest DTO, which persists `subordinateIds` rather than arbitrary
names. The edit-form response includes display names for saved subordinate IDs.
Backend tests verify that the IDs persist and the names round-trip.

Verification on 5 December 2026: frontend tests pass 96/96, TypeScript, targeted
ESLint and production build pass; backend unit tests pass 104/104 and disposable
PostgreSQL HTTP integration tests pass 48/48. Browser review covers 1280, 950,
650 and 390 px widths; the page has no horizontal overflow and the form
collapses to one column on narrow screens. An authenticated UI submission
returned `201` from `POST /api/nest/customers/editor`, then opened the new
customer profile. A direct query of the isolated PostgreSQL database confirmed
the tenant, long/short names, address, contact profile, and contact identity.
The row stays `partial`: broader Figma-state parity remains open, including the
legacy full-page requirement to provide a contact before creation.
## Contact profile assignment

The C# `UpdateContactUserProfileAsync` method disables the multi-tenant filter,
loads the company by tenant ID, resolves the supplied customer profile ID, and
assigns the relation; a `null` or unknown ID clears it. The Nest direct contact
route now globally resolves profile IDs and silently no-ops for a missing
company, matching C#. The customer editor remains a separate, company-scoped
workflow. Disposable PostgreSQL integration checks cross-tenant assignment,
null/unknown clearing, missing-company behavior, and no extra security log.
Matrix remains partial for complete editor/Figma parity.
## Responsible manager assignment

The active customer editor accepts a responsible manager selected from the
`EmployeeProfile` specialist catalog. The C# dedicated
`UpdateResponsibleManagerByTenantIdAsync` method is protected by
`CustomerManagement.Edit`, disables the multi-tenant filter, globally resolves
the company ID, and silently does nothing when it is missing. Nest exposes
`PUT /customers/:id/responsible-manager` with the same global update, null-clear,
and missing-company no-op behavior. Integration checks permission denial,
cross-tenant assignment by a tenant user with the grant, clearing, and no-op.

The old Details POST separately counts live company assignments for the previous
manager, removes the global `Ответственный менеджер` role only after the final
assignment, grants that role to the new manager, and then updates the FK. Nest
performs corresponding role changes in the customer editor transaction. Role
grant/removal integration coverage exists; full Details-page sequence and
Figma interaction parity remain open.
## Customer contract list

`GetContractsByCustomerIdAsync` filters by customer ID, trimmed contract-name
substring, strict `ContractStartDate > SearchContractStartDate`, strict
`ContractFinishDate < SearchContractFinishDate`, and exact status ID. It orders
by status title for the two special sort strings, otherwise uses dynamic sort,
and defaults a zero page size to 10. C# soft-delete filtering excludes deleted
contracts. Nest uses matching predicates and relation projection; PostgreSQL
integration checks the combined filters, service-package/status/name fields,
pagination, and exclusion of a soft-deleted contract.

The React customer tab exposes those three supported filters in a collapsed
panel. The status-options endpoint scopes the catalog to the selected customer
and requires `CustomerManagement.Get`, matching the page's read grant without
adding the `Contract.Get` grant required by the global contract catalog route.
The date controls send the same date-only criteria; Nest retains the legacy
strict `>` start and `<` finish comparisons.

Authorization integration verifies `CustomerManagement.Get` denial before a
tenant user grant and success for its own contract list after the grant. Tenant
actors requesting another customer now receive an empty page because C# keeps
`Contract`'s `IMultiTenant` filter; host queries disable that filter and do not
require a TenantProfile row. PostgreSQL integration checks both boundaries and
a missing TenantProfile. It also checks that exact start and finish timestamps
are excluded, values on the matching side of each strict boundary are included,
and `statusTitle asc` / `statusTitle desc` match SQL ordering across contracts
with different statuses. The same fixture checks both ascending and descending
order for every sortable column in the legacy customer contract table: name,
start date, finish date, and status title. The legacy DTO accepts arbitrary
valid entity sort fields, but UI-triggered sorts are the covered migration
surface; matrix remains partial for dynamic-sort edge cases.

The React customer tab exposes those three supported filters in a collapsed
panel. The status-options endpoint scopes the catalog to the selected customer
and requires `CustomerManagement.Get`, matching the page's read grant without
adding the `Contract.Get` grant required by the global contract catalog route.
The date controls send the same date-only criteria; Nest retains the legacy
strict `>` start and `<` finish comparisons.

The disposable HTTP integration suite verifies the status catalog contains the
selected customer's statuses only, returns no cross-customer status records, and
remains protected by `CustomerManagement.Get`. Frontend query tests verify the
legacy parameter names, trimming, page offsets, and omission of empty filters.

## Customer user creation continuation

`CreateWithIdentityUserAsync` is used by the legacy customer-user creation page. The Nest route provisions the Identity user and profile in a transaction, keeps the Identity address `login@kv.system` separate from the profile's submitted email, assigns the client role, stores the ABP-compatible encrypted password, and leaves address/note unset during account creation just as the old caller does. Disposable PostgreSQL integration now asserts the persisted profile and identity state.

The legacy public `CreateAsync` method has no Razor/page caller, but it is exposed through ABP conventional application-service controllers. The Nest compatibility API now exposes `POST /users/customer-profiles` for creating a profile against an existing Identity user. The route is host-only, copies the legacy profile fields and audit creator, and does not modify Identity, email, roles, or events. Integration uses the HTTP endpoint and verifies host success plus tenant-side denial. Direct endpoint response and validation edge behavior still need a field-by-field comparison with ABP's generated endpoint.

`CreateEmployeeModal` now has a matching create flow at `/customers/:id/users/new`: one required FIO field is split using the original literal-space rule; job title, email, login, and password remain required. Manual passwords require at least 10 characters, and the password generator creates 12-character values containing lowercase, uppercase, numeric, and special characters. The old server's global Identity settings require only one lowercase character and disable digit, uppercase, and special-character requirements. The customer-specific Nest DTO now enforces the form's 10-character minimum while preserving those relaxed Identity rules; PostgreSQL HTTP integration rejects a 9-character password and accepts a 10-character lowercase-plus-digit password. The form supports show/hide, creates through the permission-checked Nest route, and preserves optional avatar upload after account creation. Frontend tests cover FIO splitting (including repeated spaces) and generated password classes. The legacy form's exact modal layout and browser behavior still need Figma comparison.

The NEW Figma node for `Новый пользователь` is `419:16112`. The screen includes a client summary beside the form (INN/KPP, address, phone, email, website, client description, service packages); the create page now renders that summary from the customer DTO in a responsive right column. Figma shows an add-phone control, while the legacy Identity/profile contract and database store one `PhoneNumber`; adding multiple numbers would require a product/storage contract and is not inferred. Exact interaction parity, field ordering/styling, and live browser rendering remain open.


## Public client profile Figma parity

The NEW profile frame `131:17454` is implemented in the portal view and read from
`GET /portal`. The profile header and contract table now follow the Figma layout:
83px avatar, split display name, separate contract start/end columns, filter
trigger for the legacy contract-name search, and an initially expanded active
contract. Monthly rows are chronological and localized; a summary row aggregates
used/max values by constraint type from monthly constraints. Unit tests cover
month order, locale and aggregates. The Figma frame also shows colleague last-seen
time, but the legacy `GetColleaguesByIdentityUserIdAsync` path and profile DTO do
not provide that value; source/data availability remains open. Browser walkthrough
and exact responsive rendering remain unverified.

## Customer user profile event action

Legacy `DetailsEmployee.cshtml` shows `+ Событие` for an authenticated operator.
`EmployeeDetailsTicket.js` opens `CreateEventModal`; its GET defaults the date to
`Clock.Now.Date`, and its POST maps title, description, date and the profile's
tenant into `CreateEventInTicketDto`. `EventAppService.CreateEventAsync` inserts
the event without a separate calendar permission. The Figma NEW profile frame
`407:15032` also visibly includes the `+ Событие` action.

The new customer-user profile exposes the same action and modal fields. Its
`POST /customers/:id/users/:userId/events` route requires `EmployeeManagement.Get`,
the grant used to open the legacy profile, confirms that the profile belongs to
the route organization, and derives `TenantId` from that verified organization
instead of trusting the hidden form field. It stores `EventType=None`, a null
`TicketId`, empty `ExtraProperties`, event date and creator audit data. This
preserves the successful workflow while closing the old hidden-tenant-ID
tampering gap.

Disposable PostgreSQL integration verifies the stored fields and checks 401 for
anonymous requests, 403 without `EmployeeManagement.Get`, and 404 for an unknown
profile. The Figma frame confirms the action but not the open modal state. The
profile route now has a distinct read mode with the summary, organization
sidebar and ticket table; edit/create stays in a separate form mode. The table
queries by linked `IdentityUserId`, organization and paging/search criteria, and
the backend event action keeps the creator and tenant server-derived. At the
time of the original audit the Figma online indicator and rating control were not yet
implemented; the later sections below record the Figma-derived extensions and
their current contracts. Open: browser walkthrough, ticket-list source/caller
parity, event-modal state comparison, and exact responsive visual comparison.

Follow-up source audit at that time: `CustomerUserProfile`, `CustomerUserProfileDto`, and the
profile app service contain no last-seen or user-rating state. The only legacy
`Rating` belongs to `Ticket` and is read/written by the public ticket-feedback
flow; there is no user-level aggregate or relation. The legacy ticket details
page shows a static `status_online_false` marker, not live presence. In NEW Figma
`Оценить пользователя` (`419:16327`) is exported as an anchor without an `href`
or destination. Subsequent Figma inspection confirmed its action via comment
`1975579298` and the modal `419:16303`; the later extension sections below
document the resulting implementation. User-level rating and live presence are
not represented as legacy parity.

## NEW Figma: users of a customer

The NEW frame `398:13640` shows columns for account status, full name, job title, activity direction, actualization date, and rating. The customer user list displays those columns in that order: `IsActive`, composed full name, `JobPost`, an empty marker for activity direction, `CreationTime`, and average customer-user rating stars. `TenantProfileDisplayName` is the customer name and is not substituted for per-user activity direction. The list still requires `EmployeeManagement.Get`; deletion and create actions remain grant-gated.

The separate NEW user profile frame `407:15032` shows profile-rating stars. Figma comment `1975579298` says that clicking them opens a comment popup; modal frame `419:16303` contains a five-star selection, a comment field, and a submit action. The legacy server has only ticket-level ratings and no customer-user rating model. A profile-rating persistence/aggregation contract is therefore a Figma-only extension. It has since been implemented separately from ticket ratings; browser comparison and non-user tabs remain open.

Correction after inspecting the Figma labels against the legacy DTO: `TenantProfileDisplayName` is the customer organization name, not a per-user activity direction. Its separate activity-direction cell is empty because no `ActivityTheme` field exists. The initial text-only inventory missed the visible `Рейтинг` column; the screenshot fetched on 4 December confirms it is present in `398:13640` and it is now implemented separately from the profile-header rating.

## NEW Figma profile rating extension

The Figma user profile (`407:15032`) shows average stars and an `Оценить пользователя` action. File comment `1975579298` says that clicking the stars opens the comment popup; modal `419:16303` shows a five-star input, optional comment and submit action. The old server has no customer-user rating DTO or persistence; its `Ticket.Rating` rates individual requests and remains separate.

Added the Figma-only extension: `CustomerUserRatings` stores a 1–5 score and comment per customer profile/reviewer; a reviewer can update their own entry; profile display uses the arithmetic mean. Host/staff access uses `EmployeeManagement.Get` to read and `EmployeeManagement.Edit` to submit. Customer users cannot submit through the protected route and self-rating is rejected. This aggregation and overwrite rule are implementation assumptions from the Figma form and are flagged for product confirmation; they are not represented as legacy parity.

On 4 December 2026, Figma MCP successfully returned the screenshot and context
for `419:16303`. The dialog uses a 330×267 px frame, `#EEF1F6` background,
`#828282` 1 px border, 5 px radius, five stars, optional comment and a 141×28 px
submit button. `customer-users.css` now sets the frame's background, border,
radius and shadow explicitly instead of inheriting the generic panel surface.
Responsive/browser screenshot comparison remains open. The modal now uses the local Figma star, close and resize assets at their frame dimensions, with keyboard-operable star selection. TypeScript check, targeted ESLint, all 99 frontend tests and the Next.js production build passed on 5 December 2026. ESLint reports two non-blocking `@next/next/no-img-element` warnings in the existing Figma asset markup. Browser screenshot comparison remains open.

The customer user table now gets a page-sized rating aggregate from the existing
`CustomerUserRatings` table. Nest groups only the profiles in the current page
and returns `averageRating` and `ratingCount`; the UI renders five stars in the
Figma `Рейтинг` column and marks unrated rows with accessible empty stars. The
profile ratings and ticket ratings remain separate.

The same session returned a screenshot for profile frame `407:15032`. Its right
column is an organization summary: INN/KPP, organization address/phone/email/site,
network edition, organization note, package badges and subordinate links. The
previous implementation incorrectly used the individual user's city for the
organization address and showed unrelated organization status/owner fields.
The profile now reads network-edition and subordinate IDs from the existing
`GET /customers/:id/edit-form` metadata, resolves subordinate names through the
customer directory, and renders the organization DTO fields in Figma order.
External site links are restricted to HTTP(S). Responsive/browser screenshot
comparison remains open.

## NEW Figma presence indicator

Frame `407:15032` also shows an online label in the customer-user profile. The
legacy `status_online_false` marker is static and the profile DTO has no
presence contract, so live presence is a Figma-derived extension. Added
`backend.user_presence`, updated by both the new hashed-session and legacy
`NextSessions` authentication paths, with writes throttled to once per 30
seconds per user. `GET /customers/:id/users/:userId` exposes `isOnline` and
`lastSeenAt`; online means activity in the preceding five minutes. The profile
shows online, last-seen time, or no recorded activity. The five-minute window
is an explicit implementation assumption because Figma does not define a
timeout. Disposable PostgreSQL HTTP integration covers online and stale
presence; Prisma deploy verifies the additive migration. Browser/responsive
visual review remains open.

The customer-user summary now renders `LastModificationTime` as the actualization
date and falls back to `CreationTime` before the first update. The separate
Figma "cabinet setup date" has no field in the legacy user/profile contract and
continues to show an unavailable value pending a real source.

## Customer and customer-user edit modals

`EditCustomerModal` loads the organization by ID and saves its short/long name,
address, display name, site, contract email/phone, description, INN/KPP and notes
through `CrudCustomerAppService.UpdateAsync`. The new `/customers/:id/edit` editor
saves organization data and also manages region, manager, contact profile and
extra properties. Its edit mode now loads and saves the legacy `DisplayName` field;
create mode keeps the legacy default `DisplayName = ShortName`. The old modal's
contract email is an unvalidated string; the editor API and control now preserve
that behavior. PostgreSQL integration verifies the display-name round-trip and
stores a non-email contract value. Other field-level behavior and Figma/browser
modal parity remain open. The old
modal requires `Customer.Profiles.Edit`; the new editor requires
`CustomerManagement.Edit` and enforces customer tenant scope, while the old
TenantProfile lookup is global by ID.

`EditEmployeeModal` displays profile fields but its POST never calls the profile
update service; its avatar file input is commented out. The separate
`DetailsEmployee` form is the actual old profile edit path. The new customer-user
profile edit mode implements that functional path and supports avatar upload.
The modal's no-op behavior is source-confirmed; permission and tenant scope are
stricter in the new update route. Both modal operation pairs remain partial in
the migration matrix pending field-level and Figma/browser checks.

## Customer-user avatar storage

`CustomerUserProfilesAppService.UploadAvatarAsync` has no method-level grant and
disables the multi-tenant data filter; its only page caller is
`EditEmployeeModal`, whose file input is commented out in Razor. Its ABP route is
preserved at `POST /api/app/customer-user-profiles/upload-avatar/:profileId`.
It accepts the `request` multipart field without image/type/size validation,
finds the profile globally, uses the caller's unchanged tenant context for the
public S3 key, and leaves the prior blob in storage. The active customer-user
editor uses a separate profile-ID route that checks the URL tenant and limits
uploads to PNG/JPEG/WebP up to 5 MB; this Figma-driven flow does not replace the
legacy compatibility operation.

The Nest upload writes object bytes before opening the metadata transaction and
queues cleanup when replacing an avatar. Its compensation also covers a failed
S3 PUT that stored bytes before returning an error. Disposable PostgreSQL + HTTP
S3 integration injects both a metadata insert failure and a post-write S3 PUT
failure; it confirms HTTP 500, preservation of the old avatar ID, deletion of
the first failed object's bytes, and a durable `file.delete-if-unreferenced`
job when compensation DELETE also fails. The test verifies that job's tenant,
container and file ID payload. A separate worker integration test covers the
same cleanup job kind and retry/backoff behavior, but does not consume that
specific HTTP-created job row. The legacy route is checked with a tenant caller without
edit grants and with a host caller addressing a tenant profile: it preserves
raw bytes, metadata, caller-context S3 key, and no-cleanup behavior. The 5 MB
boundary and real object storage/worker outage rehearsal still need verification.

The legacy `DefaultS3BlobNameCalculator` uses `host/{fileId}` when the caller has
no tenant and `tenants/{tenantGuid:D}/{fileId}` otherwise; the custom provider
does not rewrite blob keys. The new public-storage `objectKey` uses the same
prefix and ID convention, and the HTTP integration assertions inspect both the
tenant and host keys. This verifies key-layout parity. Bucket-name parity is a
separate deployment requirement: legacy defaults to normalized `kv-public`
unless `S3:Containers:kv-public:Name` overrides it. Both new S3 adapters now
default the public bucket to `kv-public`; `S3_PUBLIC_BUCKET` must still be set
explicitly when legacy uses a custom bucket. A matching key in a different
bucket does not expose old objects.

## Customer-user phone fields in Figma

NEW Figma node `419:16112` includes an add-phone control on the customer-user
form, while `CreateWithIdentityUserAsync` and `CustomerUserProfilesAppService`
store one `IdentityUser.PhoneNumber`. The new UI supports ordered add/remove
rows in create and edit mode. This is a Figma-driven extension, not legacy
server parity: the first value stays in `AbpUsers.PhoneNumber` for existing
callers and additional values are stored in the profile's ABP-compatible
`ExtraProperties.PhoneNumbers` JSON property. GET falls back to the Identity
column for profiles without the extension. Updating through the old single
`phoneNumber` contract clears the extension list even when the request omits the
phone field, matching legacy replacement behavior; unrelated profile
properties, including `EncryptedPassword`, remain intact.

The customer-user create/read/update API contract and Figma field order have
frontend tests. PostgreSQL HTTP integration verifies multiple-number
create/read/update, Identity projection, `PhoneNumberConfirmed = false`,
single-number backward compatibility, omitted-phone clearing and preservation
of encrypted password.
Figma pixel comparison and authenticated browser walkthrough remain open; the
create and profile update matrix rows therefore stay `partial`.

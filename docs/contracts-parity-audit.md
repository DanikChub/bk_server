# Contract domain parity audit

Sources: `KV.Server/src/KV.Server.Application/Contracts/`, the contract DTOs,
domain entities, permission definitions, current contract screens under
`frontend/src/views/backend/ui/live-directories.tsx`, and the NestJS module in
`backend/src/contracts/`.

## Ported routes

| Legacy method | Behavior and permission | NestJS route | Current status |
| --- | --- | --- | --- |
| `CrudContractService.GetListAsync` | Host can filter all nondeleted customers; tenant requests are scoped to their own tenant. Supports manager, active/status, name, dates, package and customer-name filters; paged; default creation-time descending. Requires both class-level `Contract` and method-level `Contract.Get`. | `GET /contracts` | Main filters, paging and allow-listed sorting implemented. Package-name sorting uses the first linked package in association-key order; generated legacy SQL is unavailable, so that ordering remains an inference. |
| `CrudContractService.GetAsync` | Contract with status and customer profile. Requires both class-level `Contract` and method-level `Contract.Get`. | `GET /contracts/:id` | Implemented with status, customer, packages, settings and tags. Route now checks both permissions; tenant contract lookup is scoped to the current tenant. |
| `CrudContractService.CreateAsync` | Resolves a status for the provided customer tenant and inserts a contract. Requires both class-level `Contract` and method-level `Contract.Create`. | `POST /contracts` | Implemented; verifies customer and tenant-owned status, writes audit fields. Route now checks both permissions. Request contract currently requires a status ID or code. |
| `CrudContractService.UpdateAsync` | Updates mapped contract fields, including `CreationTime` on the customer contract editor. Requires both class-level `Contract` and method-level `Contract.Edit`. | `PUT /contracts/:id` | Core fields and the editable customer-portal registration date are implemented; an omitted `creationTime` preserves its stored value. Route checks both permissions. Remaining AutoMapper field/default and error-response behavior still require audit. |
| `CrudContractService.DeleteAsync` | ABP soft delete. Requires both class-level `Contract` and method-level `Contract.Delete`. | `DELETE /contracts/:id` | Implemented as soft deletion with deleter/time fields; route now checks both permissions. Related file and ticket behavior still requires parity review. |
| `CrudContractService.UpdateMaxConstraintAsync` | Inserts or updates one contract limit. Requires both class-level `Contract` and method-level `Contract.Edit`. | `POST /contracts/:id/limits` | Implemented with missing-setting insert and existing-setting update; route now checks both permissions. |
| `CrudContractService.UpdateDetailsAsync` | Replaces the first linked package if a package ID is supplied; null is a no-op. Missing/soft-deleted contracts also return successfully without a write. The method disables `IMultiTenant`; new link dates are copied from the contract. Requires both class-level `Contract` and method-level `Contract.Edit`. | `PUT /contracts/:id/service-package` | Nest preserves null and missing/soft-deleted contract no-ops, disables tenant scoping for this legacy operation, validates the target package before mutation, and replaces the first link atomically using the contract's dates. HTTP integration verifies no-op/no-link for a missing contract, null preservation, invalid-ID rollback, replacement and copied dates. The legacy method also accepts tags and constraint types but ignores them. |
| `CrudContractService.GetTagListByContractIdAsync` | Lists tags for a contract. Class-level `Contract` permission. | `GET /contracts/:id/tags` and detail projection | Implemented. |
| `CrudContractService.CreateTagByContractIdAsync` | Reuses the first tag whose name contains the raw submitted text, otherwise creates one with that exact value, then attaches it. Requires both class-level `Contract` and method-level `Contract.Edit`. | `POST /contracts/:id/tags` | Raw substring, whitespace and empty-string semantics are preserved; route checks both permissions and transactionally attaches the tag. Added integration coverage for substring reuse and whitespace preservation. |
| `CreateServicePackageModal` `OnGetAsync` / `OnPostAsync` | Loads the global package selector under `Contract.Get`; on submit reloads the contract and attaches the selected package using the contract's start and finish dates. The application service also requires `Contract.Create`. | `GET /catalogs/service-packages`; `POST /contracts/:id/service-packages` | The detail form now selects only a package. Nest derives association dates from the persisted contract and ignores optional date fields sent by old target clients. PostgreSQL integration verifies both ordinary and reversed compatibility payload dates cannot override contract dates. Exact modal Figma state and authenticated browser comparison remain open. |
| `CrudContractService.DeleteTagByIdAsync` | Deletes the contract-tag link for a tag. Class-level `Contract` permission. | `DELETE /contracts/:id/tags/:tagId` | Implemented, scoped to the contract. |

The legacy `Customers/CreateTagModal` only prefills the contract ID and posts the
tag text unchanged. The new detail form is integrated into the contract page;
Figma node `449:1381` is the contracts list and does not show the detail form or
modal state. Browser comparison of the authenticated contract page remains open,
so the two Razor page operations are `partial` in the parity matrix.
| `ContractsAppService.GetContractListByTenantIdAsync` | Tenant contract list, filters by contract name, defaults to `CreationTime DESC`, and returns status title and package relations. The Profile page passes total count as `take`, so it displays all contracts at once. | Client portal snapshot | Profile contracts now query every non-deleted contract for the authenticated tenant in creation-time order and include the localized status title. The UI searches contract names only; date-window state and percentage match the Razor calculation. Integration/unit tests cover localized status projection, order, date boundaries, integer truncation and search behavior. Figma visual comparison and exact aggregate-settings ordering remain open. |
| `ContractsAppService.GetContractAsync` | Contract by ID plus packages. `Contract.Get` | `GET /contracts/:id` | Covered by detail route. |
| `ContractsAppService.GetServicePackagesByContractIdAsync` | Packages joined to a contract. | `GET /contracts/:id` | Covered by detail projection. |
| `ContractsAppService.GetCountContractsByTenantIdAsync` | Count non-deleted contracts for a tenant; consumed with the paged profile list. | `GET /customers/:id/contracts` response `totalCount` | Covered by the paged response used by customer details. The legacy profile page's separate count call is no longer needed by that UI. |
| `ContractsAppService.GetListContractByTenantIdAsync` | All non-deleted contracts for a tenant, without a date/status filter or pagination; each contract includes its service packages. The old draft-edit page sorts by finish date; it renders a hidden ID only when the unfiltered catalog has exactly one contract. With several contracts the ID remains empty and the service selects the latest-ending contract. No method-level permission attribute. | `GET /contracts/tenants/:tenantId/all`; draft metadata in portal snapshot | The compatibility route remains an authenticated, tenant-scoped array. The portal separately derives the legacy hidden ID (only for a one-row catalog) and whether the latest-ending contract is expired; it does not render a contract selector on draft edit and does not require `Contract.Get`. Integration checks a future-start, `complete`-status latest-ending contract is unavailable to new compose, blank draft publication selects it, and monthly type/section counters increment. |
| `ContractsAppService.GetListActiveServicePackagesByTenantIdAsync` | Deduplicates by package name across contracts for a tenant; does not filter contract dates. ABP soft-delete filter remains enabled. The query has no specified order, so the first package ID for a duplicate name is unspecified. C# grouping keeps SQL `NULL` distinct from the empty string. | `GET /contracts/tenants/:tenantId/service-packages` | Filters soft-deleted contracts, groups by name using the first returned link, preserves `null` separately from `""`, and leaves ordering unspecified like the source; PostgreSQL integration verifies deleted-contract exclusion and the null/empty distinction. This remains separate from the customer profile's date-filtered package projection. |
| `ContractsAppService.GetListNotActiveServicePackagesByTenantIdAsync` | All catalog packages whose IDs are absent from the name-deduplicated active list, not absent from every link. A second linked package with a duplicate name can appear inactive if it was not the ID retained by `First()`. | `GET /contracts/tenants/:tenantId/inactive-service-packages` | Nest subtracts IDs from the active name-deduplicated projection; PostgreSQL HTTP integration verifies the duplicate-name edge and a package linked only to a soft-deleted contract is inactive. |
| `ContractsAppService.GetContractByTicketIdAsync` | Ticket contract or latest-ending contract for ticket's tenant. `Contract.Get` | `GET /contracts/by-ticket/:ticketId` | Implemented with ticket tenant scoping and latest-finish fallback. |
| `ContractsAppService.CreateContractServicePackageAsync` | Inserts package link with the supplied start/finish dates without range-order validation. `Contract.Create` | `POST /contracts/:id/service-packages` | Nest stores the explicit dates unchanged, including a reversed range as the C# method does; HTTP integration verifies persisted values and confirms that the database trigger refreshes both contract and tenant ServicePackagesData projections. Replacement and deletion flows now verify their corresponding cache updates through HTTP. Contract unlink is `DELETE /contracts/:id/service-packages/:packageId`. Legacy active-package reads use contract dates and do not filter by the link's dates. |
Contract detail action visibility now follows the same grants as the corresponding Nest/legacy methods: edit and limit forms require `Contract` + `Contract.Edit`; adding a linked package requires `Contract.Create`; contract/package deletion requires `Contract.Delete`; tag creation requires `Contract` + `Contract.Edit`; tag deletion requires `Contract`. Controls remain hidden while `auth/me` is loading or if the grant is absent. A frontend unit test covers read-only, package-create, edit and delete grant combinations.

| `ContractsAppService.GetFirstActiveContractAsync` / `GetListActiveContractByTenantIdAsync` | Date range contains `Clock.Now`, status code is `in progress`, newest start date first. `Contract.Get` | `GET /contracts/active` and `/contracts/active/first` | Implemented. |
| `ContractsAppService.GetListServicePackagesAsync` | Lists the service-package catalog. `Contract.Get` | `GET /catalogs/service-packages` | Implemented. |
| `CrudContractStatusService` list/get/by-code/create/update/delete | Status catalog CRUD; status-specific permissions for CRUD. | `/contract-statuses` CRUD; `/catalogs/contract-statuses` read | Implemented with `ContractStatus.*` rights and tenant scoping. The legacy management screen is now available at `/contract-statuses` with title sorting, 10-row paging, grant-gated actions, source form limits and delete confirmation; its NEW Figma state is absent, so visual parity is not claimed. |
| `CrudServicePackageService` list/get/create/update/delete | Service-package catalog CRUD; CRUD methods require `ContractStatus.Create/Get/Edit/Delete`. `ToListAsync`, `GetListServicePacakageAsync`, `GetListServicePackageByTenantIdAsync`, and contract-link deletion have their own legacy behavior and caller grants. | `/service-packages` CRUD; `/catalogs/service-packages` read; generated compatibility routes `/app/crud-service-package/to-list` (POST), `/service-pacakage` (GET), `/service-package-by-tenant-id/:tenantId` (GET), `/service-package-by-id` (DELETE) | CRUD behavior and grants are implemented in Nest. The administration screen now reads and writes Nest directly, shows actions by `ContractStatus.*`, and the legacy Next route maps old casing, paging, and PATCH requests to Nest. Contract edit selectors continue to use the separate `Contract.Get` catalog endpoint. `to-list` and the misspelled `service-pacakage` method return the full unsorted catalog; the tenant-ID method returns the whole catalog to host and links from the first non-deleted contract to tenant principals. The generated delete method first looks up the global package, then removes only the requested contract/package link without applying a tenant predicate. HTTP integration verifies host behavior, anonymous denial, catalog output parity, and delete status/body/row removal; unit tests verify tenant scope and the first-contract projection. Razor-only callers and Figma visual parity remain open. |
| `ConstraintAppService.GetConstraintTypeBySettingContractIdAsync` | Returns every constraint type, adding zero-valued settings where absent. Requires both class-level `Contract` and method-level `Contract.Get`. | `GET /contracts/:id/settings` | Implemented as a zero-filled settings list; route now checks both permissions. |
| `ConstraintAppService.GetConstraintTypesAsync` | Lists constraint types under class-level `Contract` permission. | `GET /catalogs/constraint-types` | Implemented under the legacy parent permission. |

## Known gaps and decisions

- ABP combines the class-level `[Authorize(Contract)]` on `CrudContractService`
  with each method-level child permission. The corresponding Nest CRUD routes
  now require both grants. `ConstraintAppService` has the same class-level
  requirement, so the settings route also checks `Contract` plus `Contract.Get`.
  Integration coverage verifies denial with only the child grant and success
  when both grants are present.

- The general contract screen now reads and creates through NestJS. Creation
  supports the in-progress default status scoped to the selected customer,
  package assignment, dates, the existing-tag multiselect, and the five named
  constraint limits from the old modal. The customer list uses the legacy
  unpaged `TenantProfileManagement.GetTenantProfileListAsync` equivalent and
  ShortName ordering. Both customer-specific and general forms share the old
  separate-write sequence, including partial persistence on later failure.
  Two frontend unit tests cover its payload, order, limits and partial-failure
  behavior; a complete browser-to-PostgreSQL walkthrough, precise Razor modal
  geometry and Figma states remain open. The legacy report export still uses
  the Next.js API.
- Contract details now support core editing, soft deletion, package add/remove
  with dates, tag add/remove, and zero-filled limit editing through NestJS.
  The list exposes name, date, status, customer, package and manager filters,
  plus the main supported sort fields. The legacy active/inactive filter is now
  exposed in the UI and retains its source semantics: `active` means status code
  `complete`, while any other nonempty value means status code not `complete`.
  When both this filter and an explicit status ID are passed, the explicit status
  wins, matching the order of the legacy LINQ predicates. Unit and HTTP integration
  checks cover both values and this precedence. The service-package-name sort now
  reads the first linked package by the association's composite-key order, then
  sorts by its name in either direction; contracts without a package sort as SQL
  Server nulls do. HTTP integration covers ascending/descending order, multiple
  packages on one contract, and an unlinked contract. C# uses `FirstOrDefault()`
  without an explicit order; using the composite key as the collection order is
  based on EF materialization behavior and remains an inference until the generated
  SQL from the original SQL Server provider is captured. Authoring operations for
  imported archive/draft flags are not present in the audited contract screens.
  Popular tag suggestions are wired to the contract creation form; their visual
  comparison remains open.
- The customer contract editor exposes the editable `CreationTime` field, labelled
  “Дата регистрации в ЛК”. The detail view now displays it and sends it with the
  contract update; PostgreSQL HTTP integration verifies the response and persisted
  timestamp. The API treats the field as optional so callers that omit it do not
  overwrite the date.
- The old PublicWeb ticket edit-composition flow loads all tenant contracts and
  builds a sorted list, but the Razor page does not render that list as a control.
  It renders a hidden contract ID only when the tenant has exactly one contract.
  With multiple contracts, the submitted ticket has no contract ID and the
  application service selects the latest-ending contract. When publishing an
  existing draft with no contract ID, that service also increments the monthly
  type and section counters. Nest now preserves the separate new-ticket active
  picker and the legacy draft behavior, including latest-end fallback and
  counters. PostgreSQL integration verifies the multi-contract case with a
  future-start, complete-status contract. Figma details `139:456` was retrieved;
  the dedicated draft-edit state still needs a direct visual comparison.
- `ContractsAppService.GetListActiveServicePackagesByTenantIdAsync` does not
  apply date checks, unlike the similarly named customer-facing service method.
  Those two legacy behaviors must stay distinct until their callers are audited.
- Figma has a `Договоры` frame (`449:1381`) and `Новый договор` frame
  (`433:15132`). On 4 December the Figma MCP returned a screenshot and
  high-fidelity context for the create frame. The customer Contracts tab now
  opens `/customers/:id/contracts/new`, which uses the shared application shell,
  displays the client's INN/KPP, address, contacts, site, note, packages and
  subordinate organizations, and provides contract number/payer, registration
  and term dates, package, status, tags, and the five named limits. The selected
  registration date and payer are persisted by `POST /contracts`; create, package,
  tag and nonzero limit writes retain the legacy sequential side-effect order.
  The Figma frame labels the date row between start date and package selector as
  “Пакет услуг”; this implementation treats that row as contract finish date,
  based on the legacy `ContractFinishDate` model. Confirm this label mapping from
  a clearer design state before calling the visual audit complete. The exact
  browser screenshot comparison and authenticated end-to-end create flow remain
  open.

## Figma create-screen follow-up — 4 December 2026

Node `433:15132` is accessible under the current Pro/Dev Figma session. The
screen is a full customer-scoped page, not the global contract list modal. The
visual target places the contract form in the main column and customer context
in a right sidebar. The right sidebar is dynamic and uses customer and profile
metadata APIs; it does not copy the screenshot's sample company data. The form
uses the `in progress` status by default and preserves the old package, tag and
constraint write sequence. The interface and Nest create DTO additionally save
the manual registration date (`CreationTime`) and payer (`ContractPayer`) shown
in the target. These two create fields extend the old create modal, which did not
expose either field; they reuse fields already supported by the legacy contract
entity/update DTO.

Verification: frontend typecheck, targeted ESLint, production build, and
`npm run test:backend` pass (49 passed, 32 database-dependent skipped). Backend
typecheck and unit suite pass (97/97), including the create date/payer persistence
assertion. The HTTP integration scenario also creates a contract with payer and
registration date, confirms both in the response and PostgreSQL, then sends the
explicit payer during update and verifies the registration date remains intact.
`backend/tools/test-local.ps1 -Port 55641` passed 97/97 unit and 48/48 HTTP
integration tests. An omitted payer on update follows the legacy DTO replacement
semantics and clears the value; this is why the update in the integration scenario
supplies it explicitly. The customer contract helper's existing two unit tests still verify
the separate create/package/tag/limit order and partial-write behavior. Browser
interaction against PostgreSQL and rendered screenshot comparison to Figma are
not yet complete, so the matrix entry remains `partial`.

## Next contract-domain work

1. Draft metadata is now checked over HTTP for a tenant with all contracts
   expired (`draftContractsExpired=true`, no single contract ID) and exactly one
   non-expired contract (its ID is returned and expiry is false). The regression
   scenario restores every modified contract row in a `finally` block. The list
   and customer Contracts tab Figma frames are now available; the dedicated
   draft-edit frame still needs to be identified and compared.
2. Audit missing default CRUD behavior such as ABP sorting, delete cascades, and
   the legacy package-by-tenant method whose result depends on the current
   tenant context.
3. Reconcile the remaining contract filters, form states and detail states
   against the available Figma frames and authenticated browser output.

## Contract list and customer tab review — 4 December 2026

Figma NEW nodes `449:1381` (global list) and `429:13735` (customer Contracts
tab) returned screenshots and high-fidelity context in the Pro/Dev session. The
global page's six columns and toolbar agree with `Pages/Contracts/Index.js`:
status based on `ContractFinishDate`, linked client name, contract number,
package badges, date range, Excel export, 10-row initial page and client-name
ascending order. The React list implements these controls, applies the
`Менеджер Отдела Продаж` profile filter before loading any contracts (and carries
it into Excel export), and opens the contract detail route after a successful
create, matching the old modal result flow.

The customer tab shows status, contract number, package badges, start/end dates
and payer, with the company panel on the right. The table now uses those visible
columns and legacy page-size choices 10/25/50/75/100. The icon now follows the
exact customer Razor mapping: `complete` uses the green check, `in progress` the
lightning icon, `cancel` the red cross, and unknown status codes the warning
icon. The Figma sample shows check/cross states; the other two legacy states are
preserved for data outside that screenshot. The customer-tab action row still
needs a browser comparison. No authenticated browser walkthrough has been
performed yet.

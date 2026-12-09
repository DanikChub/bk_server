# Excel report parity audit

Дата: 2 декабря 2026.

`ExcelTableAppService` now runs in Nest at `/api/reports/{tickets|contracts|customers|users|statistics|customer-users}`. The current `/api/v1/reports/*` compatibility routes proxy the authenticated request to Nest; Next's direct-SQL report module was removed. The existing extra `employees` export also uses Nest.

## Coverage

- Tickets: filtered, caller-scoped rows with customer, tag, type, section,
  specialist and creation-time columns. Tag names are joined and sorted. The
  legacy page requests the first 100 filtered rows; the new page forwards the
  same filters and requests `skipCount=0&maxResultCount=100`.
- Contracts: filtered contract pages with linked package names, sorted as the
  prior Next report; start/end dates and tenant/customer name.
- Customers: the export uses `CrudCustomerAppService.GetListAsync`
  semantics, including short/full name and address filters, the `ManagerId`
  relation filter, the legacy `Search.SearchStr` parameter, and its 100-row
  maximum. SearchStr matches company name, address, INN, KPP, and region as in
  C#. The generic service ignores the separate region, package, responsible
  surname and responsible identity filter fields used by the newer directory
  UI; the report route now preserves those legacy no-op fields.
- Users and employees: the legacy user export preserves its filtered first
  100 rows and columns; the UI forwards its search, status, manager and
  advanced filters. Employee export remains an additional batched report. The
  source `Direction` field is not represented in the current data model and
  remains empty in user exports, as in the migrated directory output.
- Customer statistics exports the full range returned by the grouped statistics
  service. The legacy Excel endpoint accepted `StartPeriod`/`EndPeriod`, but
  its statistics service reset the range. On the NEW customer statistics tab,
  the date controls filter the displayed monthly rows only.
- Customer user profiles: requires an existing customer (`TenantProfile`) and
  `CustomerManagement.Get`, then exports every profile for that customer. The
  legacy query disables the tenant filter and filters only by the supplied
  customer ID, so a tenant user with that grant can export another tenant's
  profiles. The Nest report now follows that query directly instead of applying
  the customer directory's tenant scope. Names preserve the legacy
  `LastName FirstName MiddleName` interpolation, and the customer column uses
  the raw `DisplayName` (including null as a blank cell). The source's attempted
  descending order is discarded because its `OrderByDescending` result is not
  assigned.
- Contract and customer-user-profile exports read all matching rows in batches
  of 200 and cap synchronous exports at 100,000; customer export keeps the C#
  first-page limit of 100. Legacy sheets use ordinary unformatted headers and
  no frozen row, matching EPPlus defaults; the additional employee export may
  apply its own header style. All files return as private/no-store downloads.
- Endpoint permissions follow the corresponding C# method grants, including
  leaf-only `Ticket.Get` and `Contract.Get`; a request without a session is
  rejected. All seven report variants return valid workbooks with
  the expected first-column header in PostgreSQL integration.

## Evidence and remaining review

- Sources: `KV.Server/.../GenerateTables/ExcelTableAppService.cs` and former
  `frontend/src/server/modules/reports.ts`.
- `backend/tools/test-local.ps1`: 70/70 unit, 47/47 integration.
  Integration parses each generated XLSX and verifies its header, MIME type,
  attachment disposition, and unauthenticated rejection.
- Backend and frontend typechecks passed; backend formatting and compatibility
  route lint passed.
- Customer export regression: disposable PostgreSQL integration supplies the
  legacy dotted `Search.SearchStr`, parses the resulting workbook, and checks
  the dated worksheet plus the filtered customer's short name, full name, and
  address. Current customer list UI forwards its committed search to the export.
- Ticket export regression compares the XLSX row against the same one-row
  `GET /tickets` page and verifies requested `SkipCount`/`MaxResultCount` are
  respected instead of expanding the export to all filtered tickets.
- Customer-profile export regression denies the route without
  `CustomerManagement.Get`, then grants it to a tenant user and verifies the
  workbook contains a profile from another tenant with the exact legacy name,
  job title and customer display name.
- Customer export regression now verifies a tenant user with
  `CustomerManagement.Get` can export another tenant's customer row through
  the legacy generic `GetListAsync` query.
- Browser download through the authenticated web UI and comparison against
  populated legacy exports remain open.

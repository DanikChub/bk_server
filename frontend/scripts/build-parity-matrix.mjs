import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const sourcePath = path.join(projectRoot, "docs/legacy-operations.json");
const outputPath = path.join(projectRoot, "docs/migration-parity-matrix.csv");
const { operations } = JSON.parse(await readFile(sourcePath, "utf8"));

// The target is the NestJS API plus the Next.js UI. These paths are discovery hints;
// an existing directory does not prove that the matched operation has been ported.
const mappings = [
  [
    "KV.Server.Web/Pages/Tickets/GiveTicketModal.cshtml.cs",
    "backend/src/tickets/tickets.controller.ts; backend/src/tickets/tickets.service.ts",
    "frontend/src/views/backend/ui/live-ticket-details.tsx; frontend/src/views/backend/model/ticket-specialists.ts",
  ],
  [
    "KV.Server.Web/Pages/TicketSections/",
    "backend/src/tickets/tickets.controller.ts; backend/src/tickets/tickets.service.ts",
    "frontend/src/app/ticket-sections/page.tsx; frontend/src/views/backend/ui/live-catalog.tsx",
  ],
  [
    "KV.Server.HttpApi/Controllers/EmployeeAvatarController.cs",
    "backend/src/employees/legacy-employee-avatar.controller.ts; backend/src/employees/employees.service.ts",
    "frontend/src/app/EmployeeAvatar/Avatar/route.ts",
  ],
  [
    "KV.Server.Application/Tickets/",
    "backend/src/tickets",
    "frontend/src/app/tickets; frontend/src/app/client/tickets; frontend/src/app/employee/tickets",
  ],
  [
    "KV.Server.Application/Contracts/",
    "backend/src/contracts",
    "frontend/src/app/contracts",
  ],
  [
    "KV.Server.Application/Customers/",
    "backend/src/customers",
    "frontend/src/app/customers",
  ],
  [
    "KV.Server.Application/Regions/",
    "backend/src/customers/customer-editor-directories.controller.ts",
    "frontend/src/views/customers/ui/customer-editor-page.tsx; frontend/src/views/backend/ui/live-directories.tsx",
  ],
  [
    "KV.Server.Application/Extensions/DateTimeExtensions.cs",
    "backend/src/customers/customers.service.ts",
    "frontend/src/views/customers/ui/live-customer-details.tsx",
  ],
  [
    "KV.Server.Application/Employees/",
    "backend/src/employees; backend/src/users",
    "frontend/src/app/employees; frontend/src/app/users; frontend/src/app/client/profile",
  ],
  [
    "KV.Server.Domain/Profiles/EmployeeProfile.cs",
    "backend/src/employees; backend/src/users",
    "frontend/src/views/backend/ui/live-directories.tsx; frontend/src/views/backend/ui/live-employee-profile.tsx",
  ],
  [
    "KV.Server.Application/Users/",
    "backend/src/auth; backend/src/access",
    "frontend/src/app/users; frontend/src/app/client/login",
  ],
  [
    "KV.Server.Application/Profiles/",
    "backend/src/profiles",
    "frontend/src/app/client/profile; frontend/src/app/customers/[id]",
  ],
  [
    "KV.Server.Application/Inbox/",
    "backend/src/notifications",
    "frontend/src/app/notifications; frontend/src/app/employee/notifications",
  ],
  [
    "KV.Server.Application/Events/",
    "backend/src/events",
    "frontend/src/app/calendar; frontend/src/app/client/calendar",
  ],
  [
    "KV.Server.Application/Stories/",
    "backend/src/stories",
    "frontend/src/app/stories; frontend/src/app/client (home story groups)",
  ],
  [
    "KV.Server.Application/BlobStorage/",
    "backend/src/storage; backend/src/tickets",
    "frontend/src/app/tickets; frontend/src/app/contracts; frontend/src/app/client/library",
  ],
  [
    "KV.Server.Application/GenerateTables/",
    "backend/src/reports",
    "frontend/src/app/customers; frontend/src/app/contracts",
  ],
  [
    "KV.Server.Application/Calendars/",
    "backend/src/calendars",
    "frontend/src/app/client/calendar",
  ],
  [
    "KV.Server.Application/Tags/",
    "backend/src/tags",
    "frontend/src/app/tickets",
  ],
  [
    "KV.Server.Application/Template/",
    "backend/src/templates",
    "frontend/src/app/answer-templates; frontend/src/app/tickets",
  ],
  [
    "KV.Server.Application/Posts/",
    "backend/src/content",
    "frontend/src/app/client/library",
  ],
  [
    "KV.Server.Application/Bk/",
    "backend/src/content/bk-content.controller.ts; backend/src/content/bk-content.service.ts",
    "legacy generated-client API only; no Razor caller found",
  ],
  [
    "KV.Server.Migration/",
    "backend/src/migration; backend/src/cli.ts; backend/src/migration/legacy-sqlserver.ts",
    "migration tooling",
  ],
  [
    "KV.Server.Domain/OpenIddict/",
    "backend/src/oidc",
    "backend/src/oidc/oidc.controller.ts (server-rendered interaction)",
  ],
  [
    "KV.Server.Domain/Data/ServerDbMigrationService.cs",
    "backend/src/database/prisma-migrations.ts; backend/src/auth/bootstrap.ts; backend/src/cli.ts; backend/src/migration",
    "backend/tools/test-local.ps1; operator CLI",
  ],
  [
    "KV.Server.Domain/Data/NullServerDbSchemaMigrator.cs",
    "backend/src/database/prisma-migrations.ts",
    "deployment runtime",
  ],
  [
    "KV.Server.Application.Contracts/",
    "backend/src (NestJS controllers and DTOs)",
    "frontend/src/app; frontend/src/components",
  ],
  ["KV.Server.Domain/", "backend/src (domain services)", "frontend/src/app"],
  [
    "KV.Server.Domain.Shared/",
    "backend/src (shared types)",
    "frontend/src/app",
  ],
  [
    "KV.Server.EntityFrameworkCore/",
    "backend/prisma/schema.prisma; database/migrations",
    "database",
  ],
  [
    "KV.Server.HttpApi/",
    "backend/src (NestJS controllers)",
    "frontend/src/app/api",
  ],
  [
    "KV.Server.Web/Pages/Customers/CreateEventModal.cshtml.cs",
    "frontend/src/views/customers/ui/customer-user-page.tsx; backend/src/customers/customers.controller.ts",
    "frontend/src/app/customers/[id]/users/[userId]",
  ],
  [
    "KV.Server.Web/Pages/Customers/Details.cshtml.cs",
    "frontend/src/views/customers/ui/live-customer-details.tsx; frontend/src/views/customers/ui/customer-editor-page.tsx; backend/src/reports/reports.controller.ts",
    "frontend/src/app/customers/[id]; frontend/src/app/customers/[id]/edit",
  ],
  [
    "KV.Server.Web/Pages/Index.cshtml",
    "backend/src/stories/stories.controller.ts; backend/src/stories/stories.service.ts; backend/src/content/content.controller.ts; backend/src/content/content.service.ts",
    "frontend/src/app/page.tsx; frontend/src/views/backend/ui/live-shell.tsx; frontend/src/views/client-portal/ui/story-carousels.tsx",
  ],
  [
    "KV.Server.Web/Pages/Tenants/",
    "backend/src/customers/tenant-profiles.controller.ts; backend/src/customers/tenant-profiles.service.ts",
    "frontend/src/app/tenants/page.tsx; frontend/src/views/backend/ui/live-tenant-profiles.tsx",
  ],
  [
    "KV.Server.Web/Pages/Users/Birthdays",
    "backend/src/users/users.controller.ts; backend/src/users/users.service.ts",
    "frontend/src/app/users/birthdays/page.tsx; frontend/src/views/backend/ui/live-user-birthdays.tsx",
  ],
  [
    "KV.Server.Web/Pages/",
    "frontend/src/app",
    "frontend/src/app (employee/admin UI)",
  ],
  [
    "KV.Server.PublicWeb/Pages/",
    "frontend/src/app/client",
    "frontend/src/app/client (customer portal)",
  ],
  ["KV.Server.Web/", "frontend/src/app", "frontend/src/app (staff UI)"],
  [
    "KV.Server.PublicWeb/",
    "frontend/src/app/client",
    "frontend/src/app/client (customer portal)",
  ],
];

const ticketFileSource =
  "KV.Server/src/KV.Server.Application/Tickets/TicketFileAppService.cs";
const fileReadAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest streams linked S3 files and ZIPs for ticket, history, and all visible attachments. Staff detail and client portal download actions call /api/nest; client attachment metadata comes from the Nest portal snapshot. The legacy /api/v1 tickets/:id/files and PDF aliases proxy to the same Nest routes; no Next SQL file path remains in these UI flows.",
  permissionsTenantFilters:
    "Requires TicketAttachments.Get; enforces ticket linkage, tenant visibility, and hides deleted/internal/type-5 history for tenant users.",
  databaseFilesEventsSideEffects:
    "Read-only metadata query; streams from the existing host/{id} or tenants/{tenantId}/{id} S3 key. ZIP entry names preserve legacy UploadedFile.FileName (path separators are sanitized by the target adapter). For the legacy all-files ZIP, an object read failure yields the same zero-byte ZIP entry and later files continue; ticket-only and history ZIPs retain fail-fast reads like their C# methods.",
  verification:
    "Disposable PostgreSQL integration verifies exact ZIP entry names against legacy UploadedFile.FileName for history and whole-ticket archives, verifies an absent S3 object becomes a zero-byte entry in the all-files ZIP, and covers initial ticket uploads, reply and separate history uploads, S3 rollback, client download of visible files and denial for internal history. Frontend and backend typechecks and backend format:check passed in the preceding implementation pass. Figma states and rendered download/print behavior remain open.",
};

const ticketLegacyPdfAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest now exposes GET /ticket-file/pdf-file-stream?ticketId=&fileId= and the legacy /api/v1/ticket-file/pdf-file-stream alias proxies to it. TicketAttachments.Get is required; fileId supplies the legacy download name and content type, while bytes are generated by the shared Nest ticket PDF renderer. Repository-wide search finds only the generated C# client proxy, with no Razor caller. Exact body parity remains uncertain: C# passes TicketDetailsDto to DetailsPreview.cshtml, whose declared Razor model is DetailsPreviewModel.",
  permissionsTenantFilters:
    "Requires TicketAttachments.Get. Nest scopes the source ticket to the caller's current tenant (including host/null) before rendering and preserves the legacy absence of a public-status/creator check for this method; tenant history still excludes internal/type-5 rows. The C# method used the ambient tenant filter. No in-repository UI caller was found.",
  databaseFilesEventsSideEffects:
    "Reads UploadedFiles name/type metadata and the ticket read model; renders a PDF but does not read the file blob. The response preserves the fileId-derived disposition and content type, with invalid MIME values falling back to application/pdf.",
  verification:
    "Disposable PostgreSQL integration passes 88/88 unit and 47/47 integration. It calls the new fileId route as a tenant user and verifies PDF bytes, the legacy answer.txt filename, and text/plain content type. Frontend typecheck and backend format:check pass. No Razor caller exists; exact .NET rendered-body parity and Figma print output remain unverified.",
};

const ticketReadAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest exposes POST /tickets/:id/read and POST /tickets/:id/history/:historyId/read. Both set only the current principal's read timestamp; the ticket-level operation also marks visible histories. The Next /api/v1 compatibility routes proxy both operations to Nest and their duplicate SQL writes were removed. Opening either staff or client ticket details marks each unread visible history row; staff marking is limited to the assigned specialist. Portal messages expose separate read and readByClient flags so client-side marking does not erase the specialist read indicator. Client access hides internal and type-5 rows. Full Figma state comparison remains open.",
  permissionsTenantFilters:
    "Tenant is derived from the session; client operations require a visible ticket and cannot mark internal/type-5 history. Staff operations require Ticket.Get for ticket visibility.",
  databaseFilesEventsSideEffects:
    "Updates Ticket.ReadByClientDate/ReadBySpecialistDate and TicketHistory read timestamps transactionally using COALESCE, preserving the first read time. Legacy Next SQL implementations are removed from both ticket and history read routes.",
  verification:
    "Frontend typecheck and ESLint pass. backend/tools/test-local.ps1 passes 69/69 unit and 47/47 disposable PostgreSQL integration tests. Integration covers visible history marking, denial for internal messages, and portal projection of independent client/specialist read flags.",
};

const ticketListAudit = {
  auditStatus: "partial",
  parityEvidence:
    "GET /tickets accepts the legacy filters for tenant, Identity creator, responsible employee, manager (direct or linked), contract service package, ticket ID, subject, tag, creator/responsible names, customer short/long name, status/type/section, creation time, and due date. It preserves host search precedence, the public creation-time boundary, and TicketStatusId shortcuts for in-progress-new and favorites; tenant lists remain scoped to public tickets and the caller's own drafts. Paging defaults to 10 and accepts up to 1000, matching ABP. Code uses the legacy KB- prefix. Staff tag display selects the first TicketTag by key; host sorting by lastTagName asc/desc uses that same first TagId order. Public sorting by servicePackageName asc/desc uses the first linked package by ID and preserves legacy null placement. Legacy string nulls and full-name spacing are preserved in the DTO; public LastTagName and both unpopulated service-package fields remain null. Favorite NEW Figma frames 209:1733 (administrator) and 215:14378 (employee) show a distinct seven-column table with Subject under `Название`, without tag/type columns; the target now uses this view-specific layout and keeps per-view column settings.",
  permissionsTenantFilters:
    "Host requests require Ticket.Get and may search across tenants; tenant requests derive TenantId from the principal, never from a query parameter, and retain the public-status/own-draft visibility rule. Manager filtering includes both the responsible-manager field and TenantProfileManagers links.",
  databaseFilesEventsSideEffects:
    "Read-only query of Tickets plus status/type/section, customer, creator, responsible, tags, contract packages and favorites. Paging returns totalCount; date filters preserve host >= versus public > behavior. No file, event or background-job effects occur.",
  verification:
    "Disposable PostgreSQL integration checks host/client list visibility and legacy filters by Identity creator, direct and linked manager, package, numeric ID, subject, tag, creator/responsible name, customer name, status/type/section, creation/due date, favorites and in-progress-new. It also checks default page size 10, MaxResultCount paging and rejection above 1000; KB- code, host first-tag selection and both lastTagName sort directions; plus public servicePackageName asc/desc with positive contract/package links and null placement. Every TicketListItemDto field, including Subject, audited fields, nullable fields, full-name spacing and dates, is compared against the database projection implied by the C# AutoMapper; new UI aliases are retained. Model tests verify the NEW favorite table's exact column order and that standard list defaults remain unchanged. Other dynamic sorts and Figma list states remain to verify.",
};

const ticketDetailsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest GET /tickets/:id emits the flat TicketDetailsDto fields as well as its existing nested screen projection. For staff, CreatorFirst/Last/Middle/JobPost come from EmployeeProfile when found by IdentityUserId; otherwise the legacy service looks up CustomerUserProfile by Id == ticket CreatorId, even though that commonly differs from IdentityUserId, and assigns null when no such profile exists. Tenant CreatorFirst/Last remain Identity fields while middle name/job post come from CustomerUserProfile by IdentityUserId. Responsible email/UserName come from Identity, contact/avatar/job fields from EmployeeProfile and its UploadedFile. Status/type/section/company/tags/scalar ServicePackages and audited ticket fields are also projected. For the NEW administrator Figma card, customer Bitrix URL is additionally read from NextCustomerUi metadata and only returned to host staff. The numeric heading uses grouped Russian formatting. Full Figma state parity and caller sequence remain open.",
  permissionsTenantFilters:
    "Staff detail requires Ticket.Get and the SpecialistManagement.Get gate used by the old staff page's separate specialist call. Tenant detail derives the tenant from the principal, restricts non-public tickets to their creator, and excludes internal/type-5 history. Direct legacy C# detail methods disable the multi-tenant filter; Nest retains the caller visibility boundary.",
  databaseFilesEventsSideEffects:
    "Reads ticket, identity/customer/employee profiles, organization metadata, status/type/section, ticket tags, contract packages and limits, file metadata, history and favorites. Returns the legacy scalar ServicePackages field plus the linked package collection used by the current UI. Bitrix URL is suppressed for tenant principals. Detail read markers remain separate caller operations.",
  verification:
    "Disposable PostgreSQL integration compares the flattened DTO fields for staff and tenant callers against source rows, including the intentional creator-field mapping difference, responsible Identity/profile/avatar, status/type/section, company, tags and ServicePackages. It checks staff-only Bitrix URL projection, tenant redaction, tenant detail visibility and internal-history filtering. Backend unit 97/97 and integration 48/48 pass; Figma detail states, live browser comparison and page-caller sequence remain open.",
};

const legacyMigrationAudit = {
  auditStatus: "partial",
  parityEvidence:
    "All 14 legacy MigrateAsync operations are implemented as 13 CLI phases: regions, tenants, customer profiles, statuses, ticket type, tickets plus sequence repair, contract statuses, packages, contracts/package links, file metadata, ticket attachments, history and history attachments. `--phase=all` invokes them in source dependency order; it requires explicit `--execute`, while individual phases retain dry-run. Phases are designed for safe rerun after interruption. The old file migration also copied metadata only, not object bytes.",
  permissionsTenantFilters:
    "Operator CLI, outside web authentication. A legacy SQL Server connection is required except for fixed ticket type and contract-status reference data. Target is configured through DATABASE_URL; full run requires explicit --execute.",
  databaseFilesEventsSideEffects:
    "Reads legacy SQL Server tables and relationships, then writes target PostgreSQL tenant/profile/reference rows, tickets and identity sequence, contracts/packages, uploaded-file metadata, ticket attachments, history and history attachments. Ticket attachment count increments transactionally. No file object bytes are copied by the source behavior.",
  verification:
    "Backend unit 69/69 and disposable PostgreSQL integration 47/47 pass; typecheck, build, format:check and git diff --check pass. Unit tests cover the ordered phase schedule and execute guard; integration tests cover each phase's dry-run, target rows, links, sequence repair and rerun behavior. The live legacy SQL Server source has not been exercised, so the operation remains partial.",
};

const ticketTagsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest exposes the legacy global tag list/create operations and ticket tag list/add/remove routes. Adding by exact name creates a missing tag and the composite TicketTags link is idempotent; deletion removes only the ticket association. Legacy add/remove methods do not load the ticket or apply tenant visibility because TicketTag is not IMultiTenant. Nest now preserves this behavior for callers holding the class Ticket grant and method Ticket.Create/Delete. The Figma tag editor states and the Next-to-Nest compatibility routes still need an end-to-end UI check.",
  permissionsTenantFilters:
    "Each legacy method requires the class Ticket grant plus its own Ticket.Get/Create/Delete grant. Global list/create use global Tag rows. Add/remove check grants only and access TicketTags globally by TicketId/TagId; no ticket existence, owner, or tenant visibility check is performed by the source methods.",
  databaseFilesEventsSideEffects:
    "Reads Tags and TicketTags. Create writes Tags; add creates or reuses the exact-name Tag and upserts the composite TicketTags key in one transaction; delete removes only the matching ticket/tag relation. No files, notifications, events, or jobs are emitted by the legacy service.",
  verification:
    "Disposable PostgreSQL integration checks global tag listing/creation, adding by name and ID, duplicate-link idempotency, deletion of only the association, and a tenant user with class Ticket plus Ticket.Create adding a link to another tenant's ticket despite lacking Ticket.Get. The same user still receives 404 from ticket details. The complete disposable PostgreSQL suite passes 47/47; typecheck and format:check pass. Next compatibility aliases and Figma-visible editor states remain to verify.",
};

const ticketFavoriteAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest POST /tickets/:id/favorite sets or removes the current client's or specialist's favorite; GET /tickets/:id reports the current client's favorite for tenant principals. The staff Details caller uses TicketFavoriteAppService.GetIsFavoriteClientByTicketIdAsync, whose legacy implementation actually reads TicketSpecialistFavorites by TicketId only (no current-user filter); Nest preserves that any-specialist result. GET /tickets/favorites returns a paged legacy-shaped DTO. GET /tickets?favoritesOnly=true filters visible tickets by the current user's favorite relation, and the live staff list has an Избранные tab.",
  permissionsTenantFilters:
    "Client favorite is keyed by CustomerUserProfiles.Id and ticket visibility is tenant-scoped. Staff favorite is keyed by AbpUsers.Id; staff removal requires Ticket.Delete. Legacy list permissions and paging still need verification.",
  databaseFilesEventsSideEffects:
    "Writes TicketClientFavorites or TicketSpecialistFavorites idempotently; removes only the current user's link.",
  verification:
    "Disposable PostgreSQL integration checks client/staff add, client-specific and legacy any-specialist detail state (including a favorite owned by a different Identity user), paged list membership, favorites-only ticket filtering, removal, and typecheck. The full integration suite passes 47/47; UI and Figma favorite states remain open.",
};

const ticketEntityMutationAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Ticket is a persistence entity whose methods are simple field/collection mutations; Nest implements the same state transitions in TicketsService and PostgreSQL operations rather than a parallel domain class. SetTenant maps to tenant-derived ticket creation; UpdateStatus maps to status plus history writes; SetDeadLine and SetDueDate both assign DueDate; AddAttachment/RemoveAttachment maintain attachment count through the PostgreSQL attachment triggers and transactional file service; AssignResponsible, SetRating, UpdateTicketType, UpdateTicketSection and SetDescription map to their corresponding ticket routes. Caller-specific audit/history/counter behavior remains in each application operation and is not implied by these setters.",
  permissionsTenantFilters:
    "The entity methods themselves have no authorization or tenant logic. Nest permissions and visibility checks are enforced at the corresponding controller/service operations; ticket tenant is derived from the authenticated actor or validated against the ticket/contract relationship depending on the operation.",
  databaseFilesEventsSideEffects:
    "Mutates Tickets fields and navigation collections. Attachment count is maintained by database triggers for TicketAttachments; higher-level operations may also update TicketHistory, monthly contract aggregates, S3 objects or audit timestamps. Those side effects are operation-specific and remain separately audited.",
  verification:
    "Disposable PostgreSQL integration exercises ticket creation/tenant assignment, status transitions and history, due-date/SLA calculation, file attachment counters, specialist assignment, rating, type/section selection and description updates across the source application flows. These tests verify service-level parity, not direct invocation of isolated C# setters; full caller/Figma audit remains open.",
};

const ticketIndexPageAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor Index page loads ticket statuses and a 30-day specialist workload, displays the four fixed public status tabs plus mine/all/favorites, and caps the workload rail at 27 positive-count specialists. The live Nest page now consumes GET /specialists/workload, keeps the same 30-day boundaries/top-27 rule, filters a selected specialist to InProgress, and maps Mine to the signed-in employee profile. The NEW Figma node 194:16368 has Excel/column-settings actions, filter/search, status tabs, an icon-only status column, data columns and the specialist rail; the live toolbar matches those actions and local Figma status icons. Favorite screens 209:1733 and 215:14378 use the separate seven-column set from Figma, including ticket Subject (`Название`) and omitting tag/type; live and demo lists now preserve that distinction with separate favorite column preferences. A visual/legacy-source comparison found that Index.js formats CreationTime as DD.MM.YYYY; the live list now uses the same date-only display. Sorting remains on table headers. Excel remains capped at the first 100 rows and uses the active list query. Razor sets Search.ManagerId for the sales-manager role, but Index.js never includes ManagerId in SearchParams and the page renders no ManagerId input, so that assignment did not affect the old table request.",
  permissionsTenantFilters:
    "The page requires authentication. GET /specialists/workload requires Ticket plus Ticket.Get, matching the C# workload method's Ticket.Get grant and its global IMultiTenant-disabled query. Excel uses the legacy ticket export permissions and the same authenticated principal; tenant/staff list scope is enforced by Nest ticket listing.",
  databaseFilesEventsSideEffects:
    "The page reads TicketStatuses, EmployeeProfiles and Tickets for status navigation/workload, then reads ticket projections for the table or export. No writes or jobs are triggered. Workload candidates have a strictly exclusive 30-day creation window, while CountTicketTake counts all current non-deleted InProgress tickets for each candidate specialist.",
  verification:
    "Disposable PostgreSQL integration checks workload strict period selection, cross-period current ticket count, DTO names and denial without Ticket.Get. Existing export and list integration checks cover paging, sorting, filters and the 100-row report cap. Figma design context/screenshot for 194:16368 confirms toolbar, tabs, table columns, icon-only statuses, date-only creation display and workload rail; contexts/screenshots for 209:1733 and 215:14378 confirm the favorite table's Subject column and seven-column layout. A frontend unit test verifies the ticket date formats as DD.MM.YYYY, and model tests assert the favorite column order and preservation of standard defaults; prior frontend tests assert the exact local icon mapping. Authenticated browser screenshot comparison and remaining interactive states are open.",
};

const s3StorageAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Nest and Next S3 adapters preserve the legacy host/{name} and tenants/{tenantId}/{name} keys (employee avatars remain root-level), normalize bucket names with S3BlobNamingNormalizer rules, and create missing buckets on upload by default. S3_CREATE_CONTAINER_IF_NOT_EXISTS=false disables creation, matching the old setting.",
  permissionsTenantFilters:
    "Blob provider operations have no application permission boundary; tenant key prefixes come from the authenticated request context. Bucket names and service credentials are deployment configuration.",
  databaseFilesEventsSideEffects:
    "Uploads write object bytes before metadata transactions in caller services; callers compensate by deleting or queueing cleanup on rollback. Reads stream objects, and deletes remain idempotent at object-store level. Provider-level override-existing and missing-bucket response semantics still need caller parity review.",
  verification:
    "Backend tests cover legacy bucket normalization; the full disposable PostgreSQL integration suite exercises upload, read, and delete against an S3-compatible stub that models bucket HEAD/create and object HEAD requests. Backend typecheck and frontend typecheck pass; runtime smoke tests against the configured production-compatible S3 remain open.",
};

const answerTemplateAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest CRUD routes mirror AnswerTemplate Create/Get/GetList/Delete/Edit grants and the globally stored, non-IMultiTenant entity. The ticket composer uses the unpaged ToList route. The admin screen follows Figma NEW 461:14497 with search/status filters, Excel download, ten-row paging, status, title/body/date columns and a single pencil action column. Delete remains available to AnswerTemplate.Delete users as a hover/focus/touch action without adding a column to the default Figma table. New status and creation metadata live in backend.answer_template_metadata so the public legacy table remains unchanged; existing rows are backfilled active with migration time. The added status/time states still need product/source validation.",
  permissionsTenantFilters:
    "CRUD checks their AnswerTemplate leaf permissions. The old ToListAsync has no method grant; authenticated staff and tenant principals can load it, and AnswerTemplate records are global. The frontend hides CRUD actions by create/edit/delete grants.",
  databaseFilesEventsSideEffects:
    "Create assigns a GUID and stores Title/Description plus metadata; get/list lazily repair metadata for records created by the old server after migration; update replaces legacy DTO fields and changes IsActive only when supplied; delete removes both metadata and the public row transactionally. The old host DeleteAsync helper invokes its delegate twice because its non-generic branch falls through after disabling IMultiTenant; the resulting second-delete behavior remains unverified and is a parity gap.",
  verification:
    "Disposable PostgreSQL integration checks CRUD grants, global authenticated ToList, sorting, page shape, a ToList response containing more than 10 records, metadata-backed active/inactive search, and XLSX content headers. Figma design context/screenshot for 461:14497 was retrieved; exact local-browser screenshot comparison remains open. Frontend typecheck, targeted ESLint, all 91 frontend tests and production build pass. The answer-template editor now uses the old Summernote control order and preserves allow-listed inline text colors; tests cover safe/unsafe color declarations. Strict old delete-helper second-call behavior and modal visual sizing remain open.",
};

const answerTemplatePageAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor Index is an authenticated shell; the DataTables caller requests Title ascending pages, adds modal create/edit and permission-gated delete. Next matches the NEW Figma table's default single pencil column; the old delete action is retained in an unobtrusive row hover/focus/touch action and is still grant-gated. The C# CreateModal validates Title/Description, maps the DTO, catches create errors as BadRequest and returns NoContent; Nest UI handles errors with a message. The C# EditModal loads by ID and updates the legacy DTO; Nest preserves PATCH and legacy full PUT behavior.",
  permissionsTenantFilters:
    "Razor page shells require authentication; service endpoints enforce AnswerTemplate.Create/Edit/Delete/Get. ToList remains authenticated-only. UI gates create/edit/delete controls by the matching leaf grants; all records remain global.",
  databaseFilesEventsSideEffects:
    "Create/update/delete persist the global AnswerTemplates row; the new Figma status/time metadata uses the backend schema and does not add columns to the legacy public table. Existing rows receive active=true and migration timestamp. No template-owned files, events or jobs are created.",
  verification:
    "PostgreSQL HTTP integration exercises the CRUD service, status/search filters and XLSX download. Frontend tests, typecheck, ESLint and production build pass after the UI changes. The Figma reference screenshot is available, but local-browser visual comparison could not be completed; exact modal validation/error response parity and approval of Figma-added status/time fields remain open.",
};

const ticketSectionCrudAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The generic TicketSection CRUD service has dedicated Nest routes and the admin catalog UI. Create/get/list/update/delete preserve the C# grants, global table scope, nullable DTO name, physical deletion, ABP paging defaults and supported Name/Id sorting. The generic paged endpoint is separate from the unpaged raw list returned by TicketSectionAppService; exact ABP exception mapping and Figma states remain open.",
  permissionsTenantFilters:
    "Create/Get/List/Delete/Update require TicketSection.Create/Get/Get/Delete/Edit respectively. Host operations disable IMultiTenant; tenant operations retain it, but TicketSection is not IMultiTenant. The separate GetTicketSectionsAsync method has no explicit method grant and retains authenticated application-service access.",
  databaseFilesEventsSideEffects:
    "Reads and physically writes/deletes the global TicketSections table. Deletion can fail when Tickets or monthly section aggregates reference the row; no event or background job is emitted.",
  verification:
    "Disposable PostgreSQL integration checks CRUD grants, create/update/delete, preservation of surrounding whitespace and nullable Name, Name sorting and paging, and the raw array response from GET /ticket-sections. Full Figma visual and FK-error parity remain open.",
};

const ticketRatingAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest GET/POST /tickets/:id/rating return the legacy Rating and now also persist/return optional Comment for the Figma rating event. POST updates ticket audit fields and creates an immutable UserNotifications score/comment snapshot for the assigned specialist; the notification feed renders stars and comment. API ratings remain unbounded as in the old setter, while the client UI offers half-star values from 0 to 5. The rating action and setter are not gated by ticket status in the legacy page/service or the NEW Figma detail; target UI and demo allow rating an in-progress ticket.",
  permissionsTenantFilters:
    "Rating writes require a tenant principal and a ticket visible in the tenant; GET uses Ticket.Get for host principals. There is no separate rating grant. Integration verifies staff write denial and the tenant-owned ticket scope.",
  databaseFilesEventsSideEffects:
    "Prisma transaction updates Tickets.Rating/RatingComment and modification audit fields; when assigned, it inserts a recipient-scoped UserNotifications row with immutable Rating/RatingComment, category and ticket URL. No ticket history or file is written.",
  verification:
    "Frontend 101/101 tests and production build pass; backend 104/104 unit and 49/49 PostgreSQL integration tests pass. Integration covers 4.5 plus comment, dedicated GET DTO, repeated unbounded rating snapshots, notification recipient/category/URL and API projection, and staff denial. Demo browser walkthrough confirms the comment field and visible submit action at default and 390px widths; authenticated DB-backed browser walkthrough remains open.",
};

const ticketHistoryEditAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest PATCH /tickets/:id/history/:historyId matches TicketHistoryAppService.UpdateTicketHistoryDescriptionAsync: service authorization uses only TicketHistory.Edit, tenant filtering is disabled, and the row is loaded by history ID. The /api/v1 compatibility path proxies to Nest. Razor/Next separately gates the edit control on ticket read access and TicketHistory.Edit; Figma edit states remain to verify.",
  permissionsTenantFilters:
    "The C# service requires only TicketHistory.Edit and performs a global lookup by history ID. Nest matches that API boundary; the nested ticket ID does not scope the update. Razor/Next UI still requires readable ticket history and the edit grant. Missing or soft-deleted history returns not found.",
  databaseFilesEventsSideEffects:
    "Updates Description, LastModificationTime, and LastModifierId transactionally; existing attachment links remain attached.",
  verification:
    "Disposable PostgreSQL integration denies a client without TicketHistory.Edit, then removes Ticket.Get and sends the history ID under an unrelated ticket path; the update succeeds and changes Description, matching the ID-only C# service. Frontend access tests keep edit controls behind ticket read access and TicketHistory.Edit.",
};

const ticketHistoryDeleteAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest DELETE /tickets/:id/history/:historyId implements the soft-delete effect of TicketsAppService.DeleteTicketHistoryRecordByIdAsync, including the C# service's ID-only lookup with disabled tenant filtering. Backend method grants are Ticket plus Ticket.Delete; the Razor/Next button separately requires TicketHistory.Delete and visible ticket read access. The /api/v1 compatibility path proxies to Nest; exact UI confirmation states and file-retention behavior remain to verify.",
  permissionsTenantFilters:
    "The C# service requires class-level Ticket and method-level Ticket.Delete, disables IMultiTenant and deletes by history ID without checking the parent ticket. Razor/Next UI separately hides the action unless TicketHistory.Delete and ticket read access are present. Nest matches both boundaries; already soft-deleted IDs return not found.",
  databaseFilesEventsSideEffects:
    "Sets IsDeleted, DeleterId, DeletionTime, LastModificationTime, and LastModifierId transactionally. Attachment metadata and S3 objects are retained as in ABP soft-delete behavior. Soft-deleting a history row does not touch TicketHoursSpentHistories, so the monthly aggregate trigger does not run; list/display projections hide the deleted row while ContractConstraintsByMonths.Sum remains unchanged.",
  verification:
    "Disposable PostgreSQL integration removes TicketHistory.Delete and Ticket.Get from the caller while retaining Ticket and Ticket.Delete; API deletion succeeds and persists IsDeleted, confirming service/UI grant separation. A spent-history fixture verifies soft-delete hides the row from display while preserving the trigger aggregate Sum. UI access tests continue to require both delete grants and read access.",
};

const ticketActionsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest exposes the corresponding ticket action and the live staff ticket detail calls Nest for description edits, assignment/unassignment, and no-answer history. Full C# DTO, all permission combinations, notification/outbox behavior, and visual Figma states remain to verify.",
  permissionsTenantFilters:
    "Description edit requires the TicketsAppService class-level Ticket permission and method-level Ticket.Edit; tenant ticket visibility applies. Assignment and no-answer follow their respective service permissions.",
  databaseFilesEventsSideEffects:
    "Description changes update audit columns. Assignment writes a ResponsibleTicket history row and updates ResponsibleId; no-answer writes a NotPickUp history row with current status and ticket creator as author.",
  verification:
    "Integration covers unauthenticated and tenant-without-Ticket description denial, staff description edit, assignment/removal, no-answer history text/type, and fixture cleanup; backend/frontend typechecks, backend format:check, and test-local all pass.",
};

const ticketNotPickUpAudit = {
  auditStatus: "partial",
  parityEvidence:
        "Nest creates the Type=NotPickUp history row with ticket creator/status and the assigned employee phone. CreateNotPickUpTicketHistoryAsync disables the tenant filter and is authorized only by TicketHistory.Create. Its subsequent Ticket.UpdateStatus call receives the unchanged status ID and creates no second history row. The C# message always contains the 'с номера ' fragment, even when Phone is null; Nest now preserves that output. The live composer now gates its button by TicketHistory.Create (plus the page's Ticket/Ticket.Get read gate), not Ticket.Edit.",
  permissionsTenantFilters:
    "Requires only TicketHistory.Create; the ticket is loaded globally by ID with the default soft-delete filter. Ticket.Get and parent visibility are page/UI gates, not service grants.",
  databaseFilesEventsSideEffects:
    "Inserts one Type=3 TicketHistory row. The attempted same-status update is a no-op, so the ticket status and history count change only by that one row. No spent-history or monthly aggregate write occurs.",
  verification:
    "Disposable PostgreSQL integration checks the phone-present output, null-phone legacy wording, API success with Ticket.Get revoked, and exactly one NotPickUp history row. Full backend unit/integration, typecheck, and format checks pass; Figma action states remain open.",
};

const ticketSectionAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest POST /tickets/:id/section changes the section and the live staff ticket detail now calls Nest. Runtime migration 005 recalculates old and new section/type groups after a contract-backed ticket update, so the service does not decrement the old section a second time. When ContractId is null, the trigger has no contract group; the service preserves the legacy fallback lookup and decrements the old section only when the latest non-deleted tenant contract is still active.",
  permissionsTenantFilters:
    "Requires Ticket.Edit and a visible ticket. Non-null section IDs must exist; null clears the section. Tenant visibility is derived from the authenticated session.",
  databaseFilesEventsSideEffects:
    "Updates TicketSectionId and audit columns in one transaction. Runtime trigger 005 recomputes both groups using ticket CreationTime and excludes soft-deleted tickets. The legacy fallback path decrements only the old section group for the current year/month when the old row exists.",
  verification:
    "HTTP integration runs after migrations 004–006 and verifies contract-backed section change, old/new monthly counts 1→0/0→1, live Nest wiring, and a prior-year ticket whose counters remain grouped by CreationTime after type/section changes. Full test-local passes 106/106 unit and 49/49 HTTP integration tests; fallback tests also verify the active fallback contract decrement and no new type group for a ticket without ContractId.",
};

const ticketTypeAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest POST /tickets/:id/type recalculates DueDate with the legacy SLA algorithm and the configured production-calendar API. Backend shared cache backend.work_calendar_cache preserves year calendar data. Runtime migration 005 recalculates both old and new type/section groups for contract-backed updates, avoiding a second manual decrement. If ContractId is null, the service keeps the legacy active fallback-contract lookup and decrements the old type group only.",
  permissionsTenantFilters:
    "Requires Ticket.Edit and a visible ticket. Type ID must exist; calendar configuration or upstream failures prevent the update instead of silently treating holidays as workdays.",
  databaseFilesEventsSideEffects:
    "Updates TicketTypeId, DueDate, LastModificationTime, and LastModifierId transactionally. Runtime trigger 005 recomputes ticket counters by CreationTime and excludes soft-deleted tickets; the no-ContractId fallback retains the legacy current-month decrement. Calendar responses expire at the beginning of the next year and require WORK_CALENDAR_TOKEN on cache miss.",
  verification:
    "HTTP integration runs after migrations 004–006, seeds a cached work calendar, and verifies the deadline window, old/new monthly type counts, and a prior-year ticket's CreationTime-based aggregate after its type changes. For a ticket without ContractId it verifies only the active fallback contract's old group decrements and no new group is inserted. Full test-local passes 106/106 unit and 49/49 HTTP integration tests; inactive-only fallback and other caller paths remain open.",
};

const ticketConstraintAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest POST /tickets/:id/constraint ports UpdateTicketConstraintByTicketIdAsync. It writes the blank SpecialistMessage history, optional ChangeLimit history, and TicketHoursSpentHistory linked to the first row; the legacy trigger recalculates the contract/month Sum and MaxCount. The live employee detail exposes the constraint type/value in its right panel; the old Razor reply form also called the same operation after a response when ConstraintTypeValue was nonzero. The new UI saves this action separately through the ordered right-panel flow.",
  permissionsTenantFilters:
    "Requires the TicketsAppService class-level Ticket permission and method-level Ticket.Edit, then performs a global non-deleted ticket ID lookup because the C# method disables IMultiTenant. It does not require Ticket.Get or apply caller tenant visibility. Missing ContractId returns the legacy no-contract error; empty Guid is a no-op only after contract validation.",
  databaseFilesEventsSideEffects:
    "Writes the history and spent row transactionally. A zero value still creates SpecialistMessage and spent rows, omits ChangeLimit, and contributes zero to monthly Sum.",
  verification:
    "Integration verifies positive and zero values, both history types, spent-history linkage, monthly aggregate, contract-backed behavior, and a tenant caller reaching the no-contract branch for a foreign ticket after receiving only Ticket and Ticket.Edit. Existing frontend unit tests verify the right-panel status/section/assignment/type/constraint sequence and stop-on-first-error behavior. Backend/frontend typechecks, format:check, and test-local cover route and UI wiring. Figma frame-level comparison is still open.",
};

const ticketStatusAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest POST /tickets/:id/status and the staff detail status selector port UpdateTicketStatusByTicketIdAsync. A changed status writes Type=StatusUpdate with the target status ID, null creator, and legacy display-name text; submitting the current status is a no-op.",
  permissionsTenantFilters:
    "Requires the TicketsAppService class-level Ticket permission and method-level Ticket.Edit. Ticket is resolved under the current session visibility rules.",
  databaseFilesEventsSideEffects:
    "Updates TicketStatusId and audit fields, then inserts status history in the same transaction. No event or notification is emitted by the legacy method.",
  verification:
    "Integration verifies new status, exact history type/status/author/text, same-status no-op, and one history row. Backend/frontend typechecks, format:check, and test-local cover route behavior.",
};

const ticketDeleteAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest DELETE /tickets/:id ports DeleteTicketAsync as ABP soft delete. The staff detail delete button now calls Nest; the legacy UI role restriction for admin and sales department head is retained.",
  permissionsTenantFilters:
    "Requires class-level Ticket and method-level Ticket.Delete, current ticket visibility, and role admin or Руководитель отдела продаж as the legacy UI did.",
  databaseFilesEventsSideEffects:
    "Sets IsDeleted, DeletionTime, DeleterId and modification audit fields transactionally. History, attachment links, uploaded-file metadata, S3 objects, and ticket counters remain; standard reads hide the soft-deleted ticket.",
  verification:
    "Integration verifies tenant denial, admin deletion audit fields, subsequent details 404, retained ticket history, and fixture cleanup. Backend/frontend typechecks, format:check, and test-local cover route and UI wiring.",
};

const customerManagerAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest exposes the legacy paged manager list, add, and idempotent delete routes. The add screen lists host customer profiles with a surname and sorts by surname, matching CreateManagerModal. The NEW customer details screen gates the manager tab by ManagerManagement.Get and now opens the add form only when both ManagerManagement.Create and EmployeeManagement.Get are granted; the latter is required by the legacy modal's candidate-list call. Deletion remains confirmation-gated; Figma visual/state parity remains unverified.",
  permissionsTenantFilters:
    "GET requires ManagerManagement.Get; POST requires ManagerManagement.Create; DELETE requires ManagerManagement.Delete. The legacy modal additionally calls GetCustomerUserProfileListAsync, which requires EmployeeManagement.Get, before it can show an add candidate. Its UI now checks both grants before rendering/loading that form; direct Nest POST continues to enforce ManagerManagement.Create only, matching the application-service method. The same-origin Next compatibility route retains CustomerManagement scope checks. A manager must be a non-deleted host CustomerUserProfile; tenant users can only read their own customer's list when granted ManagerManagement.Get.",
  databaseFilesEventsSideEffects:
    "Reads TenantProfileManagers with linked CustomerUserProfile/Identity user and returns the legacy paged DTO. Add inserts one relation; delete removes the exact relation and is a no-op when absent. No external event or file effect is present in the legacy service.",
  verification:
    "Integration verifies unauthenticated and insufficient-permission denial, empty and populated pages, host-profile add, tenant-profile rejection, successful removal, and repeated-delete no-op. Frontend permission test verifies the add-form gate for each grant combination. Visual comparison with the manager tab remains open.",
};

const ticketFullUpdateAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest PUT /tickets/:id implements TicketsAppService.UpdateTicketAsync with the full DTO, class-level Ticket plus method-level Ticket.Edit, and an SLA deadline recalculated from the selected type and production calendar before updating the mapped ticket fields.",
  permissionsTenantFilters:
    "Requires Ticket and Ticket.Edit and resolves the ticket through the authenticated session visibility rules. Ticket type, status, and optional section must exist.",
  databaseFilesEventsSideEffects:
    "Ticket fields and modification audit columns update in one SQL transaction. No history row, event, or notification is emitted by the legacy method. Monthly counter behavior remains subject to parity review because the C# method delegates directly to repository UpdateAsync.",
  verification:
    "Disposable PostgreSQL integration submits the complete update DTO, verifies every mapped DTO field and LastModifierId, asserts the selected 2-hour SLA deadline within ±5 seconds using a deterministic empty-holiday cache, and verifies a tenant client receives 403 for a valid full PUT. Backend unit 91/91, PostgreSQL integration 47/47 and format:check pass. Real production-calendar behavior, API caller inventory and Figma edit state remain open.",
};

const ticketWorkloadAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest GET /specialists/workload ports GetResponsibleWithTicketCountByPeriodAsync. It selects specialists with a non-deleted InProgress ticket created strictly inside the requested period, then counts all their current non-deleted InProgress tickets regardless of creation date.",
  permissionsTenantFilters:
    "Requires class-level Ticket and method-level Ticket.Get. The C# method disables multi-tenancy and returns workload across tenants; deleted tickets remain excluded by the ABP soft-delete filter.",
  databaseFilesEventsSideEffects:
    "Read-only aggregate over TicketStatuses, Tickets, and EmployeeProfiles; returns legacy Id/name/CountTicketTake fields. The former Next adapter dispatch now proxies to Nest; its duplicate SQL implementation was removed.",
  verification:
    "Integration includes an older InProgress ticket outside the requested period and verifies it contributes to the active specialist's count, plus tenant denial. Frontend proxy tests verify query bounds and shared bearer session. Figma workload state still needs visual review.",
};

const ticketMessageAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest exposes POST /tickets/:id/messages and GET /tickets/:id/messages with ABP-style paging, a safe whitelist for sorting, and the legacy Creator* DTO fields. Separate GET count and exists routes cover the old app-service calls. The Next API now proxies these paths to Nest. The web adapter derives author and timestamp from the authenticated session; the established notification and staff-profile provisioning behavior are preserved.",
  permissionsTenantFilters:
    "Create and list/count require TicketMessage.Create or TicketMessage.Get plus ticket visibility. Tenant users can access only their tenant's public non-draft tickets or their own ticket; staff require Ticket and Ticket.Get. ExistAny requires authentication and ticket visibility, matching the protected page use while preventing cross-ticket enumeration.",
  databaseFilesEventsSideEffects:
    "Messages are stored in TicketMessages with server time and the authenticated author's CustomerUserProfile. Host staff without a customer profile are provisioned from EmployeeProfiles. Creating a message sends a UserNotifications row to the ticket creator in the same SQL transaction; reads/counts/exists are read-only.",
  verification:
    "Disposable PostgreSQL integration checks exact creator notification title/URL/recipient and author, alongside sanitized author/time, list DTO, count/exists, and sorting-injection rejection. Current backend/tools/test-local.ps1 run: 88/88 unit and 47/47 integration; frontend test:backend run: 78/78. Exact Figma states still need visual review.",
};

const notificationAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest exposes the legacy categories, statuses with per-user unread/read/all counts, paged list, count (including category/status IDs), detail, read, category-name lookup, and notification creation operations. DTOs preserve PascalCase fields, category/creator projections, and list totalCount/items. The notification UI now parses the legacy category Style CSS suffix/declaration into a validated badge background, with unsafe values falling back to a neutral color. The legacy Next /api/v1/notifications aliases now proxy to Nest; authenticated principal identity is the only recipient scope. All three source producer callsites map to the ticket reply/message flows and are covered by recipient/title/URL/self-notification assertions. Figma visual states remain open.",
  permissionsTenantFilters:
    "All HTTP operations require an authenticated principal. List, count, detail, statuses, and read are scoped to that principal's IdentityUserId; a different user's notification is returned as 404. Category/status catalogs are shared reference data. Internal create operation accepts recipient and creator only from trusted server callers.",
  databaseFilesEventsSideEffects:
    "Prisma reads NotificationCategories, NotificationStatuses, UserNotifications, and creator names from AbpUsers. Read marks Seen once and writes modifier audit fields; category lookup is case-insensitive contains. Send creates UserNotifications with the supplied recipient/category/url and current creation time. No files or background jobs are emitted by NotificationAppService itself.",
  verification:
    "Disposable PostgreSQL integration verifies category/status catalogs, per-user unread/read/all counts, list DTO and category projection, search/count, status-ID count, read persistence, owner isolation, exact ticket-message and ticket-reply notification fields, and self-reply suppression. Frontend notification tests verify legacy Style color parsing and unsafe-style fallback. Backend typecheck and format:check pass; test-local passes 88/88 unit and 47/47 integration. Figma presentation remains open.",
};

const ticketReplyAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest staff/client reply writes the corresponding TicketHistory type, applies status changes, handles internal notes and attachments, and writes spent-time rows in the reply transaction. For staff replies with a constraint, the legacy ContractSettings rollover runs after the spent-history insert: it inherits the latest global Max and compares only month number. Disposable PostgreSQL verifies both branches: another year with the same month does not cause a new setting, while a different month from another contract creates the current-contract setting with inherited Max; the monthly trigger remains contract-scoped. Figma message/composer states and remaining TicketHoursSpentHistoryAppService list/display methods still need a full pass.",
  permissionsTenantFilters:
    "Staff reply requires TicketHistory.Create; client replies derive author and tenant from the principal and cannot submit internal/status/template/spent fields. Ticket visibility is checked within the reply transaction; files require TicketAttachments.Create.",
  databaseFilesEventsSideEffects:
    "Ticket history, optional status row, spent-history row, legacy monthly aggregate trigger, ContractSettings rollover, attachment metadata/S3 and notifications are coordinated in the reply flow. The rollover preserves the old global latest-setting query and month-only comparison, even though those rules can cross contracts and years.",
  verification:
    "Disposable PostgreSQL integration checks staff reply with a global latest ContractSettings row in another year but the same month (no new setting) and with a different month from another contract (new current-contract setting with inherited Max and contract-scoped monthly aggregate), current-month trigger Sum/MaxCount, attachments, exact notification recipient/title/URL/creator and suppression of self-reply notification. A trigger-induced notification insert failure returns HTTP 500 and verifies the preceding TicketHistory row is rolled back with it. Figma and Next proxy runtime states remain to verify.",
};

const adminTicketHistoryAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The C# CreateAdminTicketHistoryAsync operation is exposed separately as Nest POST /ticket-histories/admin, while the staff-facing /tickets/:id/reply route composes this operation with the Razor page's notification, attachments, and follow-up limit action. The direct operation retains unconditional `template.Description + ' ' + dto.Description` interpolation (including a missing-template fallback space), always SpecialistMessage unless IsInternal switches Type to HiddenForClient and IsInternal=true, optional status history, and spent-time/legacy global ContractSettings month-only rollover. It returns the mapped TicketHistoryDto and ignores dto.Type. The reply route also preserves the legacy same-status ticket update audit. Disposable PostgreSQL integration checks direct-route grant, template/missing-template text, type/internal mapping, status changed/same branches, CreatorId, and direct spent-history insertion; existing reply tests cover attachment, notification and rollover paths. Full standalone parity of transaction sequencing, the old post-reply constraint-limit action and Figma composer states remains open.",
  permissionsTenantFilters:
    "Requires TicketHistory.Create only and disables IMultiTenant. The direct route loads the non-deleted ticket globally by ID and accepts CreatorId from the DTO, as the C# method does. The separate Ticket.Edit grant governs the Razor follow-up constraint/limit endpoint; the composite reply route preserves its existing staff/client authorization policy.",
  databaseFilesEventsSideEffects:
    "Creates a Type=1 SpecialistMessage TicketHistory or Type=5 IsInternal row; optional status change creates a null-CreatorId Type=6 audit row, and a non-empty constraint on a ticket whose ContractId is not Guid.Empty creates TicketHoursSpentHistory plus the legacy global latest ContractSetting rollover. No attachments or notification are created by the app-service method itself; Razor adds those afterward. The composite reply route writes its notification and S3 attachment links as part of the combined Nest transaction.",
  verification:
    "Disposable PostgreSQL checks permission denial, DTO text interpolation when a template exists or is missing, internal/type mapping, status/no-status branches, spent row and rollover side effects. Existing HTTP tests verify staff reply notifications, attachments, self-notification suppression, and month/year rollover. UI callers use the richer /tickets/:id/reply operation; Figma layout and full ordering/failure parity across its former separate calls remain open.",
};

const standaloneTicketHistoryAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The separately exposed Nest POST /ticket-histories implements TicketHistoryAppService.CreateTicketHistoryAsync. It uses the legacy global ticket lookup and TicketHistory.Create grant without requiring Ticket.Get, derives CustomerMessage/SpecialistMessage from the responsible CustomerUserProfile.IdentityUserId comparison (including nullable equality), creates a fresh history ID, ignores DTO Type/TicketHistoryId/Attachments, and adds a Type=6 status row only when the ticket status changes. The legacy status comment uses the ticket's current status display name. No Razor caller was found; this route preserves the public application-service API. Disposable PostgreSQL integration covers authorization, no Ticket.Get, status/no-status branches, ignored attachments and DTO fields, type derivation and status persistence. UI/Figma caller and exact DTO mapper parity remain open.",
  permissionsTenantFilters:
    "Requires TicketHistory.Create only. The legacy method disables IMultiTenant and does not check ticket visibility; Nest likewise loads a non-deleted ticket globally by ID. A tenant without TicketHistory.Create is denied, while a principal with the grant can use the method without Ticket.Get.",
  databaseFilesEventsSideEffects:
    "Creates the primary TicketHistory row, and on a status change creates a second Type=6 row with null CreatorId and updates Tickets.TicketStatusId. Attachments are mapped to an unused local list by C# and are not persisted or linked. The operation runs within the request transaction.",
  verification:
    "Disposable PostgreSQL integration checks the separate endpoint's permission boundary, global ID scope without Ticket.Get, derived message type, generated history ID, ignored type/ID/attachments fields, current-status status-update description, ticket status change and same-status no-op. Full backend suite and fresh typecheck/format results are recorded after the current implementation run. No direct Razor caller was found; exact service DTO AutoMapper and Figma caller parity remain open.",
};

const ticketSpentHistoryAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest ports SetSpentTimeAsync, ToListDisplayConstraintTypesContractId, ToListConstraintTypesAsync, and ToListTicketRangeByTicketIdAsync. It preserves the ticket summary grouping by constraint name, contract Max fallback to 10, month-number-only contract display filter, history ordering, and the legacy RemoveAt(last) aggregation quirk. Constraint catalog returns entity IDs; calculated summaries use the zero GUID as in C# DTO construction. The /api/v1 compatibility aliases proxy to Nest. Exact callers, DTO serialization, and Figma states remain to verify.",
  permissionsTenantFilters:
    "SetSpentTime requires TicketHoursSpentHistory.Create. Ticket range requires Ticket plus Ticket.Get and uses the shared principal-derived visible-ticket check. Contract display restricts tenant callers to their own contract; host callers can query any contract, matching the legacy host scope. The catalog is authenticated by the application guard.",
  databaseFilesEventsSideEffects:
    "Reads ConstraintTypes, TicketHistory, TicketHoursSpentHistories, Contracts, and ContractSettings. SetSpentTime inserts one audited TicketHoursSpentHistory row transactionally and returns its constraint type name. No file, notification, event, or background-job effects are present in the legacy methods.",
  verification:
    "Integration assertions were added for catalog, ticket range aggregation, contract display, and permission-gated insertion alongside the reply rollover scenario. The previous test process became unavailable before returning a final report; rerun the disposable PostgreSQL suite before treating these assertions as passed. Typechecks passed before formatting; rerun format check after the current edits. Figma and all legacy API callers remain open.",
};

const ticketHistoryReadModelAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest exposes GET /tickets/:id/history and GET /tickets/:id/history/:historyId; the page returns totalCount and TicketHistoryDto author/read/type fields, supports ABP paging/sorting plus current Next direction/type aliases, and defaults ABP requests to 10 newest rows. List/count remain ticket-scoped; GetTicketHistoryAsync matches its C# ID-only lookup and disables the tenant filter. The Next API proxies these reads to Nest. Attachment DTO mapping and full Figma timeline states remain to verify.",
  permissionsTenantFilters:
    "List/count use Ticket.Get and visible-ticket scope; tenant users cannot enumerate internal or type-5 history. Single-row GET requires only TicketHistory.Get and queries globally by history ID, without Ticket.Get, parent association, or tenant/internal filtering, matching C#. Deleted rows remain excluded by the ABP soft-delete filter.",
  databaseFilesEventsSideEffects:
    "Read-only query over TicketHistory joined to AbpUsers. The paged response supplies the count used by the legacy Details pages; no rows are modified.",
  verification:
    "Disposable PostgreSQL integration checks list access without TicketHistory.Get, detail denial without TicketHistory.Get, and detail success after removing Ticket.Get while using an unrelated ticket path. Existing checks cover tenant list visibility and read-marker privacy. Exact Figma timeline and attachments remain unverified.",
};

const calendarCountAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest GET /api/calendars/count-days and the Next compatibility adapter return weekday holidays, weekend holidays, working days (including working Saturdays), and the inclusive day count. Both now resolve only the start-year calendar, matching C# even when the range crosses New Year. Convert.ToInt32 midpoint-to-even rounding is preserved for DateTime values with time components.",
  permissionsTenantFilters:
    "Requires Calendar.Get, matching [Authorize(CalendarPermissions.Calendars.Get)]. Calendar data is global and has no tenant filter.",
  databaseFilesEventsSideEffects:
    "Reads the year JSON from backend.work_calendar_cache in Nest or NextCache in the compatibility adapter; on cache miss the default production-calendar.ru provider is called. Cache expiry matches the C# formula: current time plus the interval from startDate to January 1 of the following year. No business rows or events are written.",
  verification:
    "Backend unit tests cover weekday/weekend/working-day buckets, .NET midpoint-to-even rounding, start-year selection across New Year, and relative cache expiry. Frontend disposable PostgreSQL integration stubs production-calendar.ru and checks its URL year, persistent TTL, cache reuse, and cross-year selection. Live production provider configuration and Figma rendering remain open.",
};

const calendarHolidaysAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest GET /api/calendars/holidays returns DateTime-compatible UTC midnight values for holidays in the inclusive range. It resolves only the start year, as the legacy WorkCalendarAppService does.",
  permissionsTenantFilters:
    "Requires an authenticated user under the global Nest guard; the legacy method has no Calendar.Get method-level attribute. Calendar data is global and has no tenant filter.",
  databaseFilesEventsSideEffects:
    "Reads the year JSON from backend.work_calendar_cache in Nest or NextCache in the compatibility adapter; on cache miss the default production-calendar.ru provider is called. Cache expiry matches the C# formula: current time plus the interval from startDate to January 1 of the following year. No business rows or events are written.",
  verification:
    "Shares the tested start-year/date-only filtering path with GET /api/calendars/count-days. Frontend disposable PostgreSQL integration verifies the production provider response mapping and cross-year selection. DST inputs, live provider configuration and Figma states remain open.",
};

const eventListAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest GET /events?ticketId=... returns a ticket's non-deleted events ordered by date; GET /events?start=...&end=... returns events strictly inside the period for the current tenant; mine=true filters by CreatorId. The staff /calendar page implements the Figma month grid and event cards in node 471:15930; the create-form state is node 471:16612.",
  permissionsTenantFilters:
    "Ticket-based reads require Event.Get and enforce ticket visibility. Period and mine=true reads require authentication only, matching the source GetListEventsByPeriodAsync and GetListEventsByPeriodCurrentUserAsync attributes; they filter by current TenantId or CreatorId. The target no longer imposes Event.Get on period reads.",
  databaseFilesEventsSideEffects:
    "Read-only query over public.Events, excluding soft-deleted rows. No files or background jobs are touched.",
  verification:
    "Disposable PostgreSQL integration checks ticket and period filters, mine=true and tenant scoping. A backend unit regression verifies an authenticated period query succeeds without Event.Get while ticket-linked reads still reject that permission set. Frontend typecheck, targeted ESLint, all 56 frontend tests and production build pass; /calendar is in the route manifest. Authenticated browser/Figma screenshot comparison remains open.",
};

const clientCalendarPageAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The legacy client page requests the current month's working-day, weekend and holiday counts, then Calendar.js loads tenant events strictly inside the month, renders Monday-first cells and lists the selected day's event titles. The new ClientCalendarPage renders the same month summary and Monday-first grid, queries the tenant period, marks event dates, and lists selected-day titles; it also exposes completion controls for the current user's own events. The source checkbox was display-only; Figma and owner-completion behavior need a product parity review.",
  permissionsTenantFilters:
    "The page and period event API require authentication. The period query is tenant-scoped without requiring Event.Get, matching the source method; workday counts continue to require Calendar.Get like the legacy WorkCalendarAppService method. Completion changes are restricted to events created by the current principal.",
  databaseFilesEventsSideEffects:
    "Month event and calendar-count reads are read-only. Workday totals use the year-level production-calendar cache and external provider on cache miss. The new completion control updates ExtraProperties only for the current user's event; the old page did not persist checkbox state.",
  verification:
    "The calendar loader calls Nest /events and /calendars/count-days; disposable PostgreSQL event integration verifies tenant period scope and strict date boundaries. Backend unit regression covers authenticated-only period access. WorkCalendar unit/integration coverage checks external response mapping and holiday/workday counts. Client authenticated browser and Figma comparison, live provider token/cache, DST and cross-year month behavior remain open.",
};

const eventCreateAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest POST /events maps title, description, date, type and optional ticketId to the legacy Events row. Ticket-linked creation derives TenantId from the visible ticket and preserves the current REST rule allowing event creation without Calendar.Create when attached to a ticket; standalone creation requires Calendar.Create. EventType is constrained to None=0 or Warning=1. The Figma staff form (471:16612) sends an optional organization; its selector follows every customer API page through totalCount, including inactive non-deleted organizations. Its start/end range is expanded into one independent event per day, an inference because legacy CalendarEvent stores one EventDate.",
  permissionsTenantFilters:
    "Authentication is required. Standalone creation requires Calendar.Create and cannot target another tenant from a tenant session. The form only lists host organizations when CustomerManagement.Get is available. Linked creation checks the ticket's tenant and visibility; host callers need Ticket.Get to target a ticket.",
  databaseFilesEventsSideEffects:
    "POST /events inserts one Events row with creator/time audit fields, ExtraProperties JSON, tenant and optional TicketId. Figma range creation uses POST /events/range: up to 366 daily rows are inserted by one SQL statement inside one transaction, preserving tenant and optional ticket linkage atomically. No external files or jobs are created.",
  verification:
    "Disposable PostgreSQL integration creates a warning event linked to a ticket and verifies tenant, creator-visible listing and persisted fields; range cases verify an inclusive three-day create, exact dates/tenant, reversed range and 366-day limit. Unit tests verify the Calendar.Create gate, one SQL insert, exact date normalization, and invalid period rejection before write. A frontend loader test collects 2505 organizations across three pages, retains inactive records, checks the API sort key/filter and aborts when cancelled. The disposable backend runner passes 96/96 unit and 48/48 integration; backend typecheck/format:check and frontend typecheck, targeted ESLint, 56/56 frontend tests and production build pass; frontend test:backend passes 49 with 32 database-gated skips. Standalone host/tenant permission cases, legacy range semantics, authenticated Figma screenshot and historical row comparison remain to verify.",
};

const customerUserEventAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The legacy DetailsEmployee page exposes + Событие to authenticated operators. It opens CreateEventModal, defaults EventDate to Clock.Now.Date, accepts title/description/date and submits CreateEventInTicketDto with the page's tenant ID; EventAppService.CreateEventAsync inserts a standalone tenant event without a separate Calendar.Create grant. NEW Figma profile node 407:15032 also visibly includes + Событие. The new customer-user profile exposes the same action and fields. POST /customers/:id/users/:userId/events verifies the profile belongs to that organization, accepts the legacy event properties, defaults EventType to None and TicketId to null, and records the signed-in creator. The rest of the profile screenshot has a read-only summary, tickets table and organization sidebar; those broader details-screen differences are still open and are not claimed complete by this action row.",
  permissionsTenantFilters:
    "The legacy DetailsEmployee page is authenticated and loads the profile through CustomerUserProfilesAppService.GetAsync (EmployeeManagement.Get). The new action is gated by EmployeeManagement.Get and enforces that a tenant actor can only address its own organization; unlike the legacy hidden TenantId field, it derives the persisted TenantId from the route and verifies that the profile belongs to it.",
  databaseFilesEventsSideEffects:
    "Creates one public.Events row with title, description, date, tenant, creator, audit time, empty ExtraProperties, EventType=None, TicketId=null and IsDeleted=false. It does not create ticket history or notifications and does not enqueue a job.",
  verification:
    "Disposable PostgreSQL integration creates an event from a customer-user profile and checks every persisted field, tenant and creator; it rejects anonymous callers (401), callers without EmployeeManagement.Get (403), and an unknown profile ID (404). backend/tools/test-local.ps1 passes 97/97 unit and 48/48 PostgreSQL HTTP integration tests. Frontend typecheck, 65/65 unit tests and targeted ESLint pass. Figma design context/screenshot for 407:15032 confirms the action is present; its open-modal state and authenticated browser interaction remain open.",
};

const employeeProfileAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest exposes the staff profile operations for create, paged list/search/sort, get by profile ID or username/Identity ID, all/active lists, roles, password lookup and update. The NEW Figma directory 461:14896 has ten-row pages, full-name, job-post/signature, phone, birthday, active-state filtering and Excel download. The Figma create screen 463:15479 is implemented as a standalone /employees/new route with matching horizontal field rows, photo selection, multi-role selector, login and temporary password. Department and employment dates are stored in EmployeeProfile.ExtraProperties because the legacy profile/DTO has no dedicated columns. The API returns these values for create/read/list, preserves unrelated properties, and supports clearing dates. Creation keeps the legacy split between host Identity email ({login}@kv.system) and profile email. The employee edit screen uses the legacy literal-space FIO split and exposes department, separate phones and employment dates.",
  permissionsTenantFilters:
    "Profile list/read/create/update/roles/password operations require EmployeeProfileManagement grants in Nest and are restricted to host employee profiles. Create UI is gated by EmployeeProfileManagement.Create, edit controls/avatar upload by Edit, and current-password reveal by Create, matching legacy Profile.Create. GetEmployeeByIdentityIdAsync has no explicit method-level grant in C#; Nest GET /employees/by-identity/:id now requires authentication only and can return a host profile from a tenant session. The profile-ID and username routes retain EmployeeProfileManagement.Get.",
  databaseFilesEventsSideEffects:
    "Creates/updates EmployeeProfiles and host AbpUsers, Identity roles, security stamps and hashed passwords transactionally. Password reset revokes active sessions; legacy reversible password data is stored only when encryption is configured. Employee avatar metadata uses UploadedFiles and image bytes use the public S3 namespace.",
  verification:
    "Disposable PostgreSQL integration covers host employee create/list/all/active/get-by-username/get-by-Identity-ID, including tenant-session lookup without EmployeeProfileManagement.Get, update/password reset/session invalidation, roles and avatar routes. Active/inactive directory filtering, employee XLSX download and round-trip of department, separate phones and employment dates are covered. Search/sort edge cases, role replacement, 100-row export limit, production password encryption settings, Figma browser rendering and employment-date product rules remain open.",
};

const employeeCreatePageAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The legacy OnGetAsync loads the host Identity role catalog and initializes an empty create model; the NEW Figma route 463:15479 loads that catalog only for callers with EmployeeProfileManagement.Create and preselects Administrator when present. If the role catalog is empty or contains no default role, the UI still allows creation with an empty roleNames array, as the legacy service's role loop and Nest DTO permit. OnPostAsync uses a literal-space FIO split for exactly one, two or three tokens, creates a host Identity account with email {login}@kv.system, applies the selected roles, creates EmployeeProfile, then uploads an optional avatar in a separate request. The Nest route and form preserve those fields and the partial-success behavior when avatar upload fails. The Figma form additionally stores department, personal/work phones and employment dates in ExtraProperties because those fields do not exist in the old employee DTO.",
  permissionsTenantFilters:
    "Legacy employee creation requires EmployeeProfilePermissions.Profiles.Create and its role catalog is host-wide. Nest POST /employees requires EmployeeProfileManagement.Create and host scope; the UI hides the form and does not request roles without that grant. The API resolves requested role names case-insensitively and ignores absent names because the old page ignores failed Identity AddToRoleAsync results.",
  databaseFilesEventsSideEffects:
    "Creates a host AbpUser with the login-derived @kv.system Identity email and hashed password, assigns any matching host roles, creates EmployeeProfiles with the separate optional profile email and encrypted password property when configured, and then optionally stores an avatar object and metadata. Account/profile creation is transactional; avatar upload is subsequent and cannot roll back the created employee.",
  verification:
    "PostgreSQL HTTP integration verifies create/profile/Identity projection, omitted Birthday default, role assignment with case-insensitive duplicate role names, legacy behavior for a missing role, and avatar upload/failure handling. Frontend UI tests cover FIO token splitting, default role and multi-role toggling. The UI submit guard requires the role catalog to finish loading but no longer requires at least one role, matching the API and legacy service. Figma frame 463:15479 and its avatar asset were inspected. Live browser walkthrough, production password-encryption configuration and employment-date validation rules remain open.",
};

const employeeDirectoryPageAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor Index is a shell whose DataTables caller provides last-name/job-post/email columns, query filters and page sizes 10/25/50/75/100. Next renders the NEW Figma directory with search, status filter, Excel, 10-row page, full name, JobPost, phone, department and birthday. Department is a new Figma-only field stored in EmployeeProfile.ExtraProperties; the legacy EmployeeProfile and DTO define no source field. The create view also includes separate phones and employment dates. The screenshot confirms the desktop grid but responsive and empty/error states remain open.",
  permissionsTenantFilters:
    "Index requires authentication and its list/read/create methods enforce EmployeeProfileManagement.Get/Create. The Next page gates create and Nest enforces the grant. Directory is host-only, matching the old service's disabled IMultiTenant filter.",
  databaseFilesEventsSideEffects:
    "Read-only EmployeeProfiles joined to non-deleted host Identity users. Department is read from EmployeeProfile.ExtraProperties; employment dates and separate personal/work phone values are returned by the profile API. The Excel route reads the filtered projection and does not write data.",
  verification:
    "Disposable PostgreSQL integration verifies multi-field search, active/inactive filtering, filtered Excel download and create/read/list round-trip of Figma Department, personal/work phones and employment dates. Backend and frontend typecheck pass; the full disposable backend suite passes (93 unit, 48 integration). Figma contexts 461:14896 and 463:15479 were inspected; browser rendering, responsive, empty/error states, legacy filter query behavior and employment-date rules remain to verify.",
};

const employeeAvatarAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest accepts employee avatar uploads by profile ID and the compatibility route also resolves Identity ID, stores file metadata, assigns UserAvatarFileId, serves image bytes with a private no-store response, and queues the replaced object for unreferenced-file cleanup. The ordinary /employees/:id/avatar and /employees/by-identity/:id/avatar routes apply the current tenant filter and return the default avatar when the profile is outside that tenant; the separate legacy EmployeeAvatarController route explicitly switches to the host tenant and remains available to authenticated tenant callers. Create and edit screens expose file inputs, matching the old CreateEmployee/EditEmployee page flows.",
  permissionsTenantFilters:
    "Upload requires EmployeeProfileManagement.Edit and remains host-profile scoped. Ordinary REST avatar reads require authentication only and keep the current tenant filter used by the Application service; only the distinct EmployeeAvatarController compatibility route changes to the host tenant, as the legacy controller does. The REST compatibility URL resolves Identity ID; the Application service uses EmployeeProfile ID.",
  databaseFilesEventsSideEffects:
    "Writes image bytes to the public S3 host namespace before the database transaction; transaction inserts UploadedFiles and changes EmployeeProfiles.UserAvatarFileId. Failed transactions attempt S3 compensation; replacements enqueue file.delete-if-unreferenced. PNG, JPEG and WebP up to 5 MB are accepted, preserving the existing Next API validation, which is stricter than the old unrestricted IRemoteStreamContent method.",
  verification:
    "Disposable PostgreSQL plus local HTTP S3 integration verifies default images for missing profiles, byte-for-byte host reads by profile and Identity ID, tenant-scoped default images from both ordinary REST paths, host-wide reads through the explicit legacy controller for an authenticated tenant caller, upload, replacement cleanup job, and rejection of non-image data. The full backend runner passes 106 unit and 49 HTTP integration tests. Real S3, rollback under storage outage, file-size boundary and exact old public-blob URL behavior remain to verify.",
};

const legacyEmployeeAvatarControllerAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The old EmployeeAvatarController.Avatar accepted optional employeeId and the legacy misspelled indentityUserId. When an Identity user resolves to a non-deleted host EmployeeProfile, that profile takes precedence; otherwise employeeId is the fallback. The Nest compatibility endpoint GET /employee-avatar/avatar preserves that resolution, authentication, host tenant scope, octet-stream response, 180-second public cache, and default-avatar.png fallback. The Next route /EmployeeAvatar/Avatar preserves the Razor Url.Action URL used by legacy ticket and employee pages.",
  permissionsTenantFilters:
    "The old action requires authentication but declares no leaf permission. Nest's global AuthGuard requires a valid session; host-only employee resolution mirrors CurrentTenant.Change(null), including for authenticated tenant callers. Invalid nonempty GUID query values are rejected.",
  databaseFilesEventsSideEffects:
    "Read-only lookup of a non-deleted host EmployeeProfile and its UploadedFiles metadata, followed by a read from the employee avatar blob container. No database or object-store writes occur. Missing employee, metadata, or blob returns the shipped default avatar image.",
  verification:
    "Disposable PostgreSQL HTTP integration verifies profile and Identity ID resolution, Identity-ID precedence, employeeId fallback when the identity is unknown, default image bytes, legacy content/cache headers, and anonymous 401. Browser rendering of the preserved Razor URL and production S3/local-file cutover remain open.",
};

const customerBirthdayAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest GET /users/birthdays reproduces annual birthday matching by substituting the current year, clamps February 29 to the last day of February in non-leap years, includes both requested dates, and orders by month/day/name. It is also the destination for the former Next SQL route.",
  permissionsTenantFilters:
    "Host staff only. The old Application method requires Customer.Profile.Get; current REST compatibility requires CustomerManagement.Get. This grant difference remains explicit for final authorization review. Records span customer tenants, matching the old disabled multi-tenancy filter.",
  databaseFilesEventsSideEffects:
    "Read-only query of CustomerUserProfiles joined to non-deleted AbpUsers and TenantProfiles; no file, event or background-job effects.",
  verification:
    "Disposable PostgreSQL integration checks exact-day inclusion, adjacent-day exclusion, tenant-profile result visibility and tenant caller denial. February 29, reversed ranges and the old ABP grant are still open.",
};

const customerUserAvatarAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest exposes customer-scoped avatar read/upload routes for the active editor, a host-only Identity ID compatibility route, and the original ABP operation at POST /api/app/customer-user-profiles/upload-avatar/:customerUserId. The original operation is authenticated-only, accepts multipart field request, looks up the profile ID with the multi-tenant filter disabled, and stores the object using the caller's unchanged CurrentTenant context. The old EditEmployeeModal file input remains commented out; the active profile editor is a separate Figma-driven flow.",
  permissionsTenantFilters:
    "The original Application compatibility operation requires a valid session but no leaf permission and performs a profile-ID lookup without a tenant filter, matching UploadAvatarAsync; it therefore permits a tenant session to address a profile from another tenant. The newer UI route remains customer-scoped and validates the URL tenant. Identity-ID compatibility routes retain their UserManagement.Get/Edit host-staff grants.",
  databaseFilesEventsSideEffects:
    "The active UI route validates PNG/JPEG/WebP up to 5 MB, writes bytes before its metadata transaction, updates CustomerUserProfiles.UserAvatarFileId and audit fields, compensates failed persistence, and queues replaced blobs. The legacy Application route accepts the raw stream without image/type/size validation, inserts UploadedFiles metadata and updates the profile inside its unit of work, writes to the public S3 key for the unchanged caller tenant, and does not enqueue deletion of the previous avatar.",
  verification:
    "Disposable PostgreSQL plus local HTTP S3 integration checks the legacy POST with a tenant session lacking UserManagement.Edit and EmployeeManagement.Edit, multipart field request, arbitrary application/octet-stream bytes, metadata/audit fields, cross-tenant host upload, caller-tenant S3 key, and no old-blob cleanup. The separate UI endpoint checks missing-avatar 204, tenant ownership, replacement cleanup and non-image rejection. A fault-injection trigger rejects UploadedFiles metadata after S3 PUT and verifies HTTP 500, S3 compensation, and preservation of the prior avatar reference. Real S3, failed S3 PUT/failed compensation, file-size boundary and exact old public-blob URL behavior remain to verify.",
};

const customerUserListAudit = {
  auditStatus: "partial",
  parityEvidence:
    "GET /customers/:id/users applies customer-scoped filtering by first/last/middle name, job title and a lower birthday bound; zero page size defaults to ten, default ordering is newest profile first, and legacy aliases plus scalar and comma-separated multi-column sorting are supported. The customer details UI consumes this paged result, adds a cross-field searchStr filter, and matches NEW Figma node 398:13640's six columns, including a separate five-star rating column. averageRating and ratingCount are grouped for only the current page; they are based on CustomerUserRatings and are separate from Ticket.Rating.",
  permissionsTenantFilters:
    "Nest requires EmployeeManagement.Get, which is the exact legacy CustomerUserPermissions.CustomerUsers.Get grant. The list is restricted to the requested customer; tenant principals can only query their own customer. Deleted Identity users are excluded.",
  databaseFilesEventsSideEffects:
    "Read-only Prisma count and page queries over CustomerUserProfiles joined to non-deleted AbpUsers and TenantProfiles; no file, event or background-job effects.",
  verification:
    "Disposable PostgreSQL integration checks exact search for first, middle name, job title and birthday lower bound, default size, ascending and multi-column sorting, invalid optional date behavior, page contents, totalCount, searchStr, and that list average/count match the saved profile rating. Frontend renders populated and empty star states from the aggregate. Dynamic LINQ method expressions, locale-specific ordering, browser screenshots and responsive comparison remain outside the verified contract.",
};

const customerIdentityProfileAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The former /api/v1/users/:identityUserId/profile GET/POST/PATCH now proxies to Nest. It looks up CustomerUserProfiles by IdentityUserId, can create the legacy profile with the Identity ID as profile ID, and updates both AbpUsers identity fields and CustomerUserProfiles fields in one transaction.",
  permissionsTenantFilters:
    "The v1 compatibility contract requires host staff plus EmployeeManagement.Get/Create/Edit, matching its former Next authorization wrapper. The underlying C# GetCustomerByIdentityUserIdAsync and UpdateAsync had only global login authorization, so this wrapper grant is stricter than direct Application service calls; CreateByIdentityIdAsync requires EmployeeManagement.Create. Host staff can resolve tenant users; tenant callers are denied.",
  databaseFilesEventsSideEffects:
    "Read and update use CustomerUserProfiles.IdentityUserId and linked AbpUsers; profile creation locks the Identity row and writes a profile transactionally with TenantId inherited from Identity. Updates preserve the legacy split between identity email/name/phone and customer profile fields and refresh modification/concurrency audit data.",
  verification:
    "Disposable PostgreSQL integration checks create, Identity-ID read, dual-table update, specialist projection, and a duplicate-free identity profile. Differences between direct ABP service calls and the legacy Next API authorization wrapper remain explicit.",
};

const customerIdentityOperationsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest exposes GET /users/identities?tenantId, GET /users/customer-profiles/:profileId/identity, GET /users/customer-profiles/:profileId/roles, GET /users/customer-profiles/:profileId/password, and PUT /users/customer-profiles/:profileId/password. Profile IDs resolve through CustomerUserProfiles.IdentityUserId, including when profile and Identity IDs differ. Identity responses omit hashes and security stamps. Customer-user creation and password reset preserve the legacy reversible EncryptedPassword property when the legacy encryption key is configured; reset also updates the Identity hash and invalidates active sessions. The separate legacy Next.js /api/v1/identities directory contract is preserved through Nest /users/identity-directory with paging, search, profile-presence flags, and its original page response shape.",
  permissionsTenantFilters:
    "Identity list and roles/profile reads require EmployeeManagement.Get, matching CustomerUserPermissions.CustomerUsers.Get. Password reveal requires EmployeeProfileManagement.Create, matching the old GetUserPasswordAsync attribute; reset requires EmployeeManagement.Edit, matching ResetUserPasswordByIdAsync. The C# methods disable multi-tenancy, and these profile-ID routes preserve global lookup semantics while retaining soft-delete filtering for Identity users where the old Identity repository applied it.",
  databaseFilesEventsSideEffects:
    "Reads join CustomerUserProfiles to AbpUsers by the profile's IdentityUserId and roles through AbpUserRoles. Reset validates the tenant's Identity password policy, replaces the password hash, rotates SecurityStamp/ConcurrencyStamp, updates password and audit timestamps, clears lockout failures, writes the encrypted profile password when configured, revokes AuthSessions and NextSessions, and records ResetPassword in SecurityLogs. No S3 or background-job effects.",
  verification:
    "Disposable PostgreSQL integration passes in backend/tools/test-local.ps1 (14/14 unit, 28/28 integration). Coverage checks identity DTO safety and tenant list lookup, the legacy paged identity-directory response and profile flags, roles, profile-ID-to-Identity-ID mapping with a deliberately different profile ID, password create/reveal/reset round-trip, session revocation, rejection of the old password, and the missing-password fallback. The customer user screen now exposes role names, permission-gated reveal and password reset. Exact Figma layout/state comparison remains open because the connected Figma MCP still returns a Starter tool-call limit.",
};

const customerClientRoleAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The legacy CreateClientRoleAsync creates the tenant role `Клиент` and grants Contract.Get, Ticket.Edit/Create, StoriesManagement.Get, Event.Get, Calendar.Get/Create/Edit/Delete, and TicketAttachments.Create/Get. Nest auth.ensureClientRole creates the same tenant role and writes the same 11 role grants from the canonical legacy permission catalog. Customer provisioning and tenant-user registration invoke this helper transactionally.",
  permissionsTenantFilters:
    "The role belongs to the customer tenant and grants apply only through provider R / `Клиент`. The legacy helper itself has no method-level permission; it is called by customer provisioning and customer-user creation paths, whose outer operations require their respective Create permissions.",
  databaseFilesEventsSideEffects:
    "Creates AbpRoles and AbpPermissionGrants rows for the tenant; does not add user-role membership itself. Registration assigns the created role to the new tenant user. The grants are idempotently ensured in Nest and are part of the caller's transaction.",
  verification:
    "The disposable PostgreSQL integration test for POST /customers queries the tenant's ProviderName=R, ProviderKey=Клиент grants and asserts exact equality with the canonical 11-item clientPermissions set. The shared `ensureClientRole` helper is also used by tenant user registration. Figma screens and every caller's legacy permission boundary remain open.",
};

const customerSpecialistsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest GET /users/specialists reproduces CustomerUserProfilesAppService.GetSpecialistsAsync by returning customer-user profiles with TenantId IS NULL, excluding deleted Identity users but retaining inactive accounts. It is separate from GET /specialists, which serves EmployeeProfiles for ticket assignment and excludes inactive users.",
  permissionsTenantFilters:
    "Requires EmployeeManagement.Get, exactly CustomerUserPermissions.CustomerUsers.Get. The query intentionally spans the host profiles; tenant callers with this grant see the same host-only result as the old disabled multi-tenancy filter.",
  databaseFilesEventsSideEffects:
    "Read-only Prisma query over CustomerUserProfiles with linked AbpUsers; no writes, files or jobs.",
  verification:
    "Disposable PostgreSQL integration verifies the Identity-ID-created profile appears in the list and remains visible when its user is inactive. Exact DTO nested Identity fields and the old database's implicit ordering are not specified by the C# method and remain open.",
};

const customerUserProfileListAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest GET /users/customer-profiles ports GetCustomerUserProfileListAsync as an unpaged CustomerUserProfileDto list including profile fields, Identity username/phone/activity, tenant ID, and organization display name. The manager selector consumes this route and applies the legacy host-only/nonblank-surname filter and surname ordering.",
  permissionsTenantFilters:
    "Requires EmployeeManagement.Get (the imported CustomerUserPermissions.CustomerUsers.Get grant). Host callers receive profiles across tenant boundaries, matching the old disabled multi-tenancy filter. Soft-deleted Identity users are excluded; inactive users remain visible.",
  databaseFilesEventsSideEffects:
    "Read-only query of CustomerUserProfiles joined to AbpUsers and TenantProfiles; no events, files, or writes.",
  verification:
    "Disposable PostgreSQL integration verifies host and tenant profiles are both returned with their respective tenant IDs, plus Identity username and manager-selector behavior. Exact legacy AutoMapper null-field behavior and visual Figma modal states remain open.",
};

const customerProfileLookupAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Nest GET /users/customer-profile?userName= reproduces GetCustomerByUserNameAsync with exact username matching and the full CustomerUserProfileDto projection, including Identity username/phone/activity and TenantProfile display name. Customer GET /customers/:id/users/:profileId resolves by CustomerUserProfiles.Id and now returns the DTO profile fields plus Identity and audit fields, including when profile ID differs from IdentityUserId. The client portal itself reads by the authenticated Identity ID.",
  permissionsTenantFilters:
    "The username lookup requires global authentication only, matching the C# method's lack of a method-level grant, and intentionally has no tenant filter. The profile-ID customer route requires EmployeeManagement.Get and restricts reads to the requested customer; this is stricter than the C# GetAsync method, which disabled multi-tenancy and had no explicit grant, but matches the replacement customer detail screen's access boundary.",
  databaseFilesEventsSideEffects:
    "Profile reads join CustomerUserProfiles to AbpUsers by IdentityUserId and TenantProfiles by TenantId, and read backend.user_presence. Authenticated requests write the presence row at most once per 30 seconds per user; UserName lookup preserves legacy first-match behavior, profile lookup returns linked Identity fields, and avatar remains served by its separate route.",
  verification:
    "Disposable PostgreSQL HTTP integration checks exact username lookup, missing-user null, required query validation, mapped phone/activity/organization fields, profile-ID lookup with a deliberately divergent ID, and the scoped customer profile page. It also checks online presence and last-seen after the five-minute threshold. Cross-tenant duplicate usernames still follow unordered database first-match semantics as in the original C# query.",
};

const customerProfileUpdateAudit = {
  auditStatus: "partial",
  parityEvidence:
    "PUT /customers/:customerId/users/:profileId applies CustomerUserProfilesAppService.UpdateAsync by profile ID. It updates profile name, job, address, note, birthday and non-empty profile email, plus linked Identity phone and audit fields. The source calls IdentityUser.SetPhoneNumber(phone,false) on every profile update, clearing PhoneNumberConfirmed even when the value is unchanged; Nest now mirrors this. Figma-only multi-phone editing updates the ordered ExtraProperties.PhoneNumbers list and projects its first item to Identity; any old single-phone caller clears that list, including an update that omits phoneNumber, so reads cannot return stale numbers and legacy replacement behavior is retained. The route no longer adds a tenant scope or method permission, matching the C# service's disabled multi-tenant filter and authentication-only page boundary.",
  permissionsTenantFilters:
    "C# UpdateAsync has no method-level authorization and disables IMultiTenant; Nest requires only global authentication and resolves the profile across tenants. The customerId URL segment remains for existing route compatibility and does not narrow the target row.",
  databaseFilesEventsSideEffects:
    "One transaction updates CustomerUserProfiles and the linked AbpUsers row. Empty/null email preserves the profile email; absent other fields map to the null/empty values used by the C# DTO, Identity phone is assigned even when absent, and PhoneNumberConfirmed is set false on every profile update.",
  verification:
    "PostgreSQL integration calls the update route as a tenant actor without edit permission against another tenant profile and verifies all profile fields, linked Identity phone, cleared PhoneNumberConfirmed (including when the phone is unchanged), and audit modifier IDs. It also verifies multi-phone create/read/update and old single-phone updates with/without phoneNumber clearing extension data while preserving EncryptedPassword. Figma details form and authenticated browser visual comparison remain open.",
};

const customerProfileDeleteAudit = {
  auditStatus: "partial",
  parityEvidence:
    "DELETE /customers/:customerId/users/:profileId hard-deletes the profile and soft-deletes its linked Identity user, matching CustomerUserProfilesAppService.DeleteAsync. The lookup is by profile ID across tenants; EmployeeManagement.Delete remains the source's host-only permission.",
  permissionsTenantFilters:
    "Both require EmployeeManagement.Delete, a host-only permission. C# disables the multi-tenant filter; Nest ignores the compatibility customerId segment and resolves the profile globally by ID.",
  databaseFilesEventsSideEffects:
    "The profile row is removed; the Identity row is marked IsDeleted with deletion and modification audit fields. Identity IsActive and SecurityStamp remain unchanged, and existing session rows are not explicitly revoked, matching repository soft-delete semantics. Nest clears restrictive nullable profile references before delete for database FK compatibility.",
  verification:
    "PostgreSQL integration deletes a profile through a deliberately mismatched customerId segment and verifies profile removal, Identity soft deletion, unchanged IsActive/SecurityStamp, and unchanged active-session count. The login attempt is rejected because the account is soft-deleted.",
};

const customerUserCreateWithIdentityAudit = {
  auditStatus: "partial",
  parityEvidence:
    "CreateWithIdentityUserAsync creates an Identity account and CustomerUserProfile together under the supplied tenant. Identity email remains `{login}@kv.system`, while the profile stores the submitted email; the first phone is stored on Identity, profile carries name/job/birthday/avatar and the reversibly encrypted legacy password, and the tenant Client role is assigned. Nest POST /customers/:id/users implements the same identity/profile split, role grant, and legacy password property transactionally. Figma node 419:16112 adds repeatable phone fields absent from the source DTO; Nest stores the full ordered list in CustomerUserProfile.ExtraProperties.PhoneNumbers and retains the first value in the legacy Identity column, with fallback reads for existing profiles.",
  permissionsTenantFilters:
    "C# requires CustomerUserPermissions.CustomerUsers.Create (mapped to EmployeeManagement.Create). The method changes CurrentTenant to the requested tenant; Nest restricts this provisioning route to authorized host users and requires a live customer tenant.",
  databaseFilesEventsSideEffects:
    "Creates AbpUsers, CustomerUserProfiles and role membership; ensures tenant Client role/grants and stores EncryptedPassword when its legacy key is configured. Nest runs account, profile and role changes in one database transaction and writes its UserCreated security log as additional behavior.",
  verification:
    "Disposable PostgreSQL integration checks profile and Identity fields, the login@kv.system versus profile email split, password hash and encrypted legacy-password state, role membership, avatar metadata, permission denial, duplicate login and rollback behavior, plus multiple-phone create/read/update and compatibility with the old single-phone update contract. Legacy CreateEmployeeModal additionally applies MinLength(10), while ServerWebModule sets global Identity RequiredLength=1, RequireLowercase=true, RequireDigit/RequireUppercase/RequireNonAlphanumeric=false. The customer-user Nest DTO enforces the page's 10-character minimum; HTTP integration rejects a 9-character password and accepts a 10-character lowercase-plus-digit password. Exact generated-ABP error serialization remains open.",
};

const customerCreateEmployeePageAudit = {
  auditStatus: "partial",
  parityEvidence:
    "CreateEmployeeModal GET initializes the supplied tenant. POST splits required FIO on literal spaces into LastName, FirstName and remaining MiddleName before calling CreateWithIdentityUserAsync. The new user route uses one required FIO field and the same 1/2/3+ token mapping; JobPost, email, login and password are required. Manual password minimum is 10 characters; the legacy generator produces 12 characters with lowercase, uppercase, digit and special character, and the target now provides generator and show/hide controls. Figma node 419:16112 shows the customer field, then FIO, job title, phone, email, birthday, login and temporary password, beside a customer summary; the target follows that field order and renders INN/KPP, address, phone, email, website, description and service packages in a responsive sidebar. Figma's add-phone control has no corresponding multi-number legacy data contract. The target implements add/remove phone rows as a Figma-only extension: the first value stays in Identity PhoneNumber and the ordered list is stored in CustomerUserProfile.ExtraProperties.PhoneNumbers.",
  permissionsTenantFilters:
    "The Razor page requires authentication and its service call requires CustomerUserPermissions.CustomerUsers.Create. Nest maps creation to EmployeeManagement.Create, validates customer scope and restricts user creation to host staff.",
  databaseFilesEventsSideEffects:
    "Creates tenant-scoped Identity account and CustomerUserProfile, client role membership and encrypted legacy password; optional avatar upload is a separate authorized operation after profile creation. Nest uses one provisioning transaction for the account/profile/role and stores the legacy password property.",
  verification:
    "Frontend typecheck and all 108 repository tests pass. Unit tests cover the literal-space FIO parser including one, two, three and repeated-space cases, password length and all four generated character classes. Disposable PostgreSQL HTTP integration rejects a 9-character manual password and accepts a 10-character password without extra Identity character classes, matching CreateEmployeeModal plus ServerWebModule settings; it also checks optional phone/birthday, Identity/profile email separation and multiple-phone create/read/update. The add-phone control in Figma node 419:16112 supports add/remove rows. Pixel/browser comparison and authenticated UI-to-database walkthrough remain open.",
};

const customerMainCreatePageAudit = {
  auditStatus: "partial",
  parityEvidence:
    "CreateCustomer GET loads Regions and employee responsible choices. POST creates an AbpTenant, TenantProfile, four localized contract statuses and the initial customer Identity/profile, then links the contact and commits one unit of work. Its FIO mapping uses GetFullNameByString: dots are separated, whitespace collapses, and the original >3-token middle-name loop drops/concatenates tokens in a specific way. Nest now reproduces that helper exactly for customer/contact creation. The new editor maps the company and contact fields, uses the same server-side name split, and transactionally creates organization, statuses, client role and optional contact; it intentionally allows an organization without contact and adds editor metadata.",
  permissionsTenantFilters:
    "The Razor page requires authentication; CreateAsync requires CustomerManagement.Create and CreateWithIdentityUserAsync requires CustomerUsers.Create. Nest editor requires the corresponding CustomerManagement.Create and EmployeeManagement.Create grants and restricts organization creation to host actors.",
  databaseFilesEventsSideEffects:
    "Creates tenant/profile/statuses, client role/grants, Identity user/profile, contact assignment and tenant-created lifecycle event inside the source unit of work. Nest performs these writes transactionally and persists a tenant.created outbox job; user creation also stores the legacy encrypted password.",
  verification:
    "Backend tests compare legacy FIO splitting for punctuation, repeated whitespace, three tokens and four-or-more tokens. Disposable PostgreSQL integration covers creation with/without contact, Identity/profile email, roles, localized contract statuses, permissions, rollback and outbox. The optional-contact difference, response/validation recovery flow, and Figma create-customer states remain open.",
};

const customerCreateModalPageAudit = {
  auditStatus: "partial",
  parityEvidence:
    "CreateCustomerModal is opened from the legacy customer table and presents a compact company form plus admin email/password. The live customer directory now exposes a matching compact dialog with all source fields, required company values, email/password equality validation, pending/error/success states and a narrow-screen layout; it posts the unchanged legacy contract to Nest POST /customers/compact-modal. The endpoint creates Tenant/Profile/statuses and the initial unnamed account with Login equal to AdminEmailAddress, then returns NoContent. The full-page Figma editor remains a separate richer workflow.",
  permissionsTenantFilters:
    "The Razor modal requires authentication and underlying calls require CustomerManagement.Create plus CustomerUsers.Create (mapped to EmployeeManagement.Create). The dialog is shown only when both create grants are present; Nest independently enforces both grants, and tenant actors are denied.",
  databaseFilesEventsSideEffects:
    "Transactional creation of tenant, company profile, localized statuses, tenant client role/grants, Identity user and profile, plus tenant-created event. Nest preserves the legacy email-as-login, unnamed profile, encrypted password property when configured, and queues the tenant.created lifecycle job through its outbox.",
  verification:
    "Frontend tests, TypeScript, targeted ESLint and production build pass. Disposable PostgreSQL HTTP integration covers tenant denial (403), host denial when only CustomerManagement.Create is granted (403), valid creation (204), equality validation without partial tenant creation, localized statuses, email-as-login, unnamed Identity/profile projection, role grants, password encryption and lifecycle job. Unit tests cover the compact-button gate with no grants, either single grant, and both grants. Authenticated headless-Chrome UI-to-PostgreSQL flow posts 204, shows the success state, refreshes the customer list, and SQL confirms all tenant/account/status/role/grant/outbox effects; malformed optional contact email is accepted as in Razor. Browser checks cover centered 960×635 desktop dialog at 1920×1670, 390×844 single-column layout without horizontal overflow, equality rejection without an HTTP request, and Escape close. Exact old Bootstrap modal/Figma geometry remains open; no matching NEW Figma frame has been confirmed.",
};

const customerUserProfileCreateAudit = {
  auditStatus: "partial",
  parityEvidence:
    "CustomerUserProfilesAppService.CreateAsync creates a CustomerUserProfile for the supplied IdentityUserId, profile ID, avatar and TenantId, then copies name, birthday, job, country/city/street and note. It does not update Identity, email, roles, password or user events. Nest POST /users/customer-profiles performs the same profile-only insert and returns the legacy projection.",
  permissionsTenantFilters:
    "C# requires CustomerUserPermissions.CustomerUsers.Create and disables IMultiTenant, allowing global profile insertion for a caller with that grant. Nest preserves the host-only EmployeeManagement.Create grant and runs the insert in a transaction.",
  databaseFilesEventsSideEffects:
    "Writes one CustomerUserProfiles row with ABP audit/concurrency fields. No Identity or role mutation, files, event, notification or background job is produced.",
  verification:
    "Disposable PostgreSQL HTTP integration verifies host success, tenant denial, supplied IDs and profile fields, creator audit fields, unchanged linked Identity fields, and no role/event side effects. Exact generated-ABP response and invalid foreign-key error parity remain open.",
};

const customerEventsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "GET /customers/:id/events ports GetCustomerEventsAsync: it filters non-deleted history by the requested ticket tenant and strict start/end timestamps, sorts newest first, applies skip/take with a 10-row zero-size default, and preserves the legacy actions for assignment/closure, limit changes, hidden messages and comments. The customer screen keeps the legacy `/tickets/details/:id` DTO URL contract but translates it to the new `/tickets/:id` route before navigation.",
  permissionsTenantFilters:
    "The C# method uses CustomerPermissions.Profiles.Get (CustomerManagement.Get) and disables the multi-tenant filter; Nest applies the same grant and filters only by the supplied tenant ID. PostgreSQL integration verifies grant denial and confirms an authorized tenant actor can read a foreign tenant's event. Unknown tenant IDs return an empty page because neither implementation requires a TenantProfile row for the history query.",
  databaseFilesEventsSideEffects:
    "Read-only join of TicketHistory to its Ticket and optional AbpUser creator; soft-deleted history and tickets are excluded. No file writes or background jobs are involved.",
  verification:
    "Disposable PostgreSQL integration verifies event descriptions/actions, assignment-versus-closure, subject and URL, paging/default size, strict date boundaries, hidden-message inclusion, tenant permission denial, authorized cross-tenant reads, and empty results for unknown tenant IDs. Frontend regression tests verify the legacy URL resolves to the current ticket route. Figma journal layout/state comparison remains open.",
};

const customerGenericCrudAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The generic customer detail GET and PUT use global TenantProfile ID lookups when the matching CustomerManagement.Get or CustomerManagement.Edit grant is present. C# GetAsync explicitly disables IMultiTenant; TenantProfile does not implement IMultiTenant, so generic UpdateAsync also has no organization filter. The separate editor GET/PUT remains scoped. Full generic DTO/AutoMapper parity, including CreatorId behavior, remains open.",
  permissionsTenantFilters:
    "GET requires CustomerManagement.Get; PUT requires CustomerManagement.Edit. Cross-tenant IDs are accepted with the corresponding grant, matching the C# generic CRUD service. Missing and soft-deleted companies return not found.",
  databaseFilesEventsSideEffects:
    "GET is read-only. PUT replaces DTO-backed company fields and updates audit metadata; the source generic method writes no explicit Identity security log, file, or background event.",
  verification:
    "Disposable PostgreSQL integration checks denial without grants and cross-tenant read plus no-op replacement with CustomerManagement.Get/Edit. Existing tests cover required names, nullable/default replacement, field acceptance, and persisted values. Exact CreatorId mapping and visual editor parity remain open.",
};

const customerGenericListAudit = {
  auditStatus: "partial",
  parityEvidence:
    "GenerateCustomerTableAsync delegates to CrudCustomerAppService.GetListAsync. The Nest XLSX path uses the same generic filters: SearchStr across company/address/INN/KPP/region, dedicated long/short/address fields, ManagerId, SearchByActive, skip/take and default short-name descending order. Separate region/package/responsible filter fields are ignored by the legacy generic method. TenantProfile is not IMultiTenant, so authorized tenant users query all non-deleted companies. ABP Dynamic LINQ sorting and direct generated-proxy route compatibility remain open.",
  permissionsTenantFilters:
    "Requires CustomerManagement.Get. Global TenantProfile lookup applies only soft-delete filtering; a tenant caller with the grant sees all companies, matching C# entity metadata and source query.",
  databaseFilesEventsSideEffects:
    "Read-only TenantProfiles query and in-memory XLSX generation; no persistent write, file storage, event or job side effect.",
  verification:
    "Disposable PostgreSQL integration checks denial without CustomerManagement.Get and parses the XLSX from an authorized tenant actor to verify a matching foreign customer row. Existing tests cover source Search.SearchStr mapping and workbook structure. Dynamic sort edge cases remain open.",
};

const customerSearchListAudit = {
  auditStatus: "partial",
  parityEvidence:
    "GET /customers maps CrudCustomerAppService.GetListCustomersBySearchAsync, including organization/contact/manager/region/tax SearchStr clauses, exact responsible-manager surname, identity/profile relation filters, active state, ManagerId relation, paging and default short-name descending order. TenantProfile is not IMultiTenant, so the C# query is global even when TryDisableMultiTenantAsync leaves the filter enabled. Nest now uses the same global non-deleted row set. The newer region/package filters are UI additions and dynamic-sort edge cases remain open.",
  permissionsTenantFilters:
    "Requires CustomerManagement.Get. The C# method has no caller-owned organization predicate; Nest no longer scopes the list to actor.tenantId. Soft-deleted rows remain excluded.",
  databaseFilesEventsSideEffects:
    "Read-only joins from TenantProfiles to region, manager relations, responsible employee and contact profile; no write, file, event or background job side effect.",
  verification:
    "Disposable PostgreSQL integration verifies the route denies callers without CustomerManagement.Get, then checks active-state filtering and visibility of another live tenant's customer when a grant is present. Search edge cases and Figma directory states remain open.",
};

const customerDirectoryPageAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The current Next /customers route renders LiveCustomers against Nest GET /customers. It retains the search, region/package/responsible filters, manager-specific list, 10/25/50/75/100 page sizes, permission-gated deletion, and Figma directory columns. The NEW Figma node 370:934 screenshot confirms the desktop list structure, toolbar, five data columns, and 10-row page. The page-level C# handler and its exact filter-modal caller sequence still need source-by-source comparison.",
  permissionsTenantFilters:
    "The list API requires CustomerManagement.Get and retains the legacy global TenantProfile query scope; the current page also loads the signed-in user and list catalogs. Exact Razor page policy and permission-gated visibility of every toolbar action remain open.",
  databaseFilesEventsSideEffects:
    "Read-only customer, region, package, and current-user reads. Delete remains an explicit separate CustomerManagement.Delete action and is not triggered by list rendering.",
  verification:
    "Frontend typecheck and targeted ESLint pass; frontend unit suite passes 56/56 and customer directory query tests pass 3/3. Disposable PostgreSQL tests cover customer list filters and grants. Figma screenshot is available, but a rendered browser comparison, expanded-filter state, and all page-level C# caller details remain open.",
};

const customerDirectoryExcelPageAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The NEW Figma directory includes an Open in Excel action. Next builds /api/v1/reports/customers with active search, manager, address, region, package, name, and responsible-manager filters. Nest now maps the corresponding Search.* values into the customer report query, caps output at 100 rows, and retains legacy workbook columns/name. The original C# page-to-GetListAsync filter mapping is not locally available for a complete comparison; legacy generic export ignored some secondary list filters, so exact parity versus current-list filter parity remains an explicit open decision.",
  permissionsTenantFilters:
    "The report requires CustomerManagement.Get. Export uses the same global non-deleted TenantProfile scope as the source generic query; it does not make managerId an authorization boundary.",
  databaseFilesEventsSideEffects:
    "Read-only filtered customer query and in-memory XLSX generation; no persistent files, events, or background jobs are written.",
  verification:
    "Frontend customer-directory tests verify the Search.* export URL. Disposable PostgreSQL parses the returned XLSX and verifies exact responsible-manager surname plus Identity ID filtering and empty output for an unmatched manager ID. Region/package/active XLSX cases and populated legacy-workbook comparison remain open.",
};

const customerContactAssignmentAudit = {
  auditStatus: "partial",
  parityEvidence:
    "UpdateContactUserProfileAsync disables IMultiTenant for TenantProfile and CustomerUserProfile lookups, assigns a profile from any tenant by its ID, clears the contact when the ID is null or unknown, and silently does nothing when the company does not exist. Nest preserves these lookup and mutation semantics and returns an empty success response. The separate customer-editor save operation retains its own same-company validation.",
  permissionsTenantFilters:
    "Requires CustomerManagement.Edit. The method has no caller-owned organization or profile-tenant check after granting access; the Nest route now matches. Missing/soft-deleted TenantProfile is a no-op.",
  databaseFilesEventsSideEffects:
    "Updates TenantProfiles.ContactUserProfileId and audit stamp only when the company exists. The C# method writes no explicit Identity security log, event or file; Nest no longer does so either.",
  verification:
    "PostgreSQL HTTP integration links a profile without same-tenant validation, clears on null and unknown IDs, and verifies that no CustomerContactChanged security log is written. Figma editor state remains open.",
};

const customerManagerAssignmentCountAudit = {
  auditStatus: "partial",
  parityEvidence:
    "GetCountResponsibleManagerByCustomerUserProfileIdAsync disables IMultiTenant and counts non-deleted TenantProfiles whose ResponsibleManagerId equals the supplied profile ID. The customer editor performs the same global, soft-delete-filtered count before it removes the global `Ответственный менеджер` role, then grants that role to the new manager and updates the assignment in one transaction.",
  permissionsTenantFilters:
    "The method declares no leaf grant and relies on the authenticated customer Details workflow. Its multi-tenant filter is explicitly disabled. Nest implements the count as part of the CustomerManagement.Edit guarded editor save transaction.",
  databaseFilesEventsSideEffects:
    "Read-only TenantProfiles count; role membership and ResponsibleManagerId changes belong to the Details POST caller. Nest applies both role changes and the organization update transactionally.",
  verification:
    "Disposable PostgreSQL integration assigns a manager, verifies the role grant, clears the final assignment and verifies role removal only when no other non-deleted company remains. Exact old Details-page request sequence and Figma control states remain open.",
};

const customerCreateAudit = {
  auditStatus: "partial",
  parityEvidence:
    "CrudCustomerAppService.CreateAsync requires CustomerManagement.Create, disables IMultiTenant for TenantProfile creation, creates the tenant client role and four localized contract statuses, and commits them in a unit of work. Nest POST /customers provisions those records transactionally through its compatibility flow; the customer editor has a separate create workflow with optional contact creation and the same role/status catalog. A direct field-by-field response, validation, and status edge comparison remains open.",
  permissionsTenantFilters:
    "C# requires CustomerManagement.Create and is invoked after host-tenant creation by its Razor caller. Nest provisioning accepts the legacy CustomerManagement.Create or EmployeeManagement.Create path and enforces host-only access; tenant callers are denied.",
  databaseFilesEventsSideEffects:
    "Creates AbpTenants, TenantProfiles, tenant role/grants, four ContractStatuses and the user/profile when requested. All target inserts share a transaction and a tenant-created outbox record; downstream RabbitMQ delivery is a separate lifecycle concern.",
  verification:
    "Disposable PostgreSQL HTTP tests cover creation with and without contact, host permission, tenant denial, localized statuses, atomic rollback after profile insert failure, role/grant records, and tenant-created outbox contents. Direct ABP DTO response and remaining validation edges remain open.",
};

const customerUpdatePageAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor UpdateCustomer GET loads the global company DTO, regions, employee responsibles and up to 100 same-customer user profiles with the current ContractOwner selected. POST maps the organization form into CreateUpdateCustomerDto, updates TenantProfile, optionally assigns the selected ContactUserProfileId, then redirects to Details. The new /customers/:id/edit editor covers company fields, region and responsible manager and now exposes the legacy delete action to CustomerManagement.Delete users. It edits contact data inline instead of preserving the legacy existing-profile selector and its 100-row limit; field validation, endpoint sequence and redirect behavior still need parity review.",
  permissionsTenantFilters:
    "The Razor page requires an authenticated session. Underlying get/update use CustomerManagement.Get/Edit and global TenantProfile ID lookup; contact assignment uses CustomerManagement.Edit and the source method's global profile lookup. Nest editor requires the matching read/edit permissions and its save transaction; delete remains separately permission-gated.",
  databaseFilesEventsSideEffects:
    "Reads TenantProfile, Regions, employees and the first 100 customer profiles for the form. POST updates company fields and optionally ContactUserProfileId. Nest's expanded editor can also change the selected contact Identity/profile and responsible-manager role membership.",
  verification:
    "Frontend typecheck and targeted ESLint pass. Disposable PostgreSQL tests cover organization/contact updates, manager role assignment/removal, permission checks, and delete endpoint side effects. Exact Razor validation edges, existing ContactUserProfile selection limits, redirect flow and Figma form states remain open.",
};

const customerDeleteAudit = {
  auditStatus: "partial",
  parityEvidence:
    "CrudCustomerAppService.DeleteAsync requires CustomerManagement.Delete, disables IMultiTenant, soft-deletes the tenant's tickets and contracts, physically deletes customer profiles, then base soft-deletes TenantProfile. Nest preserves these delete modes transactionally and clears restrictive profile references; it also disables tenant users, revokes sessions, soft-deletes AbpTenants, writes a security log and queues tenant.deleted for the distributed lifecycle consumer. Those additional teardown effects exceed this C# method and need full end-to-end lifecycle parity confirmation.",
  permissionsTenantFilters:
    "C# requires CustomerManagement.Delete and disables IMultiTenant. Nest uses the same host-only CustomerManagement.Delete grant; tenant callers receive 403.",
  databaseFilesEventsSideEffects:
    "Soft-deletes tickets, contracts and TenantProfiles; physically deletes customer profiles. Nest performs these changes in one database transaction and queues the durable tenant.deleted outbox job; RabbitMQ delivery and consumer completion are verified separately.",
  verification:
    "Disposable PostgreSQL HTTP integration verifies permission denial, dependent row delete modes, reference cleanup, user disablement, session invalidation, audit record and outbox job. Live RabbitMQ delivery and comparison of lifecycle side effects with production legacy behavior remain open.",
};

const customerActivePackagesAudit = {
  auditStatus: "partial",
  parityEvidence:
    "GetActiveCustomerServicePackagesAsync disables IMultiTenant, does not verify TenantProfile existence, and filters non-deleted contracts only by the supplied TenantId and ContractFinishDate > IClock.Now. GetActiveServicePackagesByContractIdAsync disables IMultiTenant and filters only by contract ID and the same strict finish-date boundary; the legacy signature has no customer ID. Nest now follows these query semantics and projects linked package ID, name, style, contract name, and finish date.",
  permissionsTenantFilters:
    "Both methods require CustomerManagement.Get. They permit a tenant caller with that grant to read packages across tenant boundaries. The customer ID in the second Nest route is ignored to match the C# signature; soft-delete filtering remains active by ABP entity filters.",
  databaseFilesEventsSideEffects:
    "Read-only Contracts, ContractServicePackages, and ServicePackages queries; no file, event, or background-job side effects.",
  verification:
    "Disposable PostgreSQL integration checks active/expired package projection and calls both routes with a foreign customer route ID under CustomerManagement.Get. Figma details-page parity remains open.",
};

const customerResponsibleManagerAudit = {
  auditStatus: "partial",
  parityEvidence:
    "UpdateResponsibleManagerByTenantIdAsync requires CustomerManagement.Edit, disables IMultiTenant, globally looks up TenantProfile by ID, assigns the nullable ResponsibleManagerId, and silently no-ops for missing/deleted companies. Nest now exposes a dedicated route with the same lookup, update, and no-op behavior. The C# Details POST separately performs old/new manager role changes before calling this method; the editor route keeps that related UI workflow separate.",
  permissionsTenantFilters:
    "Requires CustomerManagement.Edit only. A tenant actor with the grant may update another TenantProfile by ID, matching the source repository call after the filter is disabled. Missing or soft-deleted companies return empty success.",
  databaseFilesEventsSideEffects:
    "Updates TenantProfiles.ResponsibleManagerId and audit/concurrency metadata only when the company exists. The C# service method emits no security log, event, file, or job; role membership side effects belong to the Razor Details POST caller.",
  verification:
    "Disposable PostgreSQL integration checks denial without CustomerManagement.Edit, tenant-granted cross-tenant assignment, null clearing, and missing-company no-op. The broader Details-page role workflow and Figma controls remain partial.",
};

const customerStatisticsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "GetStatisticsAsync disables IMultiTenant, filters monthly aggregates by the supplied TenantId and non-deleted Contract, replaces requested periods with January 2023 through the current month, zero-fills missing constraint types, and does not check TenantProfile existence. Nest matches those query and projection rules; month-range edge cases remain open.",
  permissionsTenantFilters:
    "Requires CustomerManagement.Get. A tenant user with that grant can query any supplied TenantId, including an ID without a TenantProfile, matching the source filter behavior. Without the grant the route returns 403.",
  databaseFilesEventsSideEffects:
    "Read-only grouped reads from contract monthly section, ticket-type, and constraint aggregates plus lookup tables. Soft-deleted contracts are excluded through the ABP relation filter; no file, event, or job writes occur.",
  verification:
    "Disposable PostgreSQL integration checks section/type/constraint sums, soft-deleted contract exclusion, zero-fill, denial without CustomerManagement.Get, cross-tenant access with the grant, and missing TenantProfile behavior. Month-boundary and Figma layout checks remain open.",
};

const ticketStatusCountsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The three legacy count operations are implemented as /ticket-status/ticket-status-by-creator-id-and-tenant/:creatorId, /my-ticket-status-by-responsible-id/:responsibleId, and /ticket-favorite-info. Creator counts preserve public-versus-private status rules; responsible counts preserve the host assigned/non-Answered query and the tenant-wide count branch; favorite counts use specialist or current customer-profile favorites. The count-by-status operation is also present. These are separate legacy operations, not one generic tenant status count.",
  permissionsTenantFilters:
    "Endpoints require an authenticated session, matching the application-service defaults. Ticket counts preserve the current tenant/host scope and soft-delete filter. Favorite counts are scoped to the current identity (and current customer profile for tenant users).",
  databaseFilesEventsSideEffects:
    "Read-only counts over TicketStatuses, Tickets, TicketSpecialistFavorites, TicketClientFavorites, and CustomerUserProfiles; no writes or emitted events.",
  verification:
    "Disposable PostgreSQL HTTP integration compares creator counts, host and tenant responsible counts, favorite counts for client and specialist, and status counts with direct database queries. The live screen does not yet consume all legacy count operations, and Figma count/tab states remain unverified.",
};

const customerContractConstraintStatisticsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "GetStatisticsConstraintByContractIdAsync has generic [Authorize] only, accepts contractId only, and aggregates matching ContractConstraintsByMonth rows without loading or filtering the contract. Nest requires authentication, ignores the compatibility route's customer ID, and returns [] when there are no aggregate rows.",
  permissionsTenantFilters:
    "No CustomerManagement.Get or Contract grant is required. Any authenticated caller can query aggregate rows globally by contract ID, matching the source method's direct lookup scope.",
  databaseFilesEventsSideEffects:
    "Read-only groupBy over ContractConstraintsByMonths joined in memory to ConstraintTypes for labels; returns month groups descending with no persistent writes.",
  verification:
    "Disposable PostgreSQL integration verifies success without customer grants, use of a foreign route customer ID, month/type/max/sum projection, and [] for a missing contract ID. Dangling constraint-type labels and Figma caller flow remain open.",
};

const customerContractsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "GetContractsByCustomerIdAsync uses TryDisableMultiTenantAsync: host calls disable IMultiTenant; tenant callers retain Contract tenant filtering. It filters by supplied TenantId, trimmed name substring, strict start/finish date boundaries, exact status, soft-delete, sorting and paging, without checking TenantProfile existence. The customer Contracts tab exposes the supported name/date/status filters. Its status catalog is loaded from GET /customers/:id/contracts/statuses under CustomerManagement.Get and scoped to that customer's statuses, avoiding an extra Contract.Get requirement. Nest matches the host and tenant result boundaries and does not require the profile row.",
  permissionsTenantFilters:
    "Requires CustomerManagement.Get. A tenant actor requesting a different TenantId receives an empty page due to Contract.IMultiTenant, not 404. Host actors can query by any supplied TenantId because the filter is disabled.",
  databaseFilesEventsSideEffects:
    "Read-only Contract query with TenantProfile, status and package projections; ABP soft-delete filtering excludes deleted contracts. No file, event, or job writes occur.",
  verification:
    "Disposable PostgreSQL integration covers grant denial, own contract list, customer-scoped status options and their CustomerManagement.Get grant, empty foreign list for a granted tenant actor, host query of a missing TenantProfile, strict date boundaries, status filters, sort directions, pagination, package projection, and soft-delete exclusion. Arbitrary Dynamic LINQ sort fields and Figma browser parity remain open.",
};

const storiesAudit = {
  auditStatus: "partial",
  parityEvidence:
    "All 19 methods in StoriesManagementAppService and StoriesClientAppService have target routes or shared service paths. Management story and slide tables now follow the legacy server-side page size of 10; the story table requests GroupName ascending and the slide table uses the paged GetSlidersListAsync-compatible route with ImageUrl ascending. The Nest sorter accepts both ABP PascalCase and DataTables lowerCamelCase query keys. The client GetListStories method has no C# Authorize attribute and its Nest route is now explicitly public. Nest's unpaged story/slide projections omit OrderIndex ordering where the source query has no ordering. Remaining differences include a default sort on the paged client list when Sorting is absent, C# image downloads always declaring image/jpg while Nest returns stored content type, and Figma/browser state coverage.",
  permissionsTenantFilters:
    "Management methods combine class StoriesManagement authorization with their leaf StoriesManagement.Get/Create/Edit/Delete permission. Client paged list, grouped list, slides, and download require authentication; client GetListStories is anonymous in the source and Nest. Story records are global and not tenant-scoped.",
  databaseFilesEventsSideEffects:
    "CRUD reads/writes Stories and Slides. The legacy service immediately deletes associated blob objects when deleting stories/slides; Nest hard-deletes rows and enqueues delete-if-unreferenced jobs for S3 objects. Upload stores the image in the stories bucket and records UploadedFiles metadata in Nest, while the C# path only uses the blob container.",
  verification:
    "Disposable PostgreSQL integration covers management and client reads, active/archive visibility, anonymous full client list, story/slide CRUD, upload/download, authorization denial, cleanup job enqueueing, and a null cover URL. It checks 12-slide pagination, ascending ImageUrl sorting across pages using the lowerCamelCase ABP query key, and lowerCamelCase story sorting. A worker test with a local HTTP S3 server verifies that a shared cover/slide image survives removal of one reference, is deleted after the last reference, and a forced S3 500 releases the lease and retries successfully. Razor page-model comparison confirms News/Services groups, Archived/0 and order 1 defaults, and optional image URLs; the staff forms now preserve these defaults and accept uploaded relative asset URLs. Paged client-list sort edge cases, browser walkthrough, and Figma visual parity remain open.",
};

const excelReportsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Nest XLSX routes preserve the five legacy ExcelTableAppService exports. Ticket and user exports now respect SkipCount/MaxResultCount and their Razor page callers request the first 100 filtered rows; customer export preserves its 100-row first page; contract export collects all filtered contract pages; statistics export lays out the grouped customer statistics. The staff ticket/user export links now forward the active list filters and request the legacy first-100 range. XLSX column headers and widths remain report-specific, and legacy sheets no longer add bold/frozen styling absent from EPPlus defaults.",
  permissionsTenantFilters:
    "The Excel C# methods require their leaf grants only: Ticket.Get, Contract.Get, CustomerManagement.Get or UserManagement.Get. Nest now checks only Ticket.Get and Contract.Get on those two routes instead of additionally requiring their parent Ticket/Contract grants. Data rows use the same Nest list/statistics services as their APIs, retaining caller-derived scope and filters.",
  databaseFilesEventsSideEffects:
    "Exports query existing rows and return XLSX bytes without persistent database, file or job writes. The legacy implementation wrote temporary XLSX files; Nest streams an in-memory workbook with private/no-store headers.",
  verification:
    "Disposable PostgreSQL integration checks each workbook header, MIME type and attachment disposition; customer search filters, ticket page/row parity and legacy worksheet styling are checked from workbook contents. Backend unit suite checks the exact leaf-grant metadata. Populated comparison exports and browser downloads remain open.",
};

const customerUserProfileExcelAudit = {
  auditStatus: "partial",
  parityEvidence:
    "GenerateCustomerUserProfileTableAsync is implemented as a direct Nest Prisma export. It requires an existing TenantProfile and CustomerManagement.Get, disables ordinary tenant scoping by querying profiles only by the supplied TenantId, preserves the legacy LastName/FirstName/MiddleName interpolation and raw DisplayName, exports all rows in batches, and leaves rows unordered because the C# OrderByDescending result was discarded. Figma export/download flow and comparison with populated legacy workbooks remain open.",
  permissionsTenantFilters:
    "Requires CustomerManagement.Get only. A tenant user granted this permission can export profiles for another existing tenant, matching the C# method's disabled IMultiTenant filter; a missing customer returns not found.",
  databaseFilesEventsSideEffects:
    "Read-only projection from TenantProfiles and CustomerUserProfiles; returns an in-memory XLSX and performs no persistent writes.",
  verification:
    "Disposable PostgreSQL integration denies access without CustomerManagement.Get, then grants it to a tenant user and verifies the XLSX includes a foreign tenant profile with exact legacy name, job title, and customer DisplayName. Browser download and populated legacy workbook comparison remain open.",
};

const customerColleaguesAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The portal snapshot returns same-tenant CustomerUserProfiles except the caller's own profile, preserving blocked users and excluding soft-deleted Identity users. Standalone GET /users/colleagues/:identityUserId now ports GetColleaguesByIdentityUserIdAsync and returns profile DTO fields, using the old exclusion rule CustomerUserProfiles.Id != IdentityUser.Id. A deliberately divergent profile ID is therefore included, matching the original C# comparison.",
  permissionsTenantFilters:
    "The Nest route requires an authenticated session but no method-level grant, matching the C# method. It resolves the supplied Identity user without the caller's tenant filter, then filters profiles to that Identity user's TenantId; deleted Identity users are excluded and inactive users remain visible.",
  databaseFilesEventsSideEffects:
    "Read-only join of CustomerUserProfiles to AbpUsers and TenantProfiles; no file or job effects. The portal projection uses the actual current profile ID for self exclusion, while the standalone endpoint preserves the legacy Identity-ID comparison. Avatar metadata is returned but no blob bytes are embedded.",
  verification:
    "Disposable PostgreSQL integration checks that the standalone route returns same-tenant profile DTOs, preserves the legacy ID comparison with a divergent profile ID, returns an empty list for a missing Identity user, includes an inactive linked user, excludes a profile from a foreign tenant, and excludes a profile linked to a soft-deleted Identity user. The portal snapshot separately retains its own current-profile exclusion. Browser and Figma rendering remain open.",
};

const contractsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The contracts audit traces this C# operation to the Nest contracts/customer route and records current implementation and remaining behavior gaps in docs/contracts-parity-audit.md. ContractsAppService.GetListContractByTenantIdAsync is exposed as GET /contracts/tenants/:tenantId/all and feeds legacy draft-edit metadata: the page renders a hidden ID only when the tenant has exactly one non-deleted contract; otherwise the application service selects the latest-ending contract. Draft edit now omits a visible contract selector and preserves the latest-end fallback and monthly type/section counter effects, while new-ticket compose retains its active/in-progress contract picker. CrudContractService.GetListAsync preserves SearchByActive semantics (active means status code complete; other nonempty values mean not complete), with explicit SearchStatusId taking precedence, and the filter is exposed in the contract list UI. The global list also supplies the legacy `Менеджер Отдела Продаж` customer-profile ID before fetching contract rows and retains it in report export. Service-package-name sorting now selects the first linked package by the association composite-key order, then sorts its name in either direction and paginates server-side; this FirstOrDefault ordering follows EF materialization behavior and remains an inference until the original SQL Server query is captured. Legacy CrudContractService class-level authorization is combined with method-level child grants; CRUD routes now check both. ConstraintAppService settings likewise requires Contract plus Contract.Get. Figma contract list `449:1381` and customer Contracts tab `429:13735` now return screenshots and high-fidelity context. The list UI aligns its six columns, end-date status, client link, package badges, default 10-row page, ascending client order, page-size options and export with `Pages/Contracts/Index.js`; the customer tab renders the Figma columns and now maps `complete`, `in progress`, `cancel` and fallback icons exactly as `CustomerDetailTables.js`. Remaining gaps are customer-tab design/action differences and authenticated browser comparison.",
  permissionsTenantFilters:
    "CrudContractService routes require the class-level Contract grant together with the method grant; ConstraintAppService settings requires Contract plus Contract.Get, while GetConstraintTypesAsync requires Contract. ContractsAppService operations use their method-level grants where present; methods without an explicit method grant retain authenticated-route behavior. LiveContractDetails hides edit/limit controls unless Contract+Contract.Edit, package add unless Contract.Create, contract/package delete unless Contract.Delete, tag create unless Contract+Contract.Edit, and tag delete unless Contract. Host contract list queries can cross tenants; tenant principals are restricted to their tenant.",
  databaseFilesEventsSideEffects:
    "Reads and writes Contracts, ContractStatuses, ContractServicePackages, ContractSettings, ContractTags and Tags with the soft-delete, tenant, status and date rules recorded in docs/contracts-parity-audit.md. Contract delete is soft delete. Contract list count is returned with its paged response; the old unpaged list is separately available with exact tenant scope and all non-deleted statuses/dates. Active package grouping preserves SQL NULL separately from the empty string, matching C# GroupBy(Name). Generated CrudServicePackageService methods preserve their `/api/app/crud-service-package/...` routes: `to-list` (POST) and the misspelled `service-pacakage` (GET) return the full unsorted catalog; `service-package-by-tenant-id/{tenantId}` returns the full catalog to host and links from the first non-deleted contract to tenant users; `service-package-by-id` deletes only the specified existing link after checking the global package catalog, without scoping the contract by tenant.",
  verification:
    "Disposable PostgreSQL integration verifies the separate active-contract list for new tickets and the legacy draft metadata: with several tenant contracts the draft ID is empty, publication selects a future-start/complete-status latest-ending contract, and monthly type/section counters increment. Contract list tests cover filters, precedence, package-name sorting, detail, create/update/soft-delete, editable CreationTime registration date (including persisted PostgreSQL timestamp), limits, package links, tenant package catalogs, tags, active-contract selection, by-ticket lookup, zero-filled settings and permission scope. UpdateDetailsAsync preserves the legacy success/no-write result when the contract is missing or soft-deleted; PostgreSQL HTTP integration verifies 200 and zero package-link rows. Package add/replacement/delete HTTP flows verify trigger-maintained Contract.ServicePackagesData and TenantProfile.ServicePackagesData projections. Active package names are deduplicated before the inactive catalog subtracts IDs; HTTP coverage proves a second linked package with the same name appears inactive unless its ID was the one retained by the active list, and separately proves SQL NULL and empty names form distinct groups. The generated host/tenant package route is covered over HTTP; unit coverage asserts tenant scoping and first-contract-only projection. Exact `to-list` (POST) and `service-pacakage` (GET) routes are checked against the unsorted all-package host projection; all three generated catalog routes reject anonymous requests. The generated `service-package-by-id` DELETE is covered for anonymous denial, HTTP 200/no body, and physical removal of the requested package link. Frontend unit tests cover four customer status icons and contract detail grant combinations. Full backend unit/integration verification is recorded in docs/backend-parity-progress.md. Other legacy DTO fields, remaining sort/filter edges, inferred SQL Server package ordering and Figma form states remain open.",
};

const bkContentAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Both C# services call the same BK API base: Articles requests apostrophe-blog with title,postType,publishedAt; News requests news with title,thumbnail,searchSummary,_purpose,publishedAt. Both set published=true, preserve provider Total, clamp MaxResultCount above 50, derive page as integer SkipCount/MaxResultCount + 1, and map yyyy-MM-dd through DateTime.TryParseExact with DateTime.MinValue fallback. Nest GET /bk-content/articles|news mirrors those requests and DTO fields. It now also rejects request values outside ABP's integer/page bounds and malformed required thumbnail First() structures. Remaining differences are provider failure/deserialization edge semantics and unverified live payloads.",
  permissionsTenantFilters:
    "C# class and methods require authentication but declare no leaf permission or tenant filter. The Nest global AuthGuard enforces a valid session on both routes; no extra grant or tenant predicate is added.",
  databaseFilesEventsSideEffects:
    "Read-only outbound HTTPS GET with the per-resource API key in the query string. No database rows, files, events, notifications, or jobs are written. Nest disables caching and uses a bounded request timeout.",
  verification:
    "Backend unit tests verify both provider URLs and query projections, 50-item clamp, page derivation, provider total, article/news DTO conversion, date fallback, malformed nested news thumbnail, and request bounds. Disposable PostgreSQL HTTP integration verifies anonymous 401 and the authenticated legacy article DTO/provider request. Current backend/tools/test-local.ps1 passes 75/75 unit and 47/47 integration tests. A live bk.kv34.ru comparison, news HTTP response, exact provider error/deserialization parity, library UI caller, and Figma states remain open.",
};

const publicProfileOrganizationAudit = {
  auditStatus: "partial",
  parityEvidence:
    "CrudCustomerAppService.FirstOrDefaultByTenantIdAsync reads the TenantProfile for CurrentTenant.Id and maps CustomerDto. PortalService.snapshot derives that tenant from the authenticated principal and includes organization name, address, INN and KPP used by the public Profile page. The full CustomerDto projection/default behavior remains broader than the portal view and is not yet compared field by field.",
  permissionsTenantFilters:
    "The Razor page requires authentication; the method itself has no named permission. Nest /portal requires an authenticated session and only queries the principal's tenant, preventing a caller-supplied tenant ID.",
  databaseFilesEventsSideEffects:
    "Read-only TenantProfiles lookup by the principal tenant ID. No writes, files, events, or jobs.",
  verification:
    "PortalService snapshot unit coverage verifies the tenant organization is loaded; PostgreSQL HTTP integration covers portal behavior and tenant scope. Full CustomerDto/null defaults, browser walkthrough, and Figma organization-card states remain open.",
};

const publicProfilePageAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor Profile OnGetAsync loads the signed-in customer profile by Identity username, same-tenant colleagues, the current tenant organization, contracts by tenant/name, and per-contract monthly statistics. The live `/client/profile` page reads the authenticated portal snapshot, edits personal fields, uploads the avatar, filters contracts by name and expands monthly limits. The NEW Figma frame 131:17454 confirms the two-column personal/organization cards, contract table, filter control, and colleague rail with last-visit text. Portal snapshot now excludes the signed-in profile from its colleague rail and returns each colleague's latest successful sign-in timestamp for the Figma last-visit label. The timestamp is a Figma-only extension: neither legacy CustomerUserProfileDto nor the old colleague method returns presence data. Unsupported colleague-click dialog was removed.",
  permissionsTenantFilters:
    "The old page requires authentication; the called profile/organization/contract/statistics getters require no separate leaf grant. Nest GET /portal derives organization scope from the signed-in tenant and excludes deleted/inactive colleagues. It does not accept a caller-supplied tenant ID.",
  databaseFilesEventsSideEffects:
    "The snapshot reads customer profile/Identity, TenantProfile, colleagues, contract/status/package/monthly-limit rows and successful Identity login security logs. Profile edit and avatar upload remain separate authenticated operations. Last-visit time is derived from the latest AbpSecurityLogs.LoginSucceeded entry; when no success log exists the UI shows an unknown-time fallback.",
  verification:
    "Backend unit and PostgreSQL HTTP integration verify same-tenant colleague selection, current-user exclusion, mapping of the latest LoginSucceeded timestamp, localized contract status and creation-time ordering. Figma frame 131:17454 was inspected successfully. Remaining: authenticated browser comparison across desktop/mobile, empty colleague/contract states, and legacy profile projection/default-field parity.",
};

const publicProfileContractsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "ContractsAppService.GetContractListByTenantIdAsync filters by TenantProfile.Id, optional contract name, and Sorting; default order is CreationTime descending. The Profile Razor caller passes the total contract count as take, so all rows display together. Portal now queries all non-deleted contracts for the current tenant in CreationTime descending order, joins localized ContractStatus.Title, and computes in-window active state plus truncating elapsed percentage. The client profile search now matches only contract Name, as the C# page argument does.",
  permissionsTenantFilters:
    "The Profile Razor caller is authenticated; this application method declares no leaf grant. Nest /portal requires a valid session and derives tenant scope from the principal.",
  databaseFilesEventsSideEffects:
    "Read-only joins Contracts to ContractStatuses and reads linked ServicePackages and monthly constraint aggregates. No database or external side effects.",
  verification:
    "Backend unit tests verify localized status projection and CreationTime ordering, and cover future/current/ended boundaries plus integer truncation. Frontend test checks trim/case-insensitive contract-name search without matching package names. Figma contract card colors and full monthly aggregate order remain open.",
};

const postsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "PostsAppService.GetArticlesAsync and GetNewsAsync query the configured Strapi API with distinct sort/populate projections, return the current page count as PagedResultDto.TotalCount, and require authentication without a named grant. Nest GET /content/articles|news preserves those projections and item DTOs, including ArticlesResultDto's unmapped null fields. It matches .NET Int32 binding and provider status/body handling. The public client home now requests page 0/take 5, as the old news.js caller did, preserves Strapi slugs through the portal projection, and opens article/news links at the same bk.kv34.ru/posts/{slug} and /news/{slug} destinations. The catalog action retains the configured authenticated /api/library redirect (direct BK host only in demo mode).",
  permissionsTenantFilters:
    "Both C# methods require authentication and declare no leaf permission or tenant filter. Nest global AuthGuard enforces a valid session; no tenant predicate is added.",
  databaseFilesEventsSideEffects:
    "Read-only outbound HTTPS GET to Strapi with the configured Authorization header. No database rows, files, events, notifications, or jobs are written.",
  verification:
    "Backend unit and disposable PostgreSQL HTTP tests verify anonymous 401, the authenticated legacy Posts DTO, provider URL/sort/populate/auth headers, current-page total, .NET page/take defaults and Int32 bounds, uncapped API take, valid non-2xx body handling, and malformed JSON behavior. Frontend repository test verifies page 0/take 5 and slug-to-BK URLs for article and news. Frontend typecheck, targeted ESLint and repository test pass. Live Strapi payload/error comparison, production-host configuration and Figma library states remain open.",
};

const tenantProfilesUiAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The old /Tenants page listed TenantProfile rows in ShortName ascending order, opened create/edit modals, and exposed edit/delete actions by their leaf grants. The new /tenants screen lists the same projection in 10-row pages, edits ShortName/LongName/Address, and soft-deletes via the Nest CRUD endpoints. Creation provisions AbpTenant, TenantProfile, the first administrator and tenant-scoped permissions in one transaction, links that account as the profile contact, records the security event and queues tenant.created. This replaces the old two-call tenant/profile creation sequence with an atomic transaction.",
  permissionsTenantFilters:
    "List/read require TenantProfileManagement and TenantProfileManagement.Get; edit/delete require TenantProfileManagement.Edit/Delete. Provision also requires host-only AbpTenantManagement.Tenants.Create and TenantProfileManagement plus .Create. The admin receives only grants whose definitions allow the tenant side. Frontend hides actions without the corresponding grants; Nest enforces each grant independently.",
  databaseFilesEventsSideEffects:
    "List/read are read-only and filter soft-deleted profiles. Edit writes the three legacy profile fields and audit metadata; delete soft-deletes only TenantProfile, matching the generic CRUD method. Provision creates AbpTenants, TenantProfiles and an administrator CustomerUserProfile/Identity user/tenant admin role, links ContactUserProfileId, copies host admin grants allowed on the tenant side, records TenantCreated in AbpSecurityLogs, and writes a deduplicated tenant.created NextJobs outbox row in one transaction. Password is hashed through the shared identity registration service.",
  verification:
    "The disposable PostgreSQL HTTP test verifies denied tenant-side provision, successful host provision, tenant/profile/contact/admin/role rows, exact identity email, tenant.created outbox row, exclusion of host-only grants and successful tenant administrator login. Latest test-local run: backend unit 97/97 and HTTP integration 48/48 pass; frontend unit 69/69, typecheck and targeted ESLint pass. No dedicated tenant-profile frame is present in the current Figma inventory; responsive rendering, exact legacy TenantCreateDto constraints/failure behavior and live browser flow remain open.",
};

const userBirthdaysUiAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor birthdays screen accepted an inclusive start/end range, displayed birthday groups and linked each person to their profile. /users/birthdays now calls GET /users/birthdays with that range, groups the result by month/day, renders the event date in the current year, keeps the legacy descending month/day order, and links to the tenant-scoped customer user profile. Export downloads the currently filtered rows as UTF-8 CSV for Excel; the old Razor Excel button had no click handler and performed no export.",
  permissionsTenantFilters:
    "The old page required authentication and its data call requires CustomerManagement.Get; the new navigation link is shown only with that grant and the API enforces the same grant. The API is host-staff only because the source disables the multi-tenant filter and returns users across organizations; tenant callers are denied.",
  databaseFilesEventsSideEffects:
    "Read-only join of CustomerUserProfiles, AbpUsers and TenantProfiles; soft-deleted Identity users are excluded. Results are filtered by the birthday's current-year date, inclusive of both endpoints, with February 29 clamped to February 28 in non-leap years. The CSV export is generated from the loaded response and writes no server data.",
  verification:
    "Existing disposable PostgreSQL integration checks exact-day inclusion, adjacent-day exclusion, tenant-profile projection and tenant actor denial. Frontend unit tests cover legacy PascalCase DTO projection, descending month/day order, profile links, leap-day clamping, invalid row rejection and Excel-safe CSV. Latest frontend run: 72/72 unit tests, typecheck, targeted ESLint and Next production build pass; the route manifest contains /users/birthdays. No dedicated Figma frame exists in the current inventory, so visual comparison remains open.",
};

const staffHomeAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor root page loaded active Stories from the News and Services groups, fetched five news items and five library articles, and rendered each story's slide images via OnGetFileAsync. The staff root now renders the two active story groups with slide navigation, requests /content/news and /content/articles at page 0/take 5, and links titles to the same bk.kv34.ru news/posts locations. Story blob IDs and legacy /api/content/stories URLs now use the authenticated Nest /assets/stories/:id stream route. The root also retains the new staff quick-ticket section.",
  permissionsTenantFilters:
    "The old home page and story/content methods require authentication; Nest enforces the session for content, active story groups, slide lists and image downloads. CMS content and stories are global and have no tenant predicate. The asset request is proxied with the current session token.",
  databaseFilesEventsSideEffects:
    "Read-only calls to the external Strapi content provider and queries of Stories/Slides. Story image GET streams the stored S3/blob object without writes. No job, notification, or business record is changed by the home-page reads.",
  verification:
    "Existing backend unit and disposable PostgreSQL HTTP tests cover Strapi projection/page-size requests, active story group filtering, authenticated slide retrieval and story image upload/download; frontend tests verify story asset URLs use the authenticated Nest proxy. Latest frontend run: 73/73 unit tests, typecheck, targeted ESLint and Next production build pass; the route manifest includes the root staff page. Figma admin home node 185:13350 and exact KeenSlider/CustomStories auto-play, pagination and responsive interaction parity remain unverified.",
};

const publicPortalHomeAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor PublicWeb root OnGet was intentionally empty; the page itself rendered the authenticated client landing view. The new /client page renders ClientHomePage with its story, quick-link, news and consultation-library sections. The old news.js loaded five Strapi articles and news and linked their slugs to bk.kv34.ru; the new home now preserves that page 0/take 5 request and the same external destinations. Old createStories.js placed News and Services story groups in the two top banner slots with slide viewing and carousel navigation. The new home does the same when story data exists, preserves independent randomized outer-carousel delays and 3-second story-slide timing, and shows matching Figma banner artwork in the same slot when the story API is empty or unavailable, without shifting the remaining content. Desktop spacing now follows the NEW frame's 1920px grid: topbar 61px, left content edge 240px, 1103:539 column proportions, 18px gap and 423px banner aspect height. The old OnPostLoginAsync explicitly initiated the configured OIDC challenge. The new /client/login now starts the confidential Server_PublicWeb Authorization Code + S256 PKCE flow; /signin-oidc validates state, nonce, issuer/signature, exchanges the code and bridges the trusted Identity subject to a 12-hour NextSessions cookie. The login page no longer posts customer credentials to the local password endpoint.",
  permissionsTenantFilters:
    "The source page had class-level [Authorize]. ClientShell now checks /api/auth/session before rendering protected client routes, redirects 401 sessions to /client/login and preserves a same-origin returnTo path; the login and recovery pages remain public. Portal APIs independently enforce authentication and tenant scope. Demo mode intentionally skips the live session check.",
  databaseFilesEventsSideEffects:
    "GET OnGet has no direct database, file, event or job side effects. Loading the landing view reads the tenant portal snapshot and global content through separately audited APIs. OnPostLoginAsync delegated to the configured external OIDC provider. The new RP stores only an encrypted short-lived PKCE/state/nonce transaction cookie, validates the returned ID token and UserInfo subject, then creates the ordinary local session after checking that the matching Identity user and tenant are active. RP logout uses the stored encrypted ID-token hint and validates logout state on the registered callback.",
  verification:
    "Frontend TypeScript, targeted ESLint, full frontend tests (100/100) and Next production build pass; repository tests verify page 0/take 5, exact BK destinations for article/news slugs, and authenticated story asset URL mapping. Unit checks cover authenticated state-cookie integrity and same-origin return destinations. Backend disposable PostgreSQL integration separately verifies the configured confidential client, PKCE authorization, UserInfo claims and RP-initiated logout. Desktop browser inspection after the CSS change confirms the banner grid matches Figma's 1920px geometry and the prior API-error blocks/duplicate banners are gone; a 640px viewport confirms fallback visibility. Stories group endpoints return 401 without a client session in the local browser environment, so their populated-state viewer flow is not yet browser-verified; authenticated story slides are covered by backend integration, but browser autoplay/navigation, exact pixel comparison at all responsive breakpoints, combined Next RP-to-Nest provider browser flow, and production callback-origin/deployment-secret verification remain open.",
};

const clientProfileEditAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor EditModal OnGet loaded the current Identity user's profile. OnPost forwarded FirstName, LastName, MiddleName, DateOfBirthDay, JobPost and PhoneNumber into the legacy UpdateAsync service. The new profile dialog now exposes those three name fields alongside position, phone, email and birthday, and updates the signed-in user's profile through PATCH /portal/profile; both the Nest API and the retained Next API projection persist those same name values. The NEW Figma profile frame 131:17454 includes the edit entry point but has no open-dialog state, so the exact dialog layout is not confirmed by Figma.",
  permissionsTenantFilters:
    "The client shell checks the signed-in session before displaying protected routes. The profile update identifies the profile by the current principal Identity ID and TenantId, never by a client-supplied profile ID; host accounts are rejected. No additional method grant is required, matching the self-service nature of the source modal. The old service disabled the multi-tenant filter and trusted the posted profile ID, so the new endpoint intentionally closes that cross-tenant mutation path.",
  databaseFilesEventsSideEffects:
    "A transaction updates CustomerUserProfiles FirstName, LastName, MiddleName, JobPost, Email and DateOfBirthDay, plus AbpUsers Email, NormalizedEmail and PhoneNumber, with modification audit fields. No file, notification, event or background job is written.",
  verification:
    "Frontend demo-repository coverage verifies all three names update together with contact fields; frontend tests 74/74, typecheck, targeted ESLint and Next production build pass. Disposable PostgreSQL HTTP integration exercises the tenant update, checks all persisted profile and identity columns, and confirms a host actor is denied. Authenticated browser dialog comparison and exact Figma modal state remain open.",
};

const publicInboxAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor Inbox loaded the current user's category/status lists and notifications in 10-row pages, with category, status and title filters. New /client/notifications provides those filters, paging and unread/read/all views on the existing authenticated notifications API. Opening a row uses the preserved /Inbox?handler=Redirect&id=... route, which marks an owned notification read before redirecting. Legacy /Inbox without an action now resolves to the client or staff inbox by the signed-in session. The NEW Figma inventory has no client inbox frame; its only notification frame is admin node 240:2075.",
  permissionsTenantFilters:
    "The old page required authentication and passed CurrentUser.Id into status/list operations. New notifications APIs derive IdentityUserId from the bearer session and return only that user's rows; GET by id is owner-scoped. The redirect handler rechecks ownership before marking Seen and does not expose a foreign notification's URL. Before routing to a client ticket, it uses scopeTicket to verify tenant/public-or-owner visibility. Tenant users return to /client/notifications; host staff return to /notifications. Anonymous requests go to login with a same-origin return path.",
  databaseFilesEventsSideEffects:
    "Inbox listing is read-only and uses existing UserNotifications, NotificationCategories and NotificationStatuses. Opening a notification locks the owned UserNotifications row and atomically sets Seen, LastModificationTime and LastModifierId if unread, then resolves known ticket URL shapes to the corresponding new route. No file, email, event or background-job side effects occur.",
  verification:
    "Frontend tests 76/76 cover client URL parsing, ticket filtering for direct links, unsafe destinations and the legacy redirect link; typecheck, targeted ESLint and Next production build pass with /client/notifications and dynamic /Inbox routes present. Existing backend HTTP integration covers personal listing, status counts, owner-only get and mark-read behavior. Next's database-backed /Inbox handler and browser navigation are not yet exercised end to end; client notification UI has no matching NEW Figma frame.",
};

const staffInboxAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The staff Razor Inbox loaded notification categories/statuses and a 10-row list scoped to the current identity, with unread default plus category, status and title filters. The new staff feed renders the NEW Figma timeline with categories, Moscow-date grouping, author, pagination, status counts and notification links. /Inbox carries the old GUID status, category, title and zero-based skipPage into the staff route; opening a row uses the owner-checked handler, marks it read and resolves only known same-app ticket links. The NEW Figma rating event is now supported additively: ticket comments persist, each rating creates a recipient-scoped event snapshot with score/comment, and the feed renders both. This extends the old setter, which ignored Comment and did not produce the depicted event.",
  permissionsTenantFilters:
    "The legacy page requires authentication and uses CurrentUser.Id for listing/counts. Nest notification queries derive the recipient from the authenticated principal; the redirect locks and scopes the notification by IdentityUserId before marking it read or resolving its URL.",
  databaseFilesEventsSideEffects:
    "Listing is read-only. Opening an owned notification atomically updates Seen and modifier audit fields if unread, then routes to a known ticket URL. Ticket rating now updates Tickets.Rating/RatingComment and creates a UserNotifications snapshot for the assigned employee within the same transaction; it creates no file, email, or background job.",
  verification:
    "Frontend tests cover staff feed structure, rating score/comment, safe redirects, legacy Inbox query mapping, date grouping and pagination. Demo browser review at a 1905px CSS viewport confirms the NEW Figma geometry: outer panel x=239/y=203, category column before the timeline, search above the grey timeline (x=669); the 390px viewport uses a 375px CSS width with no horizontal overflow (feed x=12/w=351, main x=22/w=331). Disposable PostgreSQL integration covers personal listing/counts, ownership/read persistence and the rating event API projection. Authenticated browser flow against live Nest/database, remaining Figma states and pixel-level comparison remain open.",
};

const userDirectoryExcelAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor GET initialized UserSearchViewModelData; the browser grid uses fullName ascending, while the Excel handler maps its five filters and forces the first 100 rows. The new users directory has paged filters and keeps their search parameters in the export URL. Nest now ignores supplied export skip/take values and always requests rows 0–99, uses the legacy default creation-time order, exports the same five columns and widths, formats Actualization as dd.MM.yyyy, and includes the dated workbook sheet name within Excel's 31-character limit. Direction is null in the legacy AutoMapper because CustomerUserProfile has no Direction property.",
  permissionsTenantFilters:
    "Both old list/export methods require UserPermissions.Profiles.Get (the generated UserManagement.Get grant). Legacy list access disables IMultiTenant; Nest users list and report retain the same host-wide profile scope.",
  databaseFilesEventsSideEffects:
    "GET lists CustomerUserProfiles joined to IdentityUser and TenantProfile. Excel generation reads at most 100 matching rows and creates an in-memory XLSX; it writes no database rows, files, notifications, or background jobs.",
  verification:
    "An XLSX-level unit test verifies all legacy filters, that supplied skipCount=35/maxResultCount=1000 are overridden to 0/100, row and column values, exact date-only Actualization, widths, dated sheet name and file name. Frontend UI supplies active search filters. Authenticated browser download and Figma directory comparison remain open.",
};

const customerPasswordModalAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor OnGet initializes the reset DTO with the supplied customer-profile ID; the current customer-user profile exposes an equivalent new-password field and submits the profile ID to PUT /users/customer-profiles/:profileId/password. OnPost delegates to ResetUserPasswordByIdAsync, which validates the tenant Identity password policy, stores the ABP-compatible encrypted password, replaces the Identity hash, and returns no content; the Nest route returns success after the transactional equivalent. The current form is integrated into the customer-user profile rather than a separate modal.",
  permissionsTenantFilters:
    "The legacy OnGet itself has no method grant; the reset service requires EmployeeManagement.Edit and disables IMultiTenant for profile lookup. The new form is rendered only with EmployeeManagement.Edit, and the protected Nest route applies the same grant and resolves the supplied profile ID globally, matching the source lookup scope. The profile ID remains distinct from IdentityUserId where the data model permits it.",
  databaseFilesEventsSideEffects:
    "The source writes EncryptedPassword to CustomerUserProfiles.ExtraProperties and replaces the Identity password via UserManager; it does not explicitly revoke sessions or emit events. The new operation commits both values transactionally, rotates security/concurrency stamps, updates audit/password timestamps, clears lockout state, revokes active sessions, removes legacy NextSessions and writes a ResetPassword security log. These additional invalidation/audit effects are intentional security hardening in the target runtime.",
  verification:
    "Existing disposable PostgreSQL HTTP integration covers wrong old password rejection, successful reset, encrypted-password reveal, old/new credential behavior, and revocation of a previously active session. Frontend typecheck, customer-user page ESLint and production build were previously recorded as passing. The original Razor modal has no matching NEW Figma open-state, and browser validation of the integrated reset field plus the legacy OnGet URL is still open; do not mark complete.",
};

const createManagerModalAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor GET initialized TenantId and populated a selector from CustomerUserProfiles where LastName is nonblank and TenantId is null, ordered by LastName. The new customer details manager tab uses the same host-profile candidate criteria and surname order, and preserves the tenant/profile IDs when posting to POST /customers/:id/managers. The old modal is now represented by the integrated tab form; this customer managers tab is not listed as a NEW Figma frame, so exact visual/state parity is unproven.",
  permissionsTenantFilters:
    "The Razor page requires authentication; candidate loading separately requires EmployeeManagement.Get, and AddManagerByTenantIdAsync requires ManagerManagement.Create. The new add form requires both grants before loading options, while the mutation endpoint enforces ManagerManagement.Create. Create is host-only in the legacy permission definition; the new endpoint rejects non-host profiles and constrains tenant actors to their own customer for list access. The old manager-list service disables IMultiTenant; the target's tenant scope is a deliberate isolation difference that still needs a product/security compatibility decision.",
  databaseFilesEventsSideEffects:
    "GET is read-only. POST inserts one TenantProfileManagers relation for the selected manager and customer; the Nest transaction writes the same relation and returns success. No file, notification, event or background-job side effects are defined in the source workflow.",
  verification:
    "Disposable PostgreSQL integration covers anonymous/list authorization, empty and populated pages, host-profile add, tenant-profile rejection, deletion and repeated-delete no-op. Frontend permission tests cover the combined Create/Get form gate. The original Razor modal has no NEW Figma open-state and the integrated manager tab has no browser screenshot comparison; tenant scoping differs from the source service's disabled IMultiTenant filter, so these rows remain partial.",
};

const contractTagModalAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor GET only prefills the contract ID; POST sends TagName unchanged to CreateTagByContractIdAsync. The service reuses the first Tag whose Name contains the raw submitted string, without an explicit sort, otherwise inserts the exact string and attaches it. The new contract detail form now sends raw input (including surrounding whitespace and empty strings); the Nest service uses an unsorted raw substring lookup and persists the unmodified value. Tag creation requires class-level Contract plus Contract.Edit; there is no NEW Figma detail/modal state (node 449:1381 is the contracts list).",
  permissionsTenantFilters:
    "The source page has no page-level [Authorize], but the service requires class-level Contract and method-level Contract.Edit. The Next component hides tag creation without both grants, and Nest enforces both. The target resolves the contract within the signed-in tenant; the source helper disables IMultiTenant only for host actors, keeping tenant access scoped. Contract lookup and tag/link writes happen in one database transaction.",
  databaseFilesEventsSideEffects:
    "Writes Tags only when no existing name contains the submitted raw text, then writes ContractTags. The old ABP unit of work wraps the method; the Nest transaction writes tag and association atomically and upserts the composite relation, making repeated attachment idempotent. No file, notification, event or job side effects are defined.",
  verification:
    "Disposable PostgreSQL integration passes with assertions that substring input reuses an existing tag and that leading/trailing whitespace is preserved for a new tag; the full backend suite passes 97/97 unit and 48/48 HTTP integration. Frontend typecheck, 76/76 tests, targeted ESLint, production build and backend format check pass. Browser comparison of the authenticated contract page remains open; the detail/tag modal has no NEW Figma node, so this stays partial.",
};

const contractServicePackageModalAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor GET populates the service-package selector through ToListAsync; POST loads the contract and attaches the selected package using the contract's own ContractStartDate and ContractFinishDate. The contract detail now exposes the package selector and Nest derives both link dates from the persisted contract, ignoring optional dates retained for compatibility with earlier target clients. The legacy add-package modal has no NEW Figma open-state, so exact visual parity remains unproven.",
  permissionsTenantFilters:
    "The source Razor page requires authentication. GET package options requires Contract.Get, POST first loads the contract with Contract.Get and then requires Contract.Create. The target contract detail requires Contract.Get, the add-package action is hidden without Contract.Create, and the Nest mutation checks Contract.Create and resolves the contract within the signed-in tenant. Service packages remain global, matching the source catalog service's unscoped package list.",
  databaseFilesEventsSideEffects:
    "GET reads the global ServicePackages catalog and contract. POST creates one ContractServicePackages row using the selected ServicePackageId and the persisted contract dates; caller-provided legacy date fields are ignored. No file, notification, event or background-job side effects are defined by the old workflow.",
  verification:
    "Disposable PostgreSQL integration verifies the association dates equal the contract dates both for the ordinary UI payload and when an older client submits reversed dates; backend unit and HTTP integration suites cover route authorization and persistence. The modal has no matching NEW Figma state, and authenticated browser comparison of the contract detail remains open, so these rows stay partial.",
};

const ticketTypeAndSectionModalAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The Razor type and section modals populate selectors, carry TicketId and call separate legacy update methods. The NEW ticket detail consolidates both selectors into the right menu and saves through /tickets/:id/type and /tickets/:id/section. Type changes recalculate DueDate using the configured work calendar and ticket SLA; both paths preserve monthly counter triggers and the explicit decrement of the old type/section. When Ticket.ContractId is null, fallback chooses the latest-ending future contract for the ticket tenant; the target section fallback now excludes soft-deleted contracts like ABP's repository filter. Legacy section POST with an empty value is a no-op, while the target right menu can clear the section. Exact modal states are not present in the inspected NEW Figma detail frame, so state parity needs confirmation.",
  permissionsTenantFilters:
    "Both Razor pages require authentication and call a TicketsAppService protected by class-level Ticket plus method-level Ticket.Edit. The target selectors use authenticated ticket details and unguarded ticket-type/section list routes; mutations require both Ticket and Ticket.Edit and scope the ticket to the principal's visible tenant. The legacy update methods disable IMultiTenant for the ticket lookup, so this tenant restriction is a deliberate isolation difference that needs compatibility review.",
  databaseFilesEventsSideEffects:
    "Type update writes TicketTypeId, recalculates DueDate and modification audit columns, decrements the previous month's type counter when an eligible contract is resolved, and the database trigger recalculates the new type count. Section update writes TicketSectionId and audit columns, decrements the previous section count and relies on the database trigger for the new count. No files, messages, notifications or jobs are emitted by either modal.",
  verification:
    "PostgreSQL HTTP integration covers type SLA recalculation, old/new type counters, section old/new counters and fallback contract selection; added coverage proves a later-ending soft-deleted contract is skipped for section fallback. Existing frontend unit coverage verifies the consolidated right-menu action order and permission gates. Authenticated browser comparison, exact modal interaction states, and a product decision on legacy null/no-op versus new section clearing remain open, so these rows stay partial.",
};

const customerUserDetailsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "DetailsEmployee.OnGetAsync reads the customer-user profile by profile ID, the tenant organization and the first active contract (start <= now <= finish, status code `in progress`), then exposes organization, user, ticket and service-package information. Package data is only populated when that active contract exists; the NEW profile now calls `GET /contracts/active/first` and gates its package badges the same way. OnPost maps name, job, contact, address, note and birth date into the legacy profile update service; the NEW separate edit mode submits those fields through the customer-user PUT route. The ticket table filters by the profile IdentityUserId and Figma tenant, defaults to recent CreationTime, supports page sizes 10/25/50/100, and provides first/previous, numbered, next/last navigation with the pager hidden for a single page, matching NEW Figma 407:15032 and the legacy DataTable's page-size selector and visibility rule. The NEW profile also adds live presence and ratings beyond the old DTO; full visual/browser parity remains open.",
  permissionsTenantFilters:
    "The Razor page requires authentication. `CustomerUserProfilesAppService.GetAsync` has no method grant and disables IMultiTenant; `GetFirstActiveContractAsync` requires Contract.Get, the customer read requires Customer.Get, and the ticket list requires Ticket.Get. The target detail GET now requires only an authenticated session and preserves same-tenant route scope; organization and active-contract reads require CustomerManagement.Get and Contract.Get. This removes the extra EmployeeManagement.Get gate that blocked the legacy page's detail fetch, while cross-tenant profile lookup remains stricter than the old global ID lookup. The old + Event action and `EventAppService.CreateEventAsync` have no leaf permission; the target button and customer-user event route now require only authentication and retain same-tenant route scope. Target update requires authentication and resolves the profile globally by ID, matching the old profile update service.",
  databaseFilesEventsSideEffects:
    "GET performs read-only profile, organization, contract, ticket-status and ticket-list queries; it does not write files/events/jobs. POST event creates a tenant-scoped CalendarEvent and sends no notification or background job. PUT updates CustomerUserProfile name, job, address, note, birthday and optional email plus Identity phone and audit fields in a transaction. The old update service does not touch avatar or Identity email. Presence/rating reads and actions on the NEW screen are separately audited Figma extensions.",
  verification:
    "Frontend unit tests verify service-package badges, customer-ticket page-size projection into maxResultCount/skipCount, and pagination for zero, one, two, middle and last-page cases, including first/previous/next/last controls and single-page hiding. Backend disposable PostgreSQL HTTP integration verifies profile GET and event creation for an authenticated tenant user without EmployeeManagement.Get; event rows remain tenant-scoped. The Nest ticket list DTO accepts page sizes through 1000; all four displayed options are within its validated range. Existing integration covers profile projection, ticket scope, update fields and active-contract rules. Browser/responsive comparison of Figma frame 407:15032, precise loaded/error states, and resolution of the stricter cross-tenant edit/scope difference remain open, so these rows stay partial.",
};

const customerEditModalAudit = {
  auditStatus: "partial",
  parityEvidence:
    "EditCustomerModal.OnGetAsync reads TenantProfile by ID; OnPost maps ShortName, LongName, Address, DisplayName, SiteUrl, contract email/phone, Description, INN, KPP and CommentNotes into CreateUpdateCustomerDto and calls CrudCustomerAppService.UpdateAsync. The Next customer editor has a broader edit form and saves through PUT /customers/:id/edit-form, but it does not expose the legacy DisplayName field and also edits region, responsible manager, contact and extra properties. Field-level DTO and Figma interaction parity remains open.",
  permissionsTenantFilters:
    "The Razor page requires authentication; GET uses the Customer.Get application-service grant and update requires Customer.Profiles.Edit. The target editor GET requires CustomerManagement.Get, while save requires CustomerManagement.Edit and scopes the organization by actor tenant. TenantProfile is global by ID in the old service, so target tenant scope is stricter.",
  databaseFilesEventsSideEffects:
    "Legacy update writes the mapped organization fields and audit data through CrudAppService. The target editor writes organization fields, editor metadata and optional contact-profile updates in a transaction. No file, message or job side effects are part of this modal.",
  verification:
    "Source and target DTOs plus the customer editor form and Nest save path were compared. Existing backend editor integration covers save and tenant scope, but does not assert each legacy modal field or DisplayName behavior. Figma/browser modal parity and direct ABP error/validation behavior remain unverified.",
};

const editCustomerUserModalAudit = {
  auditStatus: "partial",
  parityEvidence:
    "EditEmployeeModal.OnGetAsync loads a customer-user profile and renders name, birthday, job, phone and note fields, but OnPostAsync never calls CustomerUserProfilesAppService.UpdateAsync. Its avatar file input is commented out, so the modal save currently persists neither its displayed fields nor an avatar. The actual legacy DetailsEmployee page has a separate OnPost update handler, now represented by the target customer-user edit mode; target edit persists the profile fields and optional avatar.",
  permissionsTenantFilters:
    "The modal requires authentication only and profile GET disables IMultiTenant. Its POST also only uploads an avatar if ImgFile is supplied; that service method disables IMultiTenant and has no explicit permission. The target edit mode requires EmployeeManagement.Edit and scopes updates to the customer/profile pair. The avatar compatibility POST remains authenticated and customer-scoped.",
  databaseFilesEventsSideEffects:
    "As rendered, the modal save has no database, file or job effect because no file input is posted and the mapped profile DTO is unused. If ImgFile is manually supplied, the old service inserts UploadedFiles, sets the avatar pointer and stores blob bytes after saving metadata. The target profile editor writes profile changes and stores avatar metadata/S3 bytes with transaction and replacement cleanup.",
  verification:
    "Compared Razor modal markup and page model POST against CustomerUserProfilesAppService.UpdateAsync, then checked target profile form and Nest avatar transaction. Existing profile update and avatar integration tests cover the target routes; the old modal's no-op save and commented file input are source-confirmed. Figma/browser parity and exact old blob failure behavior remain open.",
};

const ticketSectionManagementAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The authenticated TicketSections index renders a server-paged list sorted by Name ascending, with Create, Edit and Delete actions. NEW /ticket-sections uses LiveCatalog and the ticket-sections/management endpoint with the same page size/order; its one Name field and permission-gated actions match the Razor modals/table. The target API returns the legacy Id/Name DTO and rejects unsupported sort expressions. Exact Figma layout/browser interaction parity remains unverified.",
  permissionsTenantFilters:
    "Legacy index requires authentication; CRUD app-service methods separately require TicketSection.Get/Create/Edit/Delete. TicketSection is a global Entity<Guid> without IMultiTenant. The target management list/get/create/update/delete routes enforce the corresponding same permission grants; the public catalog read used in ticket forms remains available to authenticated callers like the unguarded legacy TicketSectionAppService method.",
  databaseFilesEventsSideEffects:
    "List is read-only; create inserts a section name, update replaces its name, and delete is blocked by ticket foreign-key usage. No file, event, notification or job effects are emitted. The legacy host Delete helper appears to invoke base Delete twice because it falls through after the disabled-filter block; the target performs one delete, avoiding a duplicate operation while preserving the intended result.",
  verification:
    "Added backend unit coverage for management list count, Name ascending order, offset/page size, legacy DTO projection, and rejection of unsupported sort injection before database access. Backend test suite passes 99/99. CRUD HTTP permission boundaries, FK conflict response, and Figma/browser comparison remain open, so the operations stay partial.",
};

const giveTicketAudit = {
  auditStatus: "partial",
  parityEvidence:
    "GiveTicketModal loads the current responsible EmployeeProfile and lists nonblank host specialists ordered by LastName; POST calls AssignedSpecialistAsync. The ticket details right menu replaces this modal. It now loads choices from GET /ticket-specialists, filters blank FIO and orders by Russian last-name collation; values are EmployeeProfile IDs accepted by POST /tickets/:id/assign. Before this fix it used the customer-editor specialists endpoint with a different permission grant and omitted the legacy blank-name filter.",
  permissionsTenantFilters:
    "The old modal page requires authentication, GET specialists requires EmployeeManagement.Get and assignment requires SpecialistManagement.Create. The target option route now requires EmployeeManagement.Get and assignment retains SpecialistManagement.Create. Legacy assignment disables IMultiTenant for the ticket lookup; the target checks visible ticket scope, a stricter tenant isolation boundary. The selector remains disabled without create permission.",
  databaseFilesEventsSideEffects:
    "Assignment inserts a TicketHistory row of ResponsibleTicket type with the legacy InProgress status, updates Ticket.ResponsibleId and audit fields, and returns the selected employee DTO. Reassignment uses the same event path. The modal cannot clear a required selection; a separate old Delete-permission method handles self-unassignment. The right-menu assign endpoint accepts null for a create-grant actor, extending the modal behavior; exact Figma intent remains open.",
  verification:
    "Added backend unit coverage for host EmployeeProfile ID projection and query ordering, plus frontend coverage for sorting and blank-FIO filtering. Backend unit suite passes 100/100; frontend suite passes 80/80, typecheck and targeted ESLint pass. Disposable PostgreSQL HTTP integration passes 48/48, including EmployeeManagement.Get success/denial, ID returned for assignment, SpecialistManagement.Create denial/success, assignment history and downstream workload/not-pick-up behavior.",
};

const writeMessagePreviewAudit = {
  auditStatus: "partial",
  parityEvidence:
    "WriteMessagePreviewModal initializes the message with the ticket ID and current CustomerUserProfile, then inserts the message and separately notifies the ticket creator. The new ticket details embeds a paged messages list and composer; POST /tickets/:id/messages inserts the same message and notification workflow. The target derives the author profile from the authenticated principal and directs the notice to the tenant or staff ticket URL. The old modal layout and exact Figma state still need comparison.",
  permissionsTenantFilters:
    "The Razor page has no page-level Authorize, but TicketMessageAppService is class-authorized; SendMessageAsync additionally requires TicketMessage.Create. Legacy message lookup disables IMultiTenant and trusts the hidden profile ID/ticket ID. The new route requires TicketMessage.Create plus ticket visibility, derives the author from the session and limits access to the actor's visible ticket, a deliberate tenant-isolation tightening.",
  databaseFilesEventsSideEffects:
    "Legacy POST inserts TicketMessage and then separately inserts UserNotification for the ticket creator, using a notification category containing `заявк` and a legacy detailsMessage URL. The target writes message and notification in one transaction, uses the same category/title and adapts the URL to client or staff routes. A failed notification now rolls back the message instead of leaving a message without its notice.",
  verification:
    "The isolated PostgreSQL HTTP integration suite passes 48/48 and covers message author derivation, list/count/exists, notification recipient/title/category/URL, transaction rollback, anonymous denial, missing grants and tenant ticket visibility. Frontend suite passes 80/80 and typecheck/targeted lint pass. Full modal/Figma/browser and text length-boundary comparisons remain open.",
};

const publicComposeModalAudit = {
  auditStatus: "not-applicable",
  parityEvidence:
    "ComposeModal.OnGet is empty; its Razor page is an unreferenced static license-expiry mockup whose submit button only raises an alert. Repository-wide caller search found no link or route invocation. The actionable NEW Figma expired-contract state is node 158:13376 in /client/question?state=inactive and sends the customer to the functional /client/renewal flow; there is no separate legacy server operation to port from this stub.",
  permissionsTenantFilters:
    "The orphan Razor page requires authentication. The NEW Figma flow is available only in the authenticated client portal; its renewal request requires the tenant Ticket.Create grant and contract ownership.",
  databaseFilesEventsSideEffects:
    "The old page has no database, file, event, or external effects. The NEW renewal action creates a ticket through Nest and stores optional attachments.",
  verification:
    "Inspected the empty page model and markup, searched KV.Server/backend/frontend for route callers, and compared the current NEW Figma node. The separate renewal endpoint is covered by the backend integration suite. The Figma modal's rendered browser comparison is tracked under node 158:13376.",
};

const publicTicketAncillaryViewsAudit = {
  auditStatus: "partial",
  parityEvidence:
    "The public DetailsPreview route is authenticated and loads the ticket, status catalog, active/inactive packages, ticket files, specialist and complete ordered history. It marks unread history and the ticket read according to whether the actor is its client or specialist. The NEW ticket detail route and PDF renderer provide the corresponding read model; the client detail view records reads before its print action. PreviewTicketPrintModal only stores the ticket ID and embeds DetailsPreview in an iframe; the NEW print action now opens an inline PDF in a separate tab so the browser print control is available. RatingSuccessModal is an empty confirmation page model; the NEW detail shows a success dialog only after rating persistence succeeds.",
  permissionsTenantFilters:
    "DetailsPreview, print modal and rating success require authentication. The old DetailsPreview delegates ticket/file/history/status reads to their original app services. Nest detail/PDF routes require a valid session and apply ticket visibility/tenant filters; the history/message routes preserve their leaf grants. Exact print-preview anonymous behavior and legacy cross-tenant read scope remain stricter in Nest and require an explicit compatibility decision.",
  databaseFilesEventsSideEffects:
    "DetailsPreview is not read-only: it sets missing client/specialist read timestamps on each history record and missing read timestamps on the ticket. RatingSuccessModal has no database or external side effects. The print modal only embeds the details page. Nest detail read markers use transaction-backed operations; PDF rendering itself streams a document and writes no data. Opening the PDF after the detail page therefore retains the read-marker effects from the details request.",
  verification:
    "Source inspection confirms each Razor handler and modal/partial behavior. Existing PostgreSQL integration checks ticket detail visibility/read markers and PDF generation for staff and clients; a new assertion verifies inline PDF disposition for the print action while the default endpoint remains a download. Rating persistence and success-dialog behavior have targeted frontend coverage. Full print layout, modal geometry, page-boundary behavior and Figma/browser comparisons remain open, so these rows are partial.",
};

const ticketHistoryPartialViewAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Both TicketHistoryListPartialView handlers are empty. Their Razor partials render paged ticket history with unread background, author fallback, attachments, download links and message text; the public partial also renders Russian relative time and a specialist/client icon, while the staff partial adds message edit actions for the author and privileged sales roles. NEW staff detail fetches a 10-message page and supports page navigation, read state, author editing and attachment download; client detail uses the complete ticket timeline and attachment links. Relative-time presentation and the old public partial's exact paging caller remain unverified.",
  permissionsTenantFilters:
    "The partial handlers add no permission checks of their own; access derives from the authenticated parent Details page and its ticket/history/file app-service operations. Nest applies ticket visibility and message/history grants on the associated routes. No direct Web Razor caller for the staff partial was found; PublicWeb embeds history in Details rather than calling this partial.",
  databaseFilesEventsSideEffects:
    "Rendering is read-only except for read-marker writes performed by the public DetailsPreview parent handler. Attachment links stream existing uploaded files and do not mutate history. The NEW staff/client detail reads from Nest and marks visibility through the ticket detail flow.",
  verification:
    "Compared both Razor partials and their empty handlers with the NEW conversation widget and staff message paging. Existing PostgreSQL integration covers message visibility, read markers, edit/delete, attachment downloads and ZIP contents. Browser checks for relative times, exact page transitions and whether the public partial has a live caller remain open.",
};

const aboutPageAudit = {
  auditStatus: "partial",
  parityEvidence:
    "Both legacy About handlers are empty and both Razor views only set the document title to `О программе`. The NEW staff shell now links to `/about`, whose page renders the same heading; the client shell links to `/client/about`, which adds product/help-line/demo copy and a return link. No About frame exists in the current Figma inventory, so the client page's extra content and exact shell treatment are not visually verified.",
  permissionsTenantFilters:
    "Both legacy pages require authentication. The NEW About routes use the surrounding staff/client app shell; static content does not query tenant data or make permission-gated requests.",
  databaseFilesEventsSideEffects:
    "OnGet handlers and title-only views have no data or external side effects. NEW pages render static content only.",
  verification:
    "Compared the two Razor page models/views, staff/client shell links and NEW routes. Frontend typecheck and route build cover the new staff page. Figma inventory search found no About screen; client about copy remains an unverified extension of the legacy title-only page.",
};

const auditedOperations = new Map([
  ...[
    "KV.Server/src/KV.Server.Web/Pages/Customers/CreateTagModal.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.Web/Pages/Customers/CreateTagModal.cshtml.cs#OnPostAsync",
  ].map((source) => [source, contractTagModalAudit]),
  ...[
    "KV.Server/src/KV.Server.Web/Pages/Customers/CreateServicePackageModal.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.Web/Pages/Customers/CreateServicePackageModal.cshtml.cs#OnPostAsync",
  ].map((source) => [source, contractServicePackageModalAudit]),
  ...[
    "KV.Server/src/KV.Server.Web/Pages/Tickets/EditTicketSectionModal.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.Web/Pages/Tickets/EditTicketSectionModal.cshtml.cs#OnPostAsync",
    "KV.Server/src/KV.Server.Web/Pages/Tickets/EditTicketTypeModal.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.Web/Pages/Tickets/EditTicketTypeModal.cshtml.cs#OnPostAsync",
  ].map((source) => [source, ticketTypeAndSectionModalAudit]),
  ...[
    "KV.Server/src/KV.Server.Web/Pages/Customers/DetailsEmployee.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.Web/Pages/Customers/DetailsEmployee.cshtml.cs#OnPostAsync",
  ].map((source) => [source, customerUserDetailsAudit]),
  ...[
    "KV.Server/src/KV.Server.Web/Pages/Customers/EditCustomerModal.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.Web/Pages/Customers/EditCustomerModal.cshtml.cs#OnPost",
  ].map((source) => [source, customerEditModalAudit]),
  ...[
    "KV.Server/src/KV.Server.Web/Pages/Customers/EditEmployeeModal.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.Web/Pages/Customers/EditEmployeeModal.cshtml.cs#OnPostAsync",
  ].map((source) => [source, editCustomerUserModalAudit]),
  ...[
    "KV.Server/src/KV.Server.Web/Pages/TicketSections/Index.cshtml.cs#OnGet",
    "KV.Server/src/KV.Server.Web/Pages/TicketSections/CreateModal.cshtml.cs#OnPostAsync",
    "KV.Server/src/KV.Server.Web/Pages/TicketSections/EditModal.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.Web/Pages/TicketSections/EditModal.cshtml.cs#OnPostAsync",
  ].map((source) => [source, ticketSectionManagementAudit]),
  ...[
    "KV.Server/src/KV.Server.Web/Pages/Tickets/GiveTicketModal.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.Web/Pages/Tickets/GiveTicketModal.cshtml.cs#OnPostAsync",
  ].map((source) => [source, giveTicketAudit]),
  ...[
    "KV.Server/src/KV.Server.Web/Pages/Tickets/WriteMessagePreviewModal.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.Web/Pages/Tickets/WriteMessagePreviewModal.cshtml.cs#OnPostAsync",
  ].map((source) => [source, writeMessagePreviewAudit]),
  [
    "KV.Server/src/KV.Server.PublicWeb/Pages/Tickets/ComposeModal.cshtml.cs#OnGet",
    publicComposeModalAudit,
  ],
  [
    "KV.Server/src/KV.Server.PublicWeb/Pages/Tickets/DetailsPreview.cshtml.cs#OnGetAsync",
    publicTicketAncillaryViewsAudit,
  ],
  [
    "KV.Server/src/KV.Server.PublicWeb/Pages/Tickets/PreviewTicketPrintModal.cshtml.cs#OnGet",
    publicTicketAncillaryViewsAudit,
  ],
  [
    "KV.Server/src/KV.Server.PublicWeb/Pages/Tickets/RatingSuccessModal.cshtml.cs#OnGet",
    publicTicketAncillaryViewsAudit,
  ],
  ...[
    "KV.Server/src/KV.Server.Web/Pages/Tickets/TicketHistoryListPartialView.cshtml.cs#OnGet",
    "KV.Server/src/KV.Server.PublicWeb/Pages/Tickets/TicketHistoryListPartialView.cshtml.cs#OnGet",
  ].map((source) => [source, ticketHistoryPartialViewAudit]),
  ...[
    "KV.Server/src/KV.Server.Web/Pages/Customers/CreateManagerModal.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.Web/Pages/Customers/CreateManagerModal.cshtml.cs#OnPostAsync",
  ].map((source) => [source, createManagerModalAudit]),
  ...[
    "KV.Server/src/KV.Server.Web/Pages/Customers/ChangePasswordModal.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.Web/Pages/Customers/ChangePasswordModal.cshtml.cs#OnPostAsync",
  ].map((source) => [source, customerPasswordModalAudit]),
  ...[
    "KV.Server/src/KV.Server.PublicWeb/Pages/Inbox/Index.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.PublicWeb/Pages/Inbox/Index.cshtml.cs#OnGetRedirectAsync",
  ].map((source) => [source, publicInboxAudit]),
  [
    "KV.Server/src/KV.Server.Web/Pages/About/Index.cshtml.cs#OnGet",
    aboutPageAudit,
  ],
  [
    "KV.Server/src/KV.Server.PublicWeb/Pages/About/Index.cshtml.cs#OnGet",
    aboutPageAudit,
  ],
  ...[
    "KV.Server/src/KV.Server.Web/Pages/Inbox/Index.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.Web/Pages/Inbox/Index.cshtml.cs#OnGetRedirectAsync",
  ].map((source) => [source, staffInboxAudit]),
  ...[
    "KV.Server/src/KV.Server.PublicWeb/Pages/Profile/EditModal.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.PublicWeb/Pages/Profile/EditModal.cshtml.cs#OnPostAsync",
  ].map((source) => [source, clientProfileEditAudit]),
  ...[
    "KV.Server/src/KV.Server.PublicWeb/Pages/Index.cshtml.cs#OnGet",
    "KV.Server/src/KV.Server.PublicWeb/Pages/Index.cshtml.cs#OnPostLoginAsync",
  ].map((source) => [source, publicPortalHomeAudit]),
  [
    "KV.Server/src/KV.Server.Web/Pages/Index.cshtml.cs#OnGet",
    staffHomeAudit,
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Index.cshtml.cs#OnGetFileAsync",
    staffHomeAudit,
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Users/Birthdays.cshtml.cs#OnGet",
    userBirthdaysUiAudit,
  ],
  ...["OnGet", "OnGetExcelTableAsync"].map((method) => [
    `KV.Server/src/KV.Server.Web/Pages/Users/Index.cshtml.cs#${method}`,
    userDirectoryExcelAudit,
  ]),
  ...["OnGetAsync", "OnPostAsync"].map((method) => [
    `KV.Server/src/KV.Server.Web/Pages/Users/CreateUser.cshtml.cs#${method}`,
    {
      auditStatus: "partial",
      parityEvidence:
        "CreateUser OnGet initializes the bound tenant ID and loads that customer's display data; the NEW customer user form loads the same organization by route ID. OnPost maps username, password, email, first/last/middle name, job, required birthday, required phone and tenant ID to the existing Nest POST /users operation corresponding to CreateUserByTenantIdAsync. Creation redirects back to the customer details page as the Razor handler does. The form preserves legacy required fields and name/phone length bounds; optional avatar upload is an additional NEW workflow.",
      permissionsTenantFilters:
        "The Razor CreateUser page has no page-level grant; CreateUserByTenantIdAsync delegates Identity creation to AbpIdentity.Users.Create. Nest POST /users requires that same grant and permits an authenticated tenant actor, as covered by the existing PostgreSQL integration case. The form's create button and guard now use AbpIdentity.Users.Create rather than EmployeeManagement.Create.",
      databaseFilesEventsSideEffects:
        "The handler delegates identity/profile persistence to CreateUserByTenantIdAsync. Nest creates AbpUsers and CustomerUserProfiles atomically, retaining identity email, null profile email, target tenant assignment, no default role, no security creation log, and the legacy tenant assignment side effects. Optional avatar upload uses the separately audited customer profile storage flow.",
      verification:
        "Existing PostgreSQL integration covers the mapped Nest POST /users operation for host and tenant actors, target tenant/profile fields, one-character password, identity email, null profile email, no default role and no UserCreated log. A frontend payload test verifies Razor field-to-DTO mapping. The NEW screen's exact Figma visual states and browser walkthrough remain open, so this page caller remains partial.",
    },
  ]),
  ...[
    "KV.Server/src/KV.Server.Web/Pages/Tenants/CreateModal.cshtml.cs#OnGet",
    "KV.Server/src/KV.Server.Web/Pages/Tenants/CreateModal.cshtml.cs#OnPostAsync",
    "KV.Server/src/KV.Server.Web/Pages/Tenants/EditModal.cshtml.cs#OnGetAsync",
    "KV.Server/src/KV.Server.Web/Pages/Tenants/EditModal.cshtml.cs#OnPostAsync",
    "KV.Server/src/KV.Server.Web/Pages/Tenants/Index.cshtml.cs#OnGet",
  ].map((source) => [source, tenantProfilesUiAudit]),
  ...["Equals", "GetHashCode"].map((method) => [
    `KV.Server/src/KV.Server.Application/Customers/ContractConstraintsByMonthDtoComparer.cs#${method}`,
    {
      auditStatus: "partial",
      parityEvidence:
        "The C# comparer considers two monthly-constraint DTOs equal solely when `Name` strings are equal and hashes the interpolated name. The Nest customer-statistics projection mirrors this with exact-value name deduplication: duplicate constraint types by display name collapse to one row, preserving the first populated aggregate before zero-filled rows. IDs, MaxCount and Sum do not participate in equality; comparison is case-sensitive.",
      permissionsTenantFilters:
        "The comparer itself has no permission or tenant behavior. It is called by CrudCustomerAppService.GetStatisticsAsync, which requires CustomerManagement.Get; Nest applies the same permission and customer scope on the customer statistics route.",
      databaseFilesEventsSideEffects:
        "Pure in-memory equality/hash semantics used only to compose the monthly constraint display list. It does not write rows or trigger files, events, notifications, or jobs.",
      verification:
        "The full disposable PostgreSQL HTTP integration suite passes 47/47. It inserts two ConstraintTypes named `Часы`, one with a populated monthly aggregate and one without, then verifies GET /customers/:id/statistics returns exactly one `Часы` entry with the populated MaxCount/Sum. Backend unit suite passes 86/86; backend typecheck and format:check pass. Figma states and exact caller coverage remain open.",
    },
  ]),
  [
    "KV.Server/src/KV.Server.Web/Pages/Contracts/CreateContractModal.cshtml.cs#OnGetAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The old global contract modal loads all clients ordered by ShortName, all package choices, all tags and all constraint types; it seeds the view model with the first `in progress` status and the JavaScript loads tenant statuses when a client is selected. The new /contracts create form sorts client choices by ShortName, loads tenant-scoped statuses, packages, existing tag choices and the five named limits. Date defaults remain today through one year later. Exact modal geometry, client/status empty-list behavior, and Figma states remain open.",
      permissionsTenantFilters:
        "The Razor page requires authentication. Its catalog reads retain their legacy grants: TenantProfileManagement.Get for the unpaged tenant-profile list, Contract.Get/Contract for contract catalogs, and Ticket.Get for the tag list. Contract statuses are requested only after tenant selection. Contract creation authorization is enforced on POST by Contract.Create and tenant scope.",
      databaseFilesEventsSideEffects:
        "Form loading reads tenant profiles, contract statuses, packages, tags and constraint types only. The tenant-profile list uses the unpaged tenant-profiles/tenant-profile-list equivalent, then sorts by ShortName in the UI. No writes, files, events, or jobs occur on GET.",
      verification:
        "Frontend TypeScript typecheck and targeted ESLint pass. Shared helper unit tests cover contract form projection and sequential writes; customer options are sorted and statuses are filtered to selected tenant. Browser interaction and Figma visual comparison remain open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Contracts/CreateContractModal.cshtml.cs#OnPostAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The old POST resolves the selected status by ID, posts the contract, always creates its package link, adds each nonempty selected tag, then writes nonzero limits in the fixed NPA → purchase → trading → accounting → claim order. The global form now uses the same shared sequential helper as the customer profile form, sends existing selected tags, fixes limit order independently of catalog sort order, and preserves prior writes when an add-on fails. It retains the source's first-package default and empty-GUID failure path when the package catalog is empty. Exact validation/DTO edges remain open.",
      permissionsTenantFilters:
        "Contract.Create is required for contract and package creation; Contract.Edit is required for tags and limits. The new form uses the chosen tenant ID for contract creation and a tenant-owned status ID. Users missing a later operation's grant can still leave earlier writes persisted, matching the old request sequence.",
      databaseFilesEventsSideEffects:
        "Writes Contracts, ContractServicePackages, ContractTags/Tags, and ContractSettings in separate calls and fixed legacy order. A later failure does not roll back the contract or prior add-ons; no file, event, notification, or job is involved.",
      verification:
        "Two frontend unit tests verify the shared ordered POST sequence, date/status/tenant payload, selected tag normalization, fixed named-limit order, skipped zero limits, and partial-failure ID preservation. Backend disposable PostgreSQL assertions separately cover the create/package/tag/limit routes and permissions. End-to-end browser-to-PostgreSQL and Figma parity remain open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Customers/CreateContractModal.cshtml.cs#OnGetAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The old customer modal loads popular tags, service packages, and only this customer's contract statuses, defaulting to the `in progress` status when present; the form carries the route customer as TenantId and defaults the date range to today through one year later. The customer profile now links to dedicated `/customers/:id/contracts/new`, based on Figma NEW node `433:15132`, with customer details in the right panel, customer-scoped statuses, service packages, tags and five named limits. The mockup's editable registration date and payer are exposed by the create form; Nest persists both. The ambiguous date row adjacent to the package selector is interpreted as contract finish date from legacy fields and remains to confirm.",
      permissionsTenantFilters:
        "The page requires authentication; contract statuses and packages use Contract.Get, constraint types use Contract, and the legacy tag catalog requires Ticket.Get. The tenant status list is loaded with tenantId. The UI only exposes create to principals with Contract.Create; the customer ID is sourced from the profile route, and Nest checks contract tenant access.",
      databaseFilesEventsSideEffects:
        "GET operations read contract statuses, packages, and constraint types. No write, file, event, or job side effect occurs during form loading.",
      verification:
        "Frontend typecheck, targeted ESLint, production build and the 49-pass/32 database-gated frontend backend suite pass. Backend typecheck and 97/97 unit tests pass; the service unit test verifies registration date and payer persistence. Browser interaction against PostgreSQL and rendered screenshot comparison to Figma remain open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Customers/CreateContractModal.cshtml.cs#OnPostAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The old POST creates the contract, then always adds its selected service package, each nonempty tag, and each nonzero NPA/Purchase/Trading/Accounting/Claim limit as separate ordered calls. The dedicated customer contract page sends tenant, status, contract dates, editable registration date and payer, then performs package, tag and limit operations in the same fixed order. Nest stores the optional registration date and payer on creation. Later failure leaves prior writes persisted as in the source; exact Figma rendering and browser-to-PostgreSQL flow remain open.",
      permissionsTenantFilters:
        "Contract.Create is required for contract creation and package linking; Contract.Edit is required for contract tags and limits, matching the old method-level grants. Nest validates tenant scope on contract creation and resolves subsequent writes through the created contract. The UI is shown for Contract.Create users; users lacking Contract.Edit can create only when no tag or positive limit requires that grant, as in the source's sequential failure behavior.",
      databaseFilesEventsSideEffects:
        "Writes Contracts, then ContractServicePackages, ContractTags/Tags, and ContractSettings. These calls are intentionally separate and may leave the contract and earlier additions persisted if a later call fails; no file, event, notification, or job is involved.",
      verification:
        "Frontend typecheck, targeted ESLint, production build and the 49-pass/32 database-gated frontend backend suite pass; two frontend unit tests verify payload projection and create/package/tag/limit call order. Backend typecheck and 97/97 unit tests pass, including the registration date/payer write assertion. Existing disposable PostgreSQL assertions cover contract creation, package, tag, limit, tenant and permission routes; browser-to-PostgreSQL creation and screenshot comparison remain open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Customers/CreateTicketModal.cshtml.cs#OnGetAsync",
    {
      auditStatus: "partial",
      parityEvidence: "The Razor modal resolves the selected identity's customer profile, loads that tenant's contracts active by date and 'in progress' status, then loads all ticket statuses/types. The new user profile has a guarded 'Создать заявку' action and a dedicated form that loads the same catalogs and filters active contracts with the same conditions.",
      permissionsTenantFilters: "The old page requires authentication and CreateTicketAsync requires Ticket.Create. The new action is shown with Ticket.Create; the customer user profile and contract list remain tenant-scoped.",
      databaseFilesEventsSideEffects: "The GET is read-only and populates the modal fields. No file or background job is involved.",
      verification: "Frontend typecheck/lint covers the new action and catalogs; browser interaction and Figma visual comparison remain open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Customers/CreateTicketModal.cshtml.cs#OnPostAsync",
    {
      auditStatus: "partial",
      parityEvidence: "The old post forces CreatorId to the identity selected when opening the modal, maps subject/HTML description/type/status/contract and hidden tenant, then calls Ticket.Create. The new form posts the same values through tickets/legacy-create, including creator, tenant and contract, and returns to the customer's ticket list.",
      permissionsTenantFilters: "Ticket.Create is required; the form carries the selected identity and customer tenant. Server DTO validation checks UUIDs and the API refuses callers without the grant.",
      databaseFilesEventsSideEffects: "Creates a ticket row with initial status, type, contract, creator and tenant; no attachments are included in this modal flow.",
      verification: "Backend legacy-create PostgreSQL integration covers persistence and required fields. Ticket creation from this specific screen still awaits a browser-level interaction run.",
    },
  ],
  ...[
    [
      "UpdateProfileImage",
      {
        auditStatus: "not-applicable",
        parityEvidence:
          "Repository-wide source search finds no call sites for UpdateProfileImage. The live avatar workflows call SetAvatar from UploadEmployeeAvatarAsync instead; this alias is not an independent user-facing behavior.",
        permissionsTenantFilters: "No authorization or tenant behavior; unused domain helper.",
        databaseFilesEventsSideEffects: "No side effects when called; no in-repository caller.",
        verification:
          "Repository-wide search across KV.Server/src, backend/src and frontend/src found only the method declaration. The active employee-avatar flow is independently exercised through UploadEmployeeAvatarAsync parity tests.",
      },
    ],
    [
      "SetJobPost",
      {
        auditStatus: "partial",
        parityEvidence:
          "The setter assigns JobPost without normalization. Employee create/update flows preserve the supplied optional value; Nest stores null for omitted create values and preserves update null/default semantics in the employee profile row.",
        permissionsTenantFilters:
          "No permission on the domain setter. Create is gated by EmployeeProfileManagement.Create; update by EmployeeProfileManagement.Edit and host-only employee scope.",
        databaseFilesEventsSideEffects:
          "Updates EmployeeProfiles.JobPost as part of the create/update transaction; no independent file or event effect.",
        verification:
          "PostgreSQL integration creates an employee without JobPost and verifies SQL NULL; create/update endpoint permissions and profile projection are covered by the employee HTTP integration scenario. Exact null-versus-empty mapping for all edit form submissions remains to verify.",
      },
    ],
    [
      "SetUserId",
      {
        auditStatus: "partial",
        parityEvidence:
          "The setter replaces EmployeeProfiles.IdentityUserId directly. The only application call is during employee creation and sets it to the Identity user just created; Nest creates both rows transactionally with the same identity link.",
        permissionsTenantFilters:
          "No permission on the domain setter. Employee create requires EmployeeProfileManagement.Create and is host-only in Nest, matching the creation service's disabled tenant filter plus host administrator workflow.",
        databaseFilesEventsSideEffects:
          "Sets the profile-to-Identity foreign key; the create operation persists the Identity row, role links and EmployeeProfile in one Nest transaction.",
        verification:
          "Employee creation integration checks the returned profile/Identity IDs, host tenant scope, and profile join by IdentityUserId. The direct setter has no independent API caller.",
      },
    ],
    [
      "SetAvatar",
      {
        auditStatus: "partial",
        parityEvidence:
          "The setter assigns UserAvatarFileId. The legacy upload method creates UploadedFile metadata, updates this reference, saves, then writes the S3 object; Nest employee avatar upload stores the same reference and metadata and queues replaced-object cleanup after the transaction.",
        permissionsTenantFilters:
          "The setter has no permission. Legacy UploadEmployeeAvatarAsync requires EmployeeProfileManagement.Edit and disables IMultiTenant; Nest upload requires the matching edit permission and host employee scope.",
        databaseFilesEventsSideEffects:
          "Writes UploadedFiles and EmployeeProfiles.UserAvatarFileId and stores bytes in public S3. Nest additionally has a durable cleanup job for replaced/uncommitted objects.",
        verification:
          "Disposable PostgreSQL plus HTTP S3 integration covers employee avatar upload/read/replacement and background cleanup. Original S3 failure ordering and exact legacy overwrite behavior remain parity items.",
      },
    ],
    [
      "SetFullName",
      {
        auditStatus: "partial",
        parityEvidence:
          "The setter assigns profile first/middle/last names and, when the Identity navigation is loaded, mirrors FirstName to Identity.Name and LastName to Identity.Surname. Nest employee create initializes those Identity fields and profile names together; update mirrors changed first/last names in the same transaction. The new create form now parses one FIO field with the original literal-space 1/2/3-token switch; other token counts leave names unset before source defaults.",
        permissionsTenantFilters:
          "No permission on the setter. Create and update use EmployeeProfileManagement.Create/Edit and host-only employee identity scope in Nest.",
        databaseFilesEventsSideEffects:
          "Writes EmployeeProfiles name fields and Identity Name/Surname; no files or events.",
        verification:
          "Frontend employee form unit tests cover one/two/three token FIO and repeated spaces/four-token behavior. HTTP employee create/update integration verifies linked profile and Identity projections; visual Figma comparison remains open.",
      },
    ],
    [
      "SetDateOfBirthday",
      {
        auditStatus: "partial",
        parityEvidence:
          "The setter stores Birthday exactly, including DateTime.MinValue. The legacy CreateEmployee page binds nullable DateTime and maps an omitted date to the non-nullable application DTO default; Nest now stores 0001-01-01 on omitted employee create dates and retains the same update default.",
        permissionsTenantFilters:
          "No permission on the setter. Create/Edit operation grants and host scope are enforced at their Nest controllers.",
        databaseFilesEventsSideEffects:
          "Writes EmployeeProfiles.Birthday only as part of profile creation/update.",
        verification:
          "Disposable PostgreSQL integration verifies an omitted employee birthday is stored as 0001-01-01 and checks an explicitly supplied birthday. Figma calendar input and original deployment timezone remain open.",
      },
    ],
    [
      "SetPhone",
      {
        auditStatus: "partial",
        parityEvidence:
          "The setter assigns Phone without transformation. Create initializes the field from the required CreateEmployee page phone input; update only invokes the setter for a non-empty value. Nest creation uses the supplied phone and the new UI requires it; update similarly preserves the existing value when the form submits an empty phone.",
        permissionsTenantFilters:
          "No permission on the setter. Employee create/edit require their matching EmployeeProfileManagement grants and host scope.",
        databaseFilesEventsSideEffects:
          "Writes EmployeeProfiles.Phone; no other side effects.",
        verification:
          "Employee HTTP integration covers phone persistence on create and update permissions. Phone validation and empty-string/null behavior across Razor and the new browser form need a final edge-case pass.",
      },
    ],
    [
      "SetEmail",
      {
        auditStatus: "partial",
        parityEvidence:
          "The setter assigns the profile Email directly. Legacy employee creation/edit permits blank Email while Identity email remains login@kv.system on create; Nest employee create now accepts an omitted profile email without changing the Identity alias. Update only calls SetEmail for a non-empty value, matching the Nest update behavior.",
        permissionsTenantFilters:
          "No permission on the setter. Employee create/edit require their matching EmployeeProfileManagement grants and host scope.",
        databaseFilesEventsSideEffects:
          "Writes EmployeeProfiles.Email. Identity email is a separate field and is not changed by the profile email setter.",
        verification:
          "PostgreSQL integration creates an employee with no profile email and confirms SQL NULL while the Identity email remains login@kv.system; explicit profile email is also checked. Browser validation now leaves the field optional.",
      },
    ],
    [
      "GetShortFullName",
      {
        auditStatus: "partial",
        parityEvidence:
          "The method returns LastName + literal space + FirstName + literal space + MiddleName, preserving missing components as empty strings and therefore preserving repeated/trailing spaces. Nest ticket list DTO projections use the same literal template for ResponsibleFullName; name search and sorting remain separate caller behavior.",
        permissionsTenantFilters:
          "No permission or tenant behavior in the getter. Ticket list callers apply their own ticket visibility, grants and tenant filters.",
        databaseFilesEventsSideEffects:
          "Pure projection only; no database or external side effects.",
        verification:
          "Ticket DTO integration compares ResponsibleFullName against the database projection including nullable profile name components. Customer page/report projections have separate full-name paths and still require cross-caller review.",
      },
    ],
  ].map(([method, audit]) => [
    `KV.Server/src/KV.Server.Domain/Profiles/EmployeeProfile.cs#${method}`,
    audit,
  ]),
  [
    "KV.Server/src/KV.Server.Domain/Profiles/CustomerUserProfile.cs#GetShortFullName",
    {
      auditStatus: "not-applicable",
      parityEvidence:
        "GetShortFullName abbreviates first and middle names after the last name, or returns first and middle names when LastName is blank. Repository-wide search finds only this declaration; no application, page, DTO mapping or frontend caller invokes it. The similarly named EmployeeProfile helper is separately used by TicketListItemDto and has its own parity mapping.",
      permissionsTenantFilters:
        "No authorization or tenant behavior in this unused domain projection.",
      databaseFilesEventsSideEffects:
        "Pure string projection with no persistence or external effects.",
      verification:
        "Search across KV.Server/src, backend/src and frontend/src found no call site for CustomerUserProfile.GetShortFullName. Active client full-name fields use explicit DTO projections and do not call this helper.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Employees/Index.cshtml.cs#OnGet",
    employeeDirectoryPageAudit,
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Employees/Details.cshtml.cs#OnGet",
    {
      auditStatus: "partial",
      parityEvidence:
        "The old Employees/Details page requires authentication. OnGet only copies the supplied GUID into the page model; its Razor view renders a hidden ID input and references `/Pages/Employees/DetailsEmployee.js`, which is absent from the repository. No in-project navigation links to this route. NEW `/employees/:id` renders LiveEmployeeProfile using Nest employee GET/update routes, and `/employees/details/:id` now aliases the legacy three-segment Details route to that profile. Old directory navigation points to the separate Customers/DetailsEmployee client-user page. The blank legacy shell has no matching Figma frame, so visual parity remains unresolved.",
      permissionsTenantFilters:
        "The old page has class-level authentication only and performs no service lookup. The NEW employee card's profile GET requires EmployeeProfileManagement.Get; edits require EmployeeProfileManagement.Edit and host employee scope.",
      databaseFilesEventsSideEffects:
        "The OnGet handler only assigns the route ID. The Razor view contains no persisted data; its referenced client script is missing. NEW profile page reads and updates the actual EmployeeProfile through separately audited Nest operations.",
      verification:
        "Inspected the handler/view and searched the full repository for DetailsEmployee.js and links to Employees/Details. No script or in-project route caller was found. The NEW employee profile screen is implemented and its HTTP operations are integration-tested; the compatibility alias maps this legacy URL to the profile. No Figma profile frame was found in the inventory.",
    },
  ],
  ...["OnGetAsync", "OnPostAsync"].map((method) => [
    `KV.Server/src/KV.Server.Web/Pages/Employees/EditEmployee.cshtml.cs#${method}`,
    {
      auditStatus: "partial",
      parityEvidence:
        "OnGet loads the employee profile, role list and current role names; the NEW profile page loads the same Nest employee DTO and role assignments. OnPost maps the FIO with the same literal-space 1/2/3-part split, updates birthday, job, profile phone, email, optional password and non-empty role selection, optionally uploads an avatar, then redirects to the employee index. NEW save now returns to /employees and empty work-phone values preserve the old profile phone rather than clearing it. The NEW screen also exposes Department, employment dates and personal Identity phone as added fields.",
      permissionsTenantFilters:
        "Both legacy GET and update operations require EmployeeProfileManagement.Get/Edit through their application-service calls; Nest detail, roles, password and update routes use the same permission set. Employee updates are host-only in both the directory page flow and Nest service, and identity/profile lookups are scoped to active host employee accounts.",
      databaseFilesEventsSideEffects:
        "The old update changes EmployeeProfile name, job, birthday, non-empty phone/email, resets the Identity password when supplied, replaces roles only when the submitted role list is non-empty, and updates the avatar after profile persistence when an image is supplied. Nest transaction updates these fields, stores legacy password encryption metadata, revokes sessions on password change, and queues replaced avatar blobs for cleanup; empty role/phone values retain legacy no-change behavior. Additional NEW fields update extra properties/Identity phone.",
      verification:
        "PostgreSQL integration verifies the employee create/get/update/password/role/avatar route family and now asserts an empty work phone does not erase the existing legacy phone. Frontend typecheck/ESLint cover the profile form. Exact Figma geometry/state comparison and an authenticated browser walkthrough remain open; the caller rows remain partial.",
    },
  ]),
  [
    "KV.Server/src/KV.Server.Application/Extensions/DateTimeExtensions.cs#MonthRangeTo",
    {
      auditStatus: "partial",
      parityEvidence:
        "MonthRangeTo yields while from < to, includes the starting month and excludes the ending value. Its only in-repository caller is CrudCustomerAppService.GetStatisticsAsync, which fixes the range to 2023-01-01 through DateTime.Now. Nest builds the same inclusive month sequence from January 2023 through the current local month, then returns months newest first.",
      permissionsTenantFilters:
        "The helper has no independent authorization or tenant behavior. The caller requires CustomerManagement.Get; it filters aggregates by the supplied TenantId after disabling IMultiTenant, and does not require a TenantProfile row.",
      databaseFilesEventsSideEffects:
        "The helper has no side effects. Its statistics caller reads monthly contract aggregates and reference catalogs only.",
      verification:
        "Disposable PostgreSQL integration checks the first month (January 2023), current local month as the final generated range endpoint before descending output, exact month count including both endpoints once, and January aggregate projections. Exact DateTime.Now/local-time behavior should still be confirmed under the original deployment timezone.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Application/Extensions/DateTimeExtensions.cs#RangeTo",
    {
      auditStatus: "not-applicable",
      parityEvidence:
        "Repository-wide source search finds no call sites for RangeTo; the method is not exposed as an application endpoint or used by a user-facing scenario. It yields while from < to and excludes the end value, but has no reachable behavior to port in the active application.",
      permissionsTenantFilters: "No authorization or tenant behavior; standalone helper only.",
      databaseFilesEventsSideEffects: "No side effects.",
      verification:
        "Repository-wide search across KV.Server/src, backend/src and frontend/src found only the method declaration and the call from RangeFrom. No external API or UI call site exists in this repository.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Application/Extensions/DateTimeExtensions.cs#RangeFrom",
    {
      auditStatus: "not-applicable",
      parityEvidence:
        "Repository-wide source search finds no call sites for RangeFrom; it only delegates to the unused RangeTo helper and is not exposed as an application endpoint or used by a user-facing scenario.",
      permissionsTenantFilters: "No authorization or tenant behavior; standalone helper only.",
      databaseFilesEventsSideEffects: "No side effects.",
      verification:
        "Repository-wide search across KV.Server/src, backend/src and frontend/src found only the method declaration. No external API or UI call site exists in this repository.",
    },
  ],
  ...[
    [
      "KV.Server/src/KV.Server.Application/Tickets/TicketFileAppService.cs#CopyToAsync",
      {
        auditStatus: "partial",
        parityEvidence: "ByteStreamContent.CopyToAsync streams the already-rendered PDF bytes to the HTTP response. The Nest route pipes the generated PDF stream directly, preserving binary response behavior without the ABP wrapper.",
        permissionsTenantFilters: "The containing PDF operation is guarded by TicketAttachments.Get and ticket visibility is enforced for the caller's tenant.",
        databaseFilesEventsSideEffects: "Copies response bytes only; no database, storage, event, or job mutation.",
        verification: "Disposable PostgreSQL integration checks the legacy PDF-file route returns HTTP 200, original file content type/name, and a %PDF- body; unit test confirms the original permission gate.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Application/Tickets/TicketFileAppService.cs#Dispose",
      {
        auditStatus: "not-applicable",
        parityEvidence: "The old custom stream wrapper's Dispose throws NotImplementedException. The target uses Node response-stream lifecycle instead of implementing IRemoteStreamContent; reproducing the throw would break successful downloads.",
        permissionsTenantFilters: "No independent endpoint or permission behavior.",
        databaseFilesEventsSideEffects: "No intended side effect; target stream closure is owned by the HTTP response pipeline.",
        verification: "Integration test consumes the PDF response body to completion without a disposal failure.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Application/Tickets/TicketFileAppService.cs#GetStream",
      {
        auditStatus: "partial",
        parityEvidence: "The old wrapper exposes a MemoryStream over rendered PDF bytes. The target produces the same file response through a Node PDF stream and preserves the uploaded file name and content type.",
        permissionsTenantFilters: "The containing PDF operation requires TicketAttachments.Get and respects caller ticket scope.",
        databaseFilesEventsSideEffects: "Read-only ticket/file metadata query plus streamed PDF response.",
        verification: "Disposable PostgreSQL integration verifies the response metadata and PDF signature; visual comparison with the old iTextSharp-rendered preview remains open.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Application/Tickets/TicketFileAppService.cs#GetPdfFileStreamAsync",
      {
        auditStatus: "partial",
        parityEvidence: "Both implementations authorize TicketAttachments.Get, load the ticket, render PDF bytes, and return them with the selected uploaded file's name/content type. The Nest shared details path now skips the unrelated SpecialistManagement.Get gate specifically for this legacy PDF scope; generated PDF layout still differs from the original Razor/iTextSharp output pending visual parity review.",
        permissionsTenantFilters: "Tenant ticket visibility is checked. The legacy endpoint does not separately require SpecialistManagement.Get; the target now matches that permission gate.",
        databaseFilesEventsSideEffects: "Reads ticket/history/profile and uploaded-file metadata; returns a PDF stream without mutating data.",
        verification: "Disposable PostgreSQL integration checks PDF signature, content type/name and tenant scope; backend unit test verifies a host staff principal with TicketAttachments.Get reaches the details query without SpecialistManagement.Get.",
      },
    ],
    [
      "KV.Server/src/KV.Server.HttpApi/Controllers/ContentFileController.cs#GetAvatarImage",
      {
        auditStatus: "partial",
        parityEvidence: "The old authenticated GET /avatar/image accepts fileId, reads the current tenant's public-avatar blob and emits image/jpeg. The Next compatibility route proxies the authenticated Nest assets/public/:fileId endpoint, which uses the same tenant storage key and MIME type.",
        permissionsTenantFilters: "Authentication required; storage key uses the current tenant or host scope exactly as the old S3 blob-name calculator.",
        databaseFilesEventsSideEffects: "Read-only S3 object stream; no database mutation.",
        verification: "Proxy unit tests verify route, authorization forwarding, MIME and binary body; authenticated PostgreSQL/S3 integration covers avatar uploads and public reads. Missing-blob HTTP parity against live S3 remains open.",
      },
    ],
    [
      "KV.Server/src/KV.Server.HttpApi/Controllers/ContentFileController.cs#GetPublicAvatarImage",
      {
        auditStatus: "partial",
        parityEvidence: "The old authenticated GET /publicavatar/image resolves EmployeeProfile by responsibleId through the Get permission-checked employee service, then reads its avatar from current-tenant storage and emits image/jpeg. The Nest compatibility endpoint resolves the same profile ID, requires EmployeeProfileManagement.Get, and reads the matching tenant object key.",
        permissionsTenantFilters: "Authentication and EmployeeProfileManagement.Get are required; the identity/profile lookup and object key use the authenticated tenant scope.",
        databaseFilesEventsSideEffects: "Read-only employee-profile and S3 reads.",
        verification: "Proxy unit tests verify route/MIME/body; disposable PostgreSQL/S3 integration verifies authorized success and a user without EmployeeProfileManagement.Get receives 403. Cross-tenant probing and missing-blob responses remain to verify.",
      },
    ],
    [
      "KV.Server/src/KV.Server.HttpApi/Controllers/ContentFileController.cs#GetStoryFileContentAsync",
      {
        auditStatus: "partial",
        parityEvidence: "The old authenticated GET /api/content/stories/{id} clears CurrentTenant, reads the STORIES blob using the raw ID, and returns image/jpeg. The Nest route reads the host-scoped stories S3 key and forces image/jpeg through the compatibility proxy.",
        permissionsTenantFilters: "Authentication required; blob access explicitly uses host storage, independent of the authenticated user's tenant.",
        databaseFilesEventsSideEffects: "Read-only S3 object stream; no database mutation.",
        verification: "Compatibility proxy tests verify authenticated path, forced MIME and binary body; Nest PostgreSQL/S3 integration verifies upload and download by story ID. Legacy bucket data migration and live S3 access remain open.",
      },
    ],
  ].map(([source, audit]) => [source, audit]),
  ...[
    [
      "KV.Server/src/KV.Server.Migration/CustomerAvatar/Avatar.cs#UploadTicketHistoryAttachmentAsync",
      {
        auditStatus: "not-applicable",
        parityEvidence: "This helper only performs an HTTP GET and reads the response stream; the repository contains no callsite, while all commented-out attachment/blob writes are inactive.",
        permissionsTenantFilters: "No reachable migration workflow or authorization behavior.",
        databaseFilesEventsSideEffects: "The active method performs no database insert or blob write.",
        verification: "Repository-wide callsite search finds only this declaration; actual ticket-history attachment migration is implemented in the dedicated SQL Server/PostgreSQL CLI phase.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Extensions/ContractStatusExtensions.cs#SetId",
      {
        auditStatus: "partial",
        parityEvidence: "The legacy phase assigns generated IDs to draft/complete/in-progress status rows and a fixed ID to the in-progress row, then reuses that ID for the translated legacy status. TypeScript contract-status migration preserves the same fixed progress ID and imported status codes/titles.",
        permissionsTenantFilters: "Offline migration; contract statuses are global reference data.",
        databaseFilesEventsSideEffects: "Inserts or reuses reference rows only.",
        verification: "Unit and PostgreSQL integration tests verify the fixed progress ID, codes, titles, dry-run, and rerun behavior; live legacy database execution remains open.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/MigrationHostedService.cs#StartAsync",
      {
        auditStatus: "partial",
        parityEvidence: "The old hosted service initializes the ABP application and immediately runs the full migration during host startup. The new operator CLI exposes the same ordered phases through `import-legacy --phase=all --execute`; invocation is explicit and phase-rerunnable.",
        permissionsTenantFilters: "Operator-only command; requires SQL Server and PostgreSQL credentials and explicit execute confirmation.",
        databaseFilesEventsSideEffects: "Runs the full sequence of legacy data reads and PostgreSQL writes; background job execution is not started.",
        verification: "CLI unit tests verify all-phase order and execute guard; disposable PostgreSQL integration verifies each phase and rerun. Live legacy SQL Server connection and production-volume run are unverified.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/MigrationHostedService.cs#StopAsync",
      {
        auditStatus: "partial",
        parityEvidence: "The old service shuts down the ABP application on host stop. The new CLI closes the SQL Server pool and PostgreSQL client in command finalization, but does not reproduce ABP lifecycle hooks.",
        permissionsTenantFilters: "Operator process lifecycle only.",
        databaseFilesEventsSideEffects: "Releases database connections; no application rows or files are changed by shutdown itself.",
        verification: "CLI tests cover command completion/error cleanup at the process boundary; ABP-specific shutdown hooks have no target equivalent and need operational smoke verification.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/MigrationModule.cs#OnApplicationInitializationAsync",
      {
        auditStatus: "partial",
        parityEvidence: "The ABP module logs MySettingName and host environment during initialization. The new CLI loads environment-based configuration and reports phase outcomes, but does not reproduce this informational startup log verbatim.",
        permissionsTenantFilters: "Operator runtime diagnostics only.",
        databaseFilesEventsSideEffects: "No database mutation, event, file, or job side effect.",
        verification: "CLI phase and configuration tests verify required connection setup; exact legacy diagnostic logging has no user-facing behavior and is not mirrored.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Program.cs#Main",
      {
        auditStatus: "partial",
        parityEvidence: "The C# entry point configures user secrets, optional appsettings.secrets.json, SQL Server, PostgreSQL/ABP modules, file/console logging and disabled background-job execution, then starts the hosted migration. The TypeScript CLI reads environment configuration, connects to both stores, disables job processing by not hosting the app, and requires explicit phase/execute arguments.",
        permissionsTenantFilters: "Trusted operator process; credentials are supplied through environment/secret configuration and are never exposed in web routes.",
        databaseFilesEventsSideEffects: "Drives the migration phase sequence and shuts down both database clients. The target uses explicit execution and rerunnable phases.",
        verification: "CLI tests cover configuration guards, phase selection/order and execute confirmation; full parity still requires running against a representative live legacy SQL Server and operational deployment config.",
      },
    ],
  ].map(([source, audit]) => [source, audit]),
  ...[
    [
      "KV.Server/src/KV.Server.Migration/Extensions/ContractExtensions.cs#SetCreationTime",
      {
        auditStatus: "partial",
        parityEvidence:
          "The old contract migration sets CreationTime to ContractCreated, falling back to ContractStart. The TypeScript contract mapper passes the same selected value to the PostgreSQL INSERT.",
        permissionsTenantFilters: "Offline migration; tenant is resolved from the legacy vendor profile and written explicitly.",
        databaseFilesEventsSideEffects: "Persists the contract creation timestamp only; no events or jobs are emitted.",
        verification: "Contract migration unit tests assert the legacy timestamp/fallback and PostgreSQL migration integration checks the persisted contract row.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Extensions/ContractExtensions.cs#SetCreatorId",
      {
        auditStatus: "not-applicable",
        parityEvidence: "The legacy migration declares this reflection helper but never calls it; a nearby TODO explicitly says the old creator cannot be determined from the source company relation.",
        permissionsTenantFilters: "Offline migration; no reachable helper behavior.",
        databaseFilesEventsSideEffects: "No field is written by this unused helper.",
        verification: "Repository-wide callsite search finds only the declaration; contract migration INSERT omits CreatorId, matching the old workflow.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Extensions/CustomerUserProfileExtensions.cs#SetCreationTime",
      {
        auditStatus: "partial",
        parityEvidence: "The legacy profile migration copies the source user Created timestamp (or the just-created identity CreationTime for new tenant contacts). TypeScript customer-profile and tenant phases carry those source/fallback timestamps into profile INSERTs.",
        permissionsTenantFilters: "Offline migration; profile TenantId is explicitly resolved and persisted.",
        databaseFilesEventsSideEffects: "Writes profile audit timestamp only; no domain events or background jobs.",
        verification: "Unit and disposable PostgreSQL integration tests assert imported profile creation timestamps.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Extensions/CustomerUserProfileExtensions.cs#SetLastModificationTime",
      {
        auditStatus: "partial",
        parityEvidence:
          "The legacy profile migration copies the source user Updated timestamp. The TypeScript profile mappings preserve Updated and insert it as LastModificationTime, including null.",
        permissionsTenantFilters: "Offline migration; profile TenantId is explicitly resolved and persisted.",
        databaseFilesEventsSideEffects: "Writes profile audit timestamp only; no domain events or background jobs.",
        verification: "Unit tests assert timestamp/null mapping and PostgreSQL integration checks persisted profile audit columns.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Extensions/IdentityUserExtensions.cs#SetPasswordHash",
      {
        auditStatus: "partial",
        parityEvidence: "The old importer copies an existing Identity password hash from the linked profile user, with an AspNetUsers fallback for tenant directors. TypeScript tenant/customer profile phases preserve and insert the same legacy hash without re-hashing it.",
        permissionsTenantFilters: "Offline migration; identities are inserted with the resolved tenant ID.",
        databaseFilesEventsSideEffects: "Writes Identity PasswordHash directly; no password reset email or notification is generated.",
        verification: "Unit tests assert the hash is passed through unchanged; Identity hasher tests confirm imported .NET hashes remain verifiable.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Extensions/TicketHistoryExtensions.cs#SetCreationTime",
      {
        auditStatus: "partial",
        parityEvidence: "The old history importer copies HDTicketHistory.Created to TicketHistory.CreationTime. TypeScript maps row.Created unchanged and persists it.",
        permissionsTenantFilters: "Offline migration; history is inserted in the selected author's tenant context, represented by explicit CreatorId and ticket relation in the new schema.",
        databaseFilesEventsSideEffects: "Writes history row only; no notification or background job is emitted.",
        verification: "History unit tests assert exact Created values and PostgreSQL integration verifies the stored timestamp.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Extensions/TicketHistoryExtensions.cs#SetLastModificationTime",
      {
        auditStatus: "not-applicable",
        parityEvidence: "The helper is not called by the legacy workflow; migrated history rows use only the source Created timestamp.",
        permissionsTenantFilters: "Offline migration; unused helper has no tenant behavior.",
        databaseFilesEventsSideEffects: "No reachable LastModificationTime write for imported history.",
        verification: "Repository-wide callsite search finds only the helper declaration; source and target history INSERTs omit LastModificationTime.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Extensions/TicketHistoryExtensions.cs#SetCreatorId",
      {
        auditStatus: "not-applicable",
        parityEvidence: "The helper is not called; the legacy constructor receives the author ID directly and the TypeScript importer maps that same author ID into CreatorId.",
        permissionsTenantFilters: "Offline migration; no independent helper behavior.",
        databaseFilesEventsSideEffects: "No separate creator mutation beyond the constructor/INSERT mapping.",
        verification: "Repository-wide callsite search finds no call; history unit and PostgreSQL integration verify author identity on inserted rows.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Extensions/TicketStatusExtensions.cs#SetId",
      {
        auditStatus: "partial",
        parityEvidence: "The old reference-data phase assigns the legacy fixed status ID. The TypeScript ticket-status phase preserves the source ID mapping and the special source row 1 ID.",
        permissionsTenantFilters: "Offline migration; global reference data is imported without tenant filtering.",
        databaseFilesEventsSideEffects: "Inserts reference rows only; no event or notification side effects.",
        verification: "Unit and disposable PostgreSQL integration tests check IDs, projected status fields, dry-run, and rerun skip behavior.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Extensions/TicketTypeExtensions.cs#SetId",
      {
        auditStatus: "partial",
        parityEvidence: "The old migration imports the fixed New ticket type ID; TypeScript uses the same fixed ID and skips an existing reference row.",
        permissionsTenantFilters: "Offline migration; global reference data is imported without tenant filtering.",
        databaseFilesEventsSideEffects: "Inserts a reference row only.",
        verification: "Ticket type unit and PostgreSQL integration tests verify the fixed ID and idempotent rerun.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Extensions/UploadedFileExtensions.cs#SetCreationTime",
      {
        auditStatus: "partial",
        parityEvidence: "The old file metadata importer copies MediaFile.Created to UploadedFile.CreationTime. The TypeScript mapper persists the same source timestamp.",
        permissionsTenantFilters: "Offline migration; file author lookup runs across tenants, then author ID is persisted explicitly.",
        databaseFilesEventsSideEffects: "Imports file metadata only; the old workflow does not copy object bytes and the new phase matches that scope.",
        verification: "Unit tests assert exact file metadata and disposable PostgreSQL integration checks the stored Created timestamp.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Extensions/UploadedFileExtensions.cs#SetCreatorId",
      {
        auditStatus: "partial",
        parityEvidence: "The old file importer resolves the first identity user matching author username/email and sets CreatorId. TypeScript maps the author ID explicitly; duplicate username lookup now preserves FirstOrDefault behavior.",
        permissionsTenantFilters: "Offline migration; identity lookup is global across tenants.",
        databaseFilesEventsSideEffects: "Persists UploadedFiles.CreatorId only; no file object or notification side effects.",
        verification: "Unit tests assert creator mapping, including duplicate username ordering; PostgreSQL integration checks persisted author ID.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Helpers/UtilsMigration.cs#MediaFileSplitDisplayName",
      {
        auditStatus: "partial",
        parityEvidence: "Both implementations split on the exact Russian delimiter ' от ', concatenate all pieces before the last without reinserting the delimiter, and preserve the original name if the delimiter is absent. The Created parameter is unused in the old helper and likewise not needed by the TypeScript mapper.",
        permissionsTenantFilters: "Pure offline migration helper; no tenant or permission behavior.",
        databaseFilesEventsSideEffects: "Computes OriginalFileName before inserting file metadata.",
        verification: "Unit tests cover no delimiter, one delimiter, multiple delimiters, and null input; PostgreSQL integration checks the persisted fallback name.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Helpers/UtilsMigration.cs#HdProfileFixFirstLastMiddleName",
      {
        auditStatus: "not-applicable",
        parityEvidence: "The helper has no callsites in the old importer; name normalization is performed by direct GetFioByFullName calls instead.",
        permissionsTenantFilters: "Pure helper with no reachable workflow.",
        databaseFilesEventsSideEffects: "No reachable side effect.",
        verification: "Repository-wide callsite search finds only the declaration.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Helpers/UtilsMigration.cs#GetNullIfNullOrWhiteSpace",
      {
        auditStatus: "partial",
        parityEvidence: "The helper returns null for null/whitespace and otherwise preserves the original string. TypeScript migration mappings use trim-based blank checks and retain nonblank values unchanged in customer profile and tenant identity fields.",
        permissionsTenantFilters: "Pure offline migration helper; no tenant or permission behavior.",
        databaseFilesEventsSideEffects: "Normalizes nullable identity/profile text before insert.",
        verification: "Migration unit tests cover blank and nonblank values in both tenant and customer profile paths; Unicode whitespace edge parity is not exhaustively proven.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Migration/Helpers/UtilsMigration.cs#GetFioByFullName",
      {
        auditStatus: "partial",
        parityEvidence: "TypeScript parseLegacyFullName applies whitespace collapse, inserts a space after periods, requires exactly three tokens, and returns surname/first/middle in the same order. Callers that catch parsing failures fall back to original split fields.",
        permissionsTenantFilters: "Pure offline migration helper; no tenant or permission behavior.",
        databaseFilesEventsSideEffects: "Maps director and customer Identity/profile names before inserts.",
        verification: "Unit tests cover one/two/three/four-token names, punctuation, and whitespace normalization; exceptional malformed-input behavior is verified through the guarded caller fallback.",
      },
    ],
  ].map(([source, audit]) => [source, audit]),
  ...[
    [
      "SetCreationTime",
      {
        auditStatus: "partial",
        parityEvidence:
          "The migration setter assigns the legacy HDTicket.Created value directly to Ticket.CreationTime. The TypeScript ticket migration carries LegacyTicketRow.Created unchanged into MigratedTicket.creationTime and inserts it into PostgreSQL.",
        permissionsTenantFilters:
          "This is offline migration tooling, not a user API. The old migration inserts under the resolved author's TenantId; Nest writes that TenantId explicitly from the first legacy username match.",
        databaseFilesEventsSideEffects:
          "Sets only Tickets.CreationTime during import; no events or notifications are generated by the migration.",
        verification:
          "Unit tests compare the imported Created timestamp exactly; PostgreSQL integration checks the migrated timestamp from the persisted ticket row. Duplicate author lookup behavior is covered against FirstOrDefault ordering.",
      },
    ],
    [
      "SetLastModificationTime",
      {
        auditStatus: "partial",
        parityEvidence:
          "The migration setter assigns HDTicket.Updated directly to Ticket.LastModificationTime. The TypeScript ticket migration preserves row.Updated and passes it through the INSERT parameter without substitution.",
        permissionsTenantFilters:
          "Offline migration only. TenantId is resolved from the selected author as in the old ambient CurrentTenant.Change scope.",
        databaseFilesEventsSideEffects:
          "Sets only Tickets.LastModificationTime; no events, notifications, or background jobs are emitted.",
        verification:
          "Unit tests assert the exact Updated timestamp in MigratedTicket and PostgreSQL integration asserts the stored value. Re-import behavior for existing IDs is covered by rerun-skip tests.",
      },
    ],
    [
      "SetDueDate",
      {
        auditStatus: "partial",
        parityEvidence:
          "The legacy reflection setter writes HDTicket.DueDate directly despite the entity's non-public setter. The TypeScript migration carries row.DueDate into MigratedTicket.dueDate and inserts it into Tickets.DueDate unchanged.",
        permissionsTenantFilters:
          "Offline migration only. The date is stored on the ticket in the TenantId scope resolved from its source author.",
        databaseFilesEventsSideEffects:
          "Sets only Tickets.DueDate; no SLA recalculation, events, or notifications occur during this migration phase.",
        verification:
          "Unit tests assert exact date preservation; disposable PostgreSQL integration checks the persisted due date. Null and SQL minimum-date provider edge cases remain source-data dependent.",
      },
    ],
    [
      "SetTenantId",
      {
        auditStatus: "not-applicable",
        parityEvidence:
          "No call site uses this reflection helper in the old migration. MigrateTicketAsync instead scopes repository insertion with CurrentTenant.Change(author?.TenantId). The new importer writes the resolved author's TenantId explicitly, so there is no independent SetTenantId helper behavior to port.",
        permissionsTenantFilters:
          "Offline migration only; effective tenant context is applied at ticket insertion.",
        databaseFilesEventsSideEffects:
          "Unused helper has no side effect in the reachable source workflow.",
        verification:
          "Repository-wide source search finds only this declaration; ticket import tests verify author tenant assignment and null fallback.",
      },
    ],
    [
      "SetAttachmentsCount",
      {
        auditStatus: "partial",
        parityEvidence:
          "The old attachment phase increments Ticket.AttachmentsCount exactly once before linking each previously missing TicketAttachment. Nest imports tickets with count zero, then transactionally increments the counter and inserts each missing attachment; reruns skip existing composite links.",
        permissionsTenantFilters:
          "Offline migration only. Ticket lookup disables tenant filtering to resolve source attachment ticket IDs globally.",
        databaseFilesEventsSideEffects:
          "Each successful migrated attachment updates Tickets.AttachmentsCount and inserts TicketAttachments in one transaction. Re-running does not double-increment existing links.",
        verification:
          "Disposable PostgreSQL integration asserts attachment count increases once for a new link and remains unchanged on rerun; unit tests cover composite-key skips and dry-run behavior. Concurrent migration runs are not supported or verified.",
      },
    ],
  ].map(([method, audit]) => [
    `KV.Server/src/KV.Server.Migration/Extensions/TicketExtensions.cs#${method}`,
    audit,
  ]),
  [
    "KV.Server/src/KV.Server.Application/Regions/RegionsAppService.cs#GetListAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The legacy GetListAsync returns every Region mapped to RegionDto { Id, Name, Code } with no explicit sorting or paging. Nest GET /catalogs/regions returns all rows and now projects the same three fields; the customer editor and live directory consume this catalog. The Nest response adds totalCount and deterministic name/ID ordering for the new UI.",
      permissionsTenantFilters:
        "The C# service declares no method-level permission and does not apply tenant filtering. The Nest catalog requires CustomerManagement.Get; whether the ABP-generated endpoint imposed the same grant by convention is not established, so this is a possible stricter authorization boundary pending original runtime/API metadata verification.",
      databaseFilesEventsSideEffects:
        "Read-only query of public Regions; no tenant predicate, mutation, file operation, event, notification or job.",
      verification:
        "Disposable PostgreSQL integration inserts a region with a non-null Code, calls GET /catalogs/regions, and asserts exact Id/Name/Code projection. Existing integration also verifies the editor catalog returns the inserted row. Permission parity and source ordering remain open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Customers/Details.cshtml.cs#OnGetAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The Razor handler assembles CustomerDto, responsible-manager name, region display name, all ticket status choices, current responsible manager IDs, ServicePackagesData, default search models, and customer statistics. The new detail screen fetches the organization, regional/service catalogs, and monthly statistics through Nest and displays customer summary plus tickets/users/contracts/events tabs. NEW Figma node 398:13640 confirms the users table columns are status, full name, job, activity direction, and actualization; the UI now presents those columns in that order. `IsActive`, composed name, `JobPost`, and `CreationTime` have source-backed values. The Figma-specific activity direction has no corresponding field in the old CustomerUserProfileDto or list handler; `TenantProfileDisplayName` is the customer name and is not substituted. Figma comment 1975579298 and modal 419:16303 specify a five-star user rating with comment. The new implementation stores one rating per reviewer/profile, shows the mean in the profile header, allows authorized operators to revise their entry, and keeps ticket ratings separate. This is an inferred Figma extension because the old server has no profile-rating contract. Other employee and contract filter states, full browser layout parity and product confirmation of inferred rating aggregation remain open.",
      permissionsTenantFilters:
        "The page requires an authenticated principal; the customer and statistics service calls require CustomerManagement.Get. Nest detail/catalog/statistics routes enforce the corresponding CustomerManagement.Get grant and keep each caller's legacy tenant behavior.",
      databaseFilesEventsSideEffects:
        "Read-only composition from TenantProfiles, Regions, ticket statuses, packages and monthly aggregate tables; no writes, files, notifications or jobs.",
      verification:
        "PostgreSQL integration separately verifies customer detail projection, region catalog, statistics aggregates/zero-fill, and ticket tabs. Browser comparison of all detail tabs and current Figma visual parity remain open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Customers/Details.cshtml.cs#OnPostAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The handler removes the previous manager's 'Ответственный менеджер' role only when no other company remains assigned, ensures the new manager has the role, then changes TenantProfile.ResponsibleManagerId. The current customer editor has a responsible-manager selector and Nest synchronizes the role and company link transactionally. The old handler performed separate Identity and customer service calls in sequence; direct POST compatibility and failure-between-steps behavior are not reproduced by the editor command.",
      permissionsTenantFilters:
        "The Razor page requires authentication. The underlying role operations require Identity role management grants and UpdateResponsibleManagerByTenantIdAsync requires CustomerManagement.Edit; Nest customer editor requires the corresponding edit grant and host scope.",
      databaseFilesEventsSideEffects:
        "Updates Identity role links and TenantProfiles.ResponsibleManagerId; no files, notifications or worker jobs. Legacy step ordering is non-atomic, while Nest editor uses one SQL transaction.",
      verification:
        "Disposable PostgreSQL integration checks role grant/removal when changing a customer responsible manager and verifies the assigned profile. Failure injection at each legacy step and direct Razor-handler route parity remain open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Customers/Details.cshtml.cs#OnGetExcelTableStatisticsAsync",
    excelReportsAudit,
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Customers/Details.cshtml.cs#OnGetExcelTableCustomerAsync",
    customerUserProfileExcelAudit,
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Customers/Details.cshtml.cs#OnGetExcelTableContractAsync",
    excelReportsAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Bk/Articles/ArticlesAppService.cs#GetArticleListAsync",
    bkContentAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Bk/News/NewsAppService.cs#GetNewsListAsync",
    bkContentAudit,
  ],
  ...[
    "base",
    "CreateAsync",
    "GetAsync",
    "GetListAsync",
    "DeleteAsync",
    "UpdateAsync",
    "ToListAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.Application/Template/CrudAnswerTemplateService.cs#${method}`,
    answerTemplateAudit,
  ]),
  ...[
    [
      "KV.Server/src/KV.Server.Web/Pages/AnswerTemplates/Index.cshtml.cs",
      "OnGet",
    ],
    [
      "KV.Server/src/KV.Server.Web/Pages/AnswerTemplates/CreateModal.cshtml.cs",
      "OnPostAsync",
    ],
    [
      "KV.Server/src/KV.Server.Web/Pages/AnswerTemplates/EditModal.cshtml.cs",
      "OnGetAsync",
    ],
    [
      "KV.Server/src/KV.Server.Web/Pages/AnswerTemplates/EditModal.cshtml.cs",
      "OnPostAsync",
    ],
  ].map(([source, method]) => [`${source}#${method}`, answerTemplatePageAudit]),
  ...[
    [
      "KV.Server/src/KV.Server.Application/BlobStorage/DefaultS3BlobNameCalculator.cs",
      "Calculate",
    ],
    [
      "KV.Server/src/KV.Server.Application/BlobStorage/DefaultS3ClientFactory.cs",
      "GetS3Client",
    ],
    [
      "KV.Server/src/KV.Server.Application/BlobStorage/S3BlobNamingNormalizer.cs",
      "NormalizeContainerName",
    ],
    [
      "KV.Server/src/KV.Server.Application/BlobStorage/S3BlobNamingNormalizer.cs",
      "NormalizeBlobName",
    ],
    [
      "KV.Server/src/KV.Server.Application/BlobStorage/S3CompatibleBlobContainerConfigurationExtensions.cs",
      "GetS3Configuration",
    ],
    [
      "KV.Server/src/KV.Server.Application/BlobStorage/S3CompatibleBlobContainerConfigurationExtensions.cs",
      "UseS3Storage",
    ],
    [
      "KV.Server/src/KV.Server.Application/BlobStorage/S3CompatibleBlobProvider.cs",
      "DeleteAsync",
    ],
    [
      "KV.Server/src/KV.Server.Application/BlobStorage/S3CompatibleBlobProvider.cs",
      "ExistsAsync",
    ],
    [
      "KV.Server/src/KV.Server.Application/BlobStorage/S3CompatibleBlobProvider.cs",
      "GetOrNullAsync",
    ],
    [
      "KV.Server/src/KV.Server.Application/BlobStorage/S3CompatibleBlobProvider.cs",
      "SaveAsync",
    ],
  ].map(([source, method]) => [`${source}#${method}`, s3StorageAudit]),
  ...[
    "GetTicketStatusByCreatorIdAndTenantAsync",
    "GetMyTicketStatusByResponsibleIdAsync",
    "GetTicketFavoriteInfoAsync",
    "GetCountTicketByTicketStatusAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.Application/Tickets/TicketStatusAppService.cs#${method}`,
    ticketStatusCountsAudit,
  ]),
  ...[
    "CreateAsync",
    "GetAsync",
    "GetListAsync",
    "DeleteAsync",
    "UpdateAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.Application/Tickets/CrudTicketSectionAppService.cs#${method}`,
    ticketSectionCrudAudit,
  ]),
  ...[
    "SetTenant",
    "UpdateStatus",
    "SetDeadLine",
    "AddAttachment",
    "RemoveAttachment",
    "AssignResponsible",
    "SetRating",
    "UpdateTicketType",
    "UpdateTicketSection",
    "SetDescription",
    "SetDueDate",
  ].map((method) => [
    `KV.Server/src/KV.Server.Domain/Tickets/Ticket.cs#${method}`,
    method === "RemoveAttachment"
      ? {
          ...ticketEntityMutationAudit,
          parityEvidence:
            "Ticket.RemoveAttachment removes a navigation item and resets AttachmentsCount from the remaining collection, but source search found no application-service, HTTP or page caller. No user-visible remove flow was found, so Nest has no standalone counterpart and this helper is documented as unreachable rather than exposed as a new API.",
          databaseFilesEventsSideEffects:
            "The entity helper changes only its in-memory TicketAttachments collection and AttachmentsCount. No active source caller persists or exposes this behavior; active attachment deletion parity is audited separately in TicketFileAppService.",
          verification:
            "C# callsite search found no application-service or page invocation. Active attachment upload/download/delete flows have separate integration coverage; no direct test can be attributed to this unused entity helper.",
        }
      : method === "SetDueDate"
        ? {
            ...ticketEntityMutationAudit,
            parityEvidence:
              "Ticket.SetDueDate assigns DueDate directly, but source callsite search found no application-service or page use. Active deadline paths call SetDeadLine instead; no separate Nest route is required for this unreachable setter.",
            verification:
              "C# callsite search found no application-service or page invocation. Active SetDeadLine-equivalent paths are covered by legacy weekend/holiday deadline tests; no direct test is attributed to SetDueDate.",
          }
        : ticketEntityMutationAudit,
  ]),
  ...[
    "OnGetAsync",
    "OnGetExcelTableAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.Web/Pages/Tickets/Index.cshtml.cs#${method}`,
    ticketIndexPageAudit,
  ]),
  [
    "KV.Server/src/KV.Server.Application/Tickets/CrudTicketSectionAppService.cs#GetListTicketSectionsAsync",
    {
      ...ticketSectionCrudAudit,
      permissionsTenantFilters:
        "No explicit method grant. The method unconditionally disables IMultiTenant and returns all sections globally; TicketSection itself has no tenant ID. Nest GET /ticket-sections provides the equivalent authenticated raw list.",
      databaseFilesEventsSideEffects:
        "Reads all rows from TicketSections without paging or explicit ordering; no writes, files or side effects.",
      verification:
        "Disposable PostgreSQL integration checks GET /ticket-sections returns a raw array containing the newly created section. Figma and exact legacy proxy route compatibility remain open.",
    },
  ],
  ...[
    "GetListAsync",
    "GetCountNotificationAsync",
    "GetNotificationCategoriesListAsync",
    "GetNotificationStatusInfosListAsync",
    "SendNotificationAsync",
    "GetFindNotificationCategoryByContainsLowerCaseNameAsync",
    "GetAsync",
    "MakeReadNotificationAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.Application/Inbox/NotificationAppService.cs#${method}`,
    notificationAudit,
  ]),
  ...[
    "GetPopularByTicketTagAsync",
    "CreateTagAsync",
    "DeleteTagInTicketAsync",
    "InsertTagInTicketAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.Application/Tags/TagsAppService.cs#${method}`,
    ticketTagsAudit,
  ]),
  ...[
    "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#GetTicketsListAsync",
    "KV.Server/src/KV.Server.Application/Tickets/TicketsPublicAppService.cs#GetTicketsListAsync",
  ].map((source) => [source, ticketListAudit]),
  ...[
    "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#GetTicketDetailsAsync",
    "KV.Server/src/KV.Server.Application/Tickets/TicketsPublicAppService.cs#GetTicketDetailsAsync",
  ].map((source) => [source, ticketDetailsAudit]),
  [
    "KV.Server/src/KV.Server.Migration/KvMigrationService.cs#MigrateAsync",
    legacyMigrationAudit,
  ],
  ...[
    [
      "KV.Server/src/KV.Server.Application/Contracts/ContractsAppService.cs",
      [
        "GetContractListByTenantIdAsync",
        "GetContractAsync",
        "GetServicePackagesByContractIdAsync",
        "GetCountContractsByTenantIdAsync",
        "GetListContractByTenantIdAsync",
        "GetListActiveServicePackagesByTenantIdAsync",
        "GetListNotActiveServicePackagesByTenantIdAsync",
        "GetContractByTicketIdAsync",
        "CreateContractServicePackageAsync",
        "GetFirstActiveContractAsync",
        "GetListActiveContractByTenantIdAsync",
        "GetListServicePackagesAsync",
      ],
    ],
    [
      "KV.Server/src/KV.Server.Application/Contracts/ContractsPublicAppService.cs",
      ["GetFirstActiveContractAsync", "GetListActiveContractByTenantIdAsync"],
    ],
    [
      "KV.Server/src/KV.Server.Application/Contracts/CrudContractService.cs",
      [
        "GetListAsync",
        "GetAsync",
        "UpdateAsync",
        "UpdateDetailsAsync",
        "UpdateMaxConstraintAsync",
        "DeleteAsync",
        "CreateAsync",
        "CreateTagByContractIdAsync",
        "GetTagListByContractIdAsync",
        "DeleteTagByIdAsync",
      ],
    ],
    [
      "KV.Server/src/KV.Server.Application/Contracts/CrudContractStatusService.cs",
      [
        "base",
        "CreateAsync",
        "GetByCodeAsync",
        "GetAsync",
        "GetListAsync",
        "DeleteAsync",
        "UpdateAsync",
        "GetContractStatusesListAsync",
        "GetContractStatusesByTenantIdAsync",
        "GetByIdAsync",
      ],
    ],
    [
      "KV.Server/src/KV.Server.Application/Contracts/CrudServicePackageService.cs",
      [
        "CreateAsync",
        "GetAsync",
        "GetListAsync",
        "DeleteAsync",
        "UpdateAsync",
        "ToListAsync",
        "GetListServicePacakageAsync",
        "GetListServicePackageByTenantIdAsync",
        "DeleteServicePackageByIdAsync",
      ],
    ],
    [
      "KV.Server/src/KV.Server.Application/Contracts/ConstraintAppService.cs",
      ["GetConstraintTypeBySettingContractIdAsync", "GetConstraintTypesAsync"],
    ],
    [
      "KV.Server/src/KV.Server.Web/Pages/Contracts/Index.cshtml.cs",
      ["OnGetAsync", "OnGetExcelTableAsync"],
    ],
    [
      "KV.Server/src/KV.Server.Web/Pages/Contracts/EditContractModal.cshtml.cs",
      ["OnGetAsync", "OnPostAsync"],
    ],
    [
      "KV.Server/src/KV.Server.Web/Pages/Customers/EditContract.cshtml.cs",
      ["OnGetAsync", "OnPostAsync"],
    ],
  ].flatMap(([source, methods]) =>
    methods.map((method) => [`${source}#${method}`, contractsAudit]),
  ),
  [
    "KV.Server/src/KV.Server.Application/Contracts/ContractsAppService.cs#GetContractListByTenantIdAsync",
    publicProfileContractsAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Posts/PostsAppService.cs#GetArticlesAsync",
    postsAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Posts/PostsAppService.cs#GetNewsAsync",
    postsAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs#FirstOrDefaultByTenantIdAsync",
    publicProfileOrganizationAudit,
  ],
  [
    "KV.Server/src/KV.Server.PublicWeb/Pages/Profile/Index.cshtml.cs#OnGetAsync",
    publicProfilePageAudit,
  ],
  ...[
    ["CreateEmployeeAsync", employeeProfileAudit],
    ["GetEmployeeByIdAsync", employeeProfileAudit],
    ["GetEmployeeByUserNameAsync", employeeProfileAudit],
    ["GetListAsync", employeeProfileAudit],
    ["GetRoleNamesByEmployeeIdAsync", employeeProfileAudit],
    ["UpdateEmployeeAsync", employeeProfileAudit],
    ["GetEmployeePasswordAsync", employeeProfileAudit],
    ["GetAllEmployeeAsync", employeeProfileAudit],
    ["GetActiveEmployeesListAsync", employeeProfileAudit],
    ["GetEmployeeByIdentityIdAsync", employeeProfileAudit],
    ["GetAvatarByEmployeeIdAsync", employeeAvatarAudit],
    ["UploadEmployeeAvatarAsync", employeeAvatarAudit],
  ].map(([method, audit]) => [
    `KV.Server/src/KV.Server.Application/Employees/EmployeeProfileAppService.cs#${method}`,
    audit,
  ]),
  ...["OnGetAsync", "OnPostAsync"].map((method) => [
    `KV.Server/src/KV.Server.Web/Pages/Employees/CreateEmployee.cshtml.cs#${method}`,
    employeeCreatePageAudit,
  ]),
  ...[
    [
      "GetListAsync",
      {
        auditStatus: "partial",
        parityEvidence:
          "GET /users implements the C# CustomerUserProfile directory projection, search by full name/job/organization, contract/block filters, responsible-manager filtering, total count, paging and supported sort fields. The screen now defaults to fullName asc, exposes legacy page sizes 10/25/50/75/100, advanced full-name/job/organization/actualization filters, and the My users manager filter. The source's SearchDirection is unused; Nest returns direction=null as the C# DTO does.",
        permissionsTenantFilters:
          "Both sides require UserManagement.Get. C# disables multi-tenancy and does not restrict host/tenant callers; Nest now applies the same cross-tenant query without a host-only check. Integration verifies that an authorized tenant actor sees another tenant's profile. SearchResponsibleManagerId resolves the manager by EmployeeProfiles.IdentityUserId, then filters TenantProfiles.ResponsibleManagerId by the EmployeeProfile.Id, matching C#.",
        databaseFilesEventsSideEffects:
          "Read-only join of CustomerUserProfiles, AbpUsers, TenantProfiles and Contracts. The active filter means any non-deleted contract, blocked means Identity IsActive=false, and any other non-empty value means no non-deleted contract, matching the ABP soft-delete-filtered query. Sorting direction remains a no-op as in C#; default order is CreationTime descending at API level, while both UIs may pass their own default.",
        verification:
          "PostgreSQL integration covers host directory creation/search by job and full name, valid/invalid actualization dates, blocked state, and responsible-manager filtering with a newly provisioned host employee. UI typecheck/lint and backend integration validate request wiring; Figma visual and all legacy search edge cases remain open.",
      },
    ],
    [
      "BlockUserAsync",
      {
        auditStatus: "partial",
        parityEvidence:
          "PUT /users/customer-profiles/:profileId/active with {active:false} resolves the CustomerUserProfile primary key to IdentityUserId, then updates the linked Identity user's IsActive value. This preserves the C# method's profile-ID input even when the profile and Identity IDs differ.",
        permissionsTenantFilters:
          "Both use UserManagement.Delete, a host-only grant. C# disables the multi-tenant filter; Nest applies host-only access and rejects missing/deleted linked identities.",
        databaseFilesEventsSideEffects:
          "Updates AbpUsers.IsActive and audit/concurrency fields plus CustomerUserProfiles.LastModificationTime/LastModifierId in one transaction, matching the two C# repository updates. This legacy route does not revoke sessions or write a security log, matching UsersAppService.BlockUserAsync.",
        verification:
          "PostgreSQL integration blocks through a deliberately divergent profile ID, asserts linked Identity IsActive=false, advances profile audit time, verifies the user appears in the matching actualization-day list, and confirms session rows are not revoked and no block log is written. Legacy-compatible UI action is wired through Nest; Figma state review remains open.",
      },
    ],
    [
      "UnBlockUserAsync",
      {
        auditStatus: "partial",
        parityEvidence:
          "PUT /users/customer-profiles/:profileId/active with {active:true} resolves CustomerUserProfile.Id to its linked IdentityUserId and reactivates the correct account, including when those IDs differ.",
        permissionsTenantFilters:
          "Both use UserManagement.Delete, which is host-only. The target rejects missing/deleted linked identities and enforces host access.",
        databaseFilesEventsSideEffects:
          "Updates Identity IsActive and CustomerUserProfile audit/concurrency fields in one transaction, matching the C# Identity and profile repository updates. This legacy route neither revokes sessions nor writes a security log.",
        verification:
          "PostgreSQL integration unblocks through a deliberately divergent profile ID and verifies both linked Identity activity and the profile audit timestamp. The combined block/unblock scenario confirms no security log is written. Figma visual review remains open.",
      },
    ],
    [
      "DeleteUserAsync",
      {
        auditStatus: "partial",
        parityEvidence:
          "DELETE /users/:profileId physically deletes only CustomerUserProfiles, retaining the linked Identity account, matching the C# repository delete for AuditedAggregateRoot<CustomerUserProfile> (not ISoftDelete). Missing profiles are a successful no-op as in C#. Target clears nullable organization/ticket/favorite references first to satisfy the PostgreSQL foreign keys.",
        permissionsTenantFilters:
          "C# has no method-level grant and disables the multi-tenant filter; Nest now has no method permission and applies the same cross-tenant lookup. The integration verifies deletion by an authenticated tenant actor without special grants.",
        databaseFilesEventsSideEffects:
          "Deletes the profile row only; AbpUsers remains active and existing Identity sessions are untouched, matching the legacy method's lack of Identity mutation. Nest clears restrictive nullable references before deleting the row.",
        verification:
          "PostgreSQL integration verifies the profile is gone while the linked AbpUsers row remains active and not soft-deleted, and missing-profile deletion returns success. Permission-boundary and Figma UI comparisons remain open.",
      },
    ],
    [
      "CreateUserByTenantIdAsync",
      {
        auditStatus: "partial",
        parityEvidence:
          "POST /users creates an Identity account and CustomerUserProfile with username, password, email, first/last/middle name, job, birthday and phone inputs. TenantId is nullable as in CreateUpdateUserDto. It first creates the Identity record in the actor's current tenant with the submitted email, then assigns the requested tenant (including null/host); the profile keeps legacy null email. Password is 1–32 chars, matching IdentityUserCreateDto and the actor's tenant Identity policy.",
        permissionsTenantFilters:
          "CreateUserByTenantIdAsync and its CreateUserModel page handler have no explicit UserManagement.Create authorization; the customer Details page requires authentication, and nested IdentityUserAppService.Create requires AbpIdentity.Users.Create. Nest now requires only AbpIdentity.Users.Create and permits an authenticated tenant actor. Integration verifies creation from one tenant into another.",
        databaseFilesEventsSideEffects:
          "Creates AbpUsers and CustomerUserProfiles atomically in Nest, with normalized email/login and target audit fields. Target initializes LockoutEnabled=false, assigns TenantId after the Identity row is created, does not assign a default role/grants or write a UserCreated security log. C# calls SaveChanges before profile insertion inside the application-service UOW; its transaction still covers both writes. The C# module selects only Tenant for distributed entity events, so it does not publish distributed Identity/profile entity events.",
        verification:
          "PostgreSQL integration covers host and tenant actor creation, including cross-tenant and host assignment, creator/audit fields, one-character password, stored Identity hash, directory projection, profile fields, required birthday, null profile email, Identity email, LockoutEnabled=false, full-name/job search, no default role, and no UserCreated security log. ABP event selector configuration was source-checked; exact timestamp ordering and Figma create-user states remain open.",
      },
    ],
    [
      "GetUserByIdAsync",
      {
        auditStatus: "partial",
        parityEvidence:
          "GET /users/:profileId reads by CustomerUserProfile.Id and returns the CustomerUserProfileDto fields from the AutoMapper profile, including profile email, TenantProfile.DisplayName, audit fields, and null INN/KPP/Site. Identity email is available separately as userEmail; a missing profile returns null, and the route does not assume profile ID equals IdentityUserId.",
        permissionsTenantFilters:
          "C# has no method-level grant and disables the multi-tenant filter; Nest now has no method permission and reads across tenants. The integration verifies tenant-context lookup of another tenant's profile.",
        databaseFilesEventsSideEffects:
          "Read-only join of CustomerUserProfiles to AbpUsers and TenantProfiles; avatar file ID is returned as metadata. No file bytes or mutation side effects.",
        verification:
          "PostgreSQL integration verifies profile detail, linked tenant display name, profile and Identity emails, legacy null fields, audit-field presence, linked account fields, and lookup when profile ID differs from Identity ID. Tenant-context lookup is also covered; Figma screen review remains open.",
      },
    ],
  ].map(([method, audit]) => [
    `KV.Server/src/KV.Server.Application/Users/UsersAppService.cs#${method}`,
    audit,
  ]),
  [
    "KV.Server/src/KV.Server.Application/Employees/CustomerUserProfilesAppService.cs#GetCustomerDateOfBirthdayUsersAsync",
    customerBirthdayAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Employees/CustomerUserProfilesAppService.cs#CreateWithIdentityUserAsync",
    customerUserCreateWithIdentityAudit,
  ],
  ...["OnGet", "OnPostAsync"].map((method) => [
    `KV.Server/src/KV.Server.Web/Pages/Customers/CreateEmployeeModal.cshtml.cs#${method}`,
    customerCreateEmployeePageAudit,
  ]),
  ...["OnGetAsync", "OnPostAsync", "Validate"].map((method) => [
    `KV.Server/src/KV.Server.Web/Pages/Customers/CreateCustomer.cshtml.cs#${method}`,
    customerMainCreatePageAudit,
  ]),
  ...["OnGet", "OnPostAsync"].map((method) => [
    `KV.Server/src/KV.Server.Web/Pages/Customers/CreateEventModal.cshtml.cs#${method}`,
    customerUserEventAudit,
  ]),
  ...["OnGet", "OnPostAsync", "Validate"].map((method) => [
    `KV.Server/src/KV.Server.Web/Pages/Customers/CreateCustomerModal.cshtml.cs#${method}`,
    customerCreateModalPageAudit,
  ]),
  [
    "KV.Server/src/KV.Server.Application/Employees/CustomerUserProfilesAppService.cs#CreateAsync",
    customerUserProfileCreateAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs#GetCustomerEventsAsync",
    customerEventsAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs#CreateAsync",
    customerCreateAudit,
  ],
  ...[
    "OnGetAsync",
    "OnPostAsync",
    "Validate",
  ].map((method) => [
    `KV.Server/src/KV.Server.Web/Pages/Customers/UpdateCustomer.cshtml.cs#${method}`,
    customerUpdatePageAudit,
  ]),
  [
    "KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs#DeleteAsync",
    customerDeleteAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs#GetCountResponsibleManagerByCustomerUserProfileIdAsync",
    customerManagerAssignmentCountAudit,
  ],
  ...["GetAsync", "UpdateAsync"].map((method) => [
    `KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs#${method}`,
    customerGenericCrudAudit,
  ]),
  [
    "KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs#CreateClientRoleAsync",
    customerClientRoleAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs#GetListAsync",
    customerGenericListAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs#GetListCustomersBySearchAsync",
    customerSearchListAudit,
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Customers/Index.cshtml.cs#OnGetAsync",
    customerDirectoryPageAudit,
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Customers/Index.cshtml.cs#OnGetExcelTableAsync",
    customerDirectoryExcelPageAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs#UpdateContactUserProfileAsync",
    customerContactAssignmentAudit,
  ],
  ...[
    "GetActiveCustomerServicePackagesAsync",
    "GetActiveServicePackagesByContractIdAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs#${method}`,
    customerActivePackagesAudit,
  ]),
  [
    "KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs#UpdateResponsibleManagerByTenantIdAsync",
    customerResponsibleManagerAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs#GetStatisticsAsync",
    customerStatisticsAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs#GetStatisticsConstraintByContractIdAsync",
    customerContractConstraintStatisticsAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs#GetContractsByCustomerIdAsync",
    customerContractsAudit,
  ],
  ...[
    [
      "KV.Server/src/KV.Server.Application/Stories/StoriesManagementAppService.cs",
      [
        "CreateStoryAsync",
        "UpdateStoryAsync",
        "CreateSlideAsync",
        "UpdateSlideAsync",
        "GetStoryAsync",
        "DeleteStoryAsync",
        "DeleteSlideAsync",
        "GetStoriesListAsync",
        "GetSlidesAsync",
        "GetSlidersListAsync",
        "UploadAsync",
        "GetListStoriesAsync",
        "GetSliderBySliderIdAsync",
        "GetDownloadAsync",
      ],
    ],
    [
      "KV.Server/src/KV.Server.Application/Stories/StoriesClientAppService.cs",
      [
        "GetStoriesListAsync",
        "GetListStories",
        "GetDownloadAsync",
        "GetSlidesAsync",
        "GetListActiveStoryByGroupNameAsync",
      ],
    ],
  ].flatMap(([source, methods]) =>
    methods.map((method) => [`${source}#${method}`, storiesAudit]),
  ),
  ...[
    [
      "KV.Server/src/KV.Server.Web/Pages/Stories/CreateStoryModal.cshtml.cs",
      ["OnGet", "OnPostAsync"],
    ],
    [
      "KV.Server/src/KV.Server.Web/Pages/Stories/EditStoryModal.cshtml.cs",
      ["OnGetAsync", "OnPostAsync"],
    ],
    [
      "KV.Server/src/KV.Server.Web/Pages/Stories/CreateSliderModal.cshtml.cs",
      ["OnGet", "OnPostAsync"],
    ],
    [
      "KV.Server/src/KV.Server.Web/Pages/Stories/EditSliderModal.cshtml.cs",
      ["OnGetAsync", "OnPostAsync"],
    ],
    ["KV.Server/src/KV.Server.Web/Pages/Stories/Index.cshtml.cs", ["OnGet"]],
    ["KV.Server/src/KV.Server.Web/Pages/Stories/Sliders.cshtml.cs", ["OnGet"]],
  ].flatMap(([source, methods]) =>
    methods.map((method) => [`${source}#${method}`, storiesAudit]),
  ),
  ...[
    "GenerateTicketTableAsync",
    "GenerateContractTableAsync",
    "GenerateCustomerTableAsync",
    "GenerateUserTableAsync",
    "GenerateStatisticsTableAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.Application/GenerateTables/ExcelTableAppService.cs#${method}`,
    excelReportsAudit,
  ]),
  [
    "KV.Server/src/KV.Server.Application/GenerateTables/ExcelTableAppService.cs#GenerateCustomerUserProfileTableAsync",
    customerUserProfileExcelAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Employees/CustomerUserProfilesAppService.cs#GetCustomerUserProfileListAsync",
    customerUserProfileListAudit,
  ],
  ...[
    "GetListByTenantIdAsync",
    "AddManagerByTenantIdAsync",
    "DeleteManagerByTenantIdAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.Application/Employees/CustomerUserManagerAppService.cs#${method}`,
    customerManagerAudit,
  ]),
  [
    "KV.Server/src/KV.Server.Application/Employees/CustomerUserProfilesAppService.cs#UploadAvatarAsync",
    customerUserAvatarAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Employees/CustomerUserProfilesAppService.cs#GetListAsync",
    customerUserListAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Employees/CustomerUserProfilesAppService.cs#GetCustomerByIdentityUserIdAsync",
    customerIdentityProfileAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Employees/CustomerUserProfilesAppService.cs#CreateByIdentityIdAsync",
    customerIdentityProfileAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Employees/CustomerUserProfilesAppService.cs#GetSpecialistsAsync",
    customerSpecialistsAudit,
  ],
  ...[
    ["GetCustomerByUserNameAsync", customerProfileLookupAudit],
    ["GetAsync", customerProfileLookupAudit],
  ].map(([method, audit]) => [
    `KV.Server/src/KV.Server.Application/Employees/CustomerUserProfilesAppService.cs#${method}`,
    audit,
  ]),
  [
    "KV.Server/src/KV.Server.Application/Employees/CustomerUserProfilesAppService.cs#UpdateAsync",
    customerProfileUpdateAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Employees/CustomerUserProfilesAppService.cs#DeleteAsync",
    customerProfileDeleteAudit,
  ],
  ...[
    ["GetIdentityUsersByTenantIdAsync", customerIdentityOperationsAudit],
    ["GetRolesByIdAsync", customerIdentityOperationsAudit],
    ["GetIdentityUserByIdAsync", customerIdentityOperationsAudit],
    ["ResetUserPasswordByIdAsync", customerIdentityOperationsAudit],
    ["GetUserPasswordAsync", customerIdentityOperationsAudit],
  ].map(([method, audit]) => [
    `KV.Server/src/KV.Server.Application/Employees/CustomerUserProfilesAppService.cs#${method}`,
    audit,
  ]),
  [
    "KV.Server/src/KV.Server.Application/Employees/CustomerUserProfilesAppService.cs#GetColleaguesByIdentityUserIdAsync",
    customerColleaguesAudit,
  ],
  ...[
    ["GetListEventsByTicketIdAsync", eventListAudit],
    ["GetListEventsByPeriodAsync", eventListAudit],
    ["GetListEventsByPeriodCurrentUserAsync", eventListAudit],
    ["CreateEventAsync", eventCreateAudit],
  ].map(([method, audit]) => [
    `KV.Server/src/KV.Server.Application/Events/EventAppService.cs#${method}`,
    audit,
  ]),
  [
    "KV.Server/src/KV.Server.Application/Calendars/WorkCalendarAppService.cs#GetCountDaysAsync",
    calendarCountAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Calendars/WorkCalendarAppService.cs#GetHolidaysAsync",
    calendarHolidaysAudit,
  ],
  [
    "KV.Server/src/KV.Server.PublicWeb/Pages/Calendar/Index.cshtml.cs#OnGetAsync",
    clientCalendarPageAudit,
  ],
  ...[
    [
      "CreateTicketAsync",
      "Nest POST /tickets creates New or Draft tickets, validates type/section and an active tenant contract, persists customer profile linkage, and uploads initial attachments into the legacy S3 namespace; client form now submits to Nest. Public auto-contract creation retains the C# monthly upsert and the database triggers recalculate counters for every insert, including drafts.",
    ],
    [
      "UpdateTicketDraftAsync",
      "Nest POST /tickets/:id/draft restricts updates to the creator's own Draft, validates the selected contract/type/section, retains or removes attachments, adds uploads, recalculates SLA, and publishes when draft=false. Publishing an existing draft does not insert a ticket or increment monthly counters.",
    ],
  ].map(([method, parityEvidence]) => [
    `KV.Server/src/KV.Server.Application/Tickets/TicketsPublicAppService.cs#${method}`,
    {
      auditStatus: "partial",
      parityEvidence: `${parityEvidence} Exact old C# DTO, monthly contract counters, UI states, and runtime behavior still need verification.`,
      permissionsTenantFilters:
        "Tenant is derived from the authenticated principal; draft edits require matching creator and tenant; file upload requires TicketAttachments.Create; client contracts are scoped to that tenant and must not be deleted or expired.",
      databaseFilesEventsSideEffects:
        "Ticket and attachment metadata commit in one SQL transaction; S3 writes use host/{id} or tenants/{tenantId}/{id}; rollback removes uncommitted objects; removed unreferenced objects are cleaned after commit. Original monthly-counter triggers count all inserted tickets, including Draft; the C# service also manually upserts counters for public creation with an auto-selected contract.",
      verification:
        "backend/npm run typecheck and test-local pass (7/7 unit, 25/25 integration); integration covers public creation, draft creation/publication, monthly counters, initial/replaced attachments, and S3 cleanup. Figma states remain unverified because MCP still returns Starter call-limit.",
    },
  ]),
  ...[
    "GetPrivateDownloadZipByTicketIdAsync",
    "GetDownloadZipByTicketIdAsync",
    "GetDownloadAttachmentAsync",
    "GetDownloadZipByTicketHistoryIdAsync",
    "GetDownloadAllFileInZipByTicketIdAsync",
    "GetPublicDownloadZipByTicketHistoryIdAsync",
    "GetPublicDownloadAllFileInZipByTicketIdAsync",
    "GetPublicDownloadAttachmentAsync",
    "GetPrivateTicketAttachmentsListAsync",
    "GetTicketAttachmentsListAsync",
    "GetTicketHistoryAttachmentsListAsync",
  ].map((method) => [`${ticketFileSource}#${method}`, fileReadAudit]),
  [`${ticketFileSource}#GetPdfFileStreamAsync`, ticketLegacyPdfAudit],
  ...[
    "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#MakeReadTicketByIdAsync",
    "KV.Server/src/KV.Server.Application/Tickets/TicketsPublicAppService.cs#MakeReadTicketByIdAsync",
    "KV.Server/src/KV.Server.Application/Tickets/TicketHistoryAppService.cs#MakeReadTicketHistoryByIdAsync",
  ].map((source) => [source, ticketReadAudit]),
  ...[
    "SetFavoriteClientAsync",
    "DeleteFavoriteClientAsync",
    "GetFavoritesClientAsync",
    "SetFavoriteSpecialistAsync",
    "DeleteFavoriteSpecialistAsync",
    "GetFavoritesSpecialistAsync",
    "GetIsFavoriteClientByTicketIdAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.Application/Tickets/TicketFavoriteAppService.cs#${method}`,
    ticketFavoriteAudit,
  ]),
  ...[
    "KV.Server/src/KV.Server.Application/Tickets/TicketsPublicAppService.cs#GetTicketRatingAsync",
    "KV.Server/src/KV.Server.Application/Tickets/TicketsPublicAppService.cs#SetRatingTicketAsync",
  ].map((source) => [source, ticketRatingAudit]),
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketHistoryAppService.cs#UpdateTicketHistoryDescriptionAsync",
    ticketHistoryEditAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#DeleteTicketHistoryRecordByIdAsync",
    ticketHistoryDeleteAudit,
  ],
  ...[
    [
      "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#UpdateTicketDescriptionAsync",
      ticketActionsAudit,
    ],
    [
      "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#AssignedSpecialistAsync",
      ticketActionsAudit,
    ],
    [
      "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#RemoveAssignedSpecialistAsync",
      ticketActionsAudit,
    ],
    [
      "KV.Server/src/KV.Server.Application/Tickets/TicketHistoryAppService.cs#CreateNotPickUpTicketHistoryAsync",
      ticketNotPickUpAudit,
    ],
  ].map(([source, audit]) => [source, audit]),
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#UpdateTicketSectionByTicketIdAsync",
    ticketSectionAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#UpdateTicketTypeByTicketIdAsync",
    ticketTypeAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#UpdateTicketConstraintByTicketIdAsync",
    ticketConstraintAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#UpdateTicketStatusByTicketIdAsync",
    ticketStatusAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#UpdateTicketAsync",
    ticketFullUpdateAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#GetResponsibleWithTicketCountByPeriodAsync",
    ticketWorkloadAudit,
  ],
  ...[
    "SendMessageAsync",
    "GetListAsync",
    "GetCountTicketMessageAsync",
    "ExistAnyTicketMessageAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.Application/Tickets/TicketMessageAppService.cs#${method}`,
    ticketMessageAudit,
  ]),
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketHistoryAppService.cs#CreateAdminTicketHistoryAsync",
    adminTicketHistoryAudit,
  ],
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketHistoryAppService.cs#CreateTicketHistoryAsync",
    standaloneTicketHistoryAudit,
  ],
  ...["CreateTicketHistoryAsync"].map((method) => [
    `KV.Server/src/KV.Server.Application/Tickets/TicketsPublicAppService.cs#${method}`,
    ticketReplyAudit,
  ]),
  ...[
    "SetSpentTimeAsync",
    "ToListDisplayConstraintTypesContractId",
    "ToListConstraintTypesAsync",
    "ToListTicketRangeByTicketIdAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.Application/Tickets/TicketHoursSpentHistoryAppService.cs#${method}`,
    ticketSpentHistoryAudit,
  ]),
  ...[
    "GetTicketHistoryListAsync",
    "GetTicketHistoryAsync",
    "GetCountTicketHistoryAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.Application/Tickets/TicketHistoryAppService.cs#${method}`,
    ticketHistoryReadModelAudit,
  ]),
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#DeleteTicketAsync",
    ticketDeleteAudit,
  ],
  [
    `${ticketFileSource}#UploadTicketHistoryAttachmentAsync`,
    {
      auditStatus: "partial",
      parityEvidence:
        "Nest POST /tickets/:id/files accepts an optional historyId and writes UploadedFiles plus TicketHistoryAttachments; reply multipart uploads use the same S3 key convention within the reply transaction. The old /api/v1 tickets/:id/files adapter proxies to Nest. Client and staff UIs use the Nest route or atomic ticket/reply commands.",
      permissionsTenantFilters:
        "Requires TicketAttachments.Create; ticket visibility and tenant ownership are checked by the reply transaction.",
      databaseFilesEventsSideEffects:
        "S3 object uses host/{id} or tenants/{tenantId}/{id}; metadata and history link commit with reply; orphan S3 object is deleted on rollback when metadata did not commit.",
      verification:
        "Disposable PostgreSQL suite passes 88/88 unit and 47/47 integration, covering separate history upload/list, client denial for internal history, tenant S3 namespace, reply rollback cleanup, and initial ticket attachment flow. Figma controls and runtime verification of the Next compatibility adapter remain open.",
    },
  ],
  ...[
    "UploadTicketAttachmentAsync",
    "UploadPublicTicketHistoryAttachmentAsync",
  ].map((method) => [
    `${ticketFileSource}#${method}`,
    {
      auditStatus: "partial",
      parityEvidence:
        "Nest POST /tickets/:id/files stores ticket-level files when historyId is omitted and history-level files when supplied; public initial-ticket uploads and reply uploads are also handled atomically by the ticket commands. The legacy /api/v1 file route proxies to Nest.",
      permissionsTenantFilters:
        "Requires TicketAttachments.Create and a visible ticket. Tenant uploads are scoped to the principal tenant; history uploads require a visible, non-deleted history row and tenant authorship.",
      databaseFilesEventsSideEffects:
        "Writes UploadedFiles and the appropriate TicketAttachments or TicketHistoryAttachments relation transactionally; object bytes use the existing S3 host/{id} or tenants/{tenantId}/{id} namespace and are removed on SQL rollback when uncommitted.",
      verification:
        "Disposable PostgreSQL suite passes 88/88 unit and 47/47 integration, covering initial public ticket files, staff/client reply files, separate history upload/list, S3 namespace, internal-history denial, and rollback cleanup. Figma upload states remain open.",
    },
  ]),
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketTypeAppService.cs#GetTicketTypesAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The client portal snapshot exposes the legacy unpaged TicketTypes catalog as id/name options; the compose form allows an explicit selection and defaults to Written when available. Exact catalog DTO details beyond caller-used fields and Figma visual states remain open.",
      permissionsTenantFilters:
        "Authenticated portal snapshot; the legacy GetTicketTypesAsync has no explicit method grant. Ticket types are global reference data.",
      databaseFilesEventsSideEffects:
        "Read-only global TicketTypes query; no writes or side effects.",
      verification:
        "Frontend typecheck and portal tests pass. Disposable PostgreSQL HTTP integration checks catalog projection and selected ticket type persistence on draft creation and after publication.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketSectionAppService.cs#GetTicketSectionsAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The legacy GetTicketSectionsAsync returns a raw global list, without paging, sorting or a method grant. Nest GET /ticket-sections now returns the same PascalCase array shape; the ticket-detail section selector consumes it directly. The separate portal snapshot sorts its own options by Name. The client form exposes an optional selection and preserves it through draft save/publication; Figma visual states remain open.",
      permissionsTenantFilters:
        "Authenticated portal snapshot; no explicit method grant or tenant filter in the old C# list operation.",
      databaseFilesEventsSideEffects:
        "Read-only global TicketSections query; the ticket-detail caller does not impose order, while the independent Compose snapshot sorts by Name.",
      verification:
        "Disposable PostgreSQL HTTP integration verifies the raw GET /ticket-sections array and selected section persistence through draft publication; frontend typecheck and tests pass.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Application/Contracts/ContractsPublicAppService.cs#GetListActiveContractByTenantIdAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "Client compose exposes the active tenant contracts whose inclusive dates contain the current time and whose status code is in progress, ordered by ContractStartDate descending. The options include the legacy date and service-package label; ticket creation rejects a submitted contract outside this selectable set. Exact Figma visual states remain open.",
      permissionsTenantFilters:
        "Requires Contract.Get, scopes to the current tenant, and excludes deleted contracts; Nest now gates the options by the same grant.",
      databaseFilesEventsSideEffects:
        "Read-only query of Contracts, ContractStatuses and linked ServicePackages; no writes or jobs.",
      verification:
        "Disposable PostgreSQL integration verifies active contract inclusion, expired contract exclusion, permission-gated listing, and persistence of the selected contract through draft publication.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketsPublicAppService.cs#CreateTicketAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The client compose exposes type, optional section and contract selectors and sends selected IDs on initial draft creation and publication. Renewal submission stays on its dedicated workflow; Figma form states remain open.",
      permissionsTenantFilters:
        "Tenant and user identity derive from the authenticated portal session; the selected ticket type/section/contract are validated server-side and contract ownership is tenant-scoped.",
      databaseFilesEventsSideEffects:
        "Creates a New or Draft ticket with selected type, optional section and selected eligible contract, recalculates SLA and uses the existing ticket/attachment side effects.",
      verification:
        "Frontend tests 54/54 and typecheck pass; disposable PostgreSQL integration verifies selected type, section and contract IDs on the draft and after publication, and rejects a tenant-owned contract whose status excludes it from the active picker. Full backend unit/integration run passes 74/74 and 47/47.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketsPublicAppService.cs#UpdateTicketDraftAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The existing-draft form retains subject, description, type and optional section. It does not show a contract selector: the legacy page loads all tenant contracts, renders a hidden ID only if exactly one exists, and otherwise leaves the ID blank so UpdateTicketDraftAsync selects the latest-ending contract. Nest now follows that fallback and increments the selected contract's monthly type/section counts. New ticket creation retains the separate active/in-progress picker. Draft updates enforce tenant ownership; a selected one-row contract can be future-start or have a non-in-progress status, provided its finish date has not passed.",
      permissionsTenantFilters:
        "Draft mutation remains limited to the authenticated creator's own draft in the current tenant.",
      databaseFilesEventsSideEffects:
        "Updates selected type, section and contract with the existing draft command; publishing retains the existing status/SLA/attachment behavior.",
      verification:
        "Disposable PostgreSQL HTTP integration verifies a future-start contract with complete status is excluded from new compose, while blank draft publication selects it as the latest-ending contract and increments monthly type/section counts. Frontend repository unit test verifies blank contractId is sent for draft publication so the server can apply the legacy fallback. Full local test results are recorded in docs/backend-parity-progress.md.",
    },
  ],
  ...[
    "SetAddress",
    "WriteNote",
    "SetFullName",
    "SetDateOfBirthday",
    "SetJobPost",
    "SetAvatar",
    "SetEmail",
  ].map((method) => [
    `KV.Server/src/KV.Server.Domain/Profiles/CustomerUserProfile.cs#${method}`,
    {
      auditStatus: "partial",
      parityEvidence:
        "The customer profile setter audit traces this domain mutation to the existing CustomerUserProfile service, Nest routes and UI. HTTP integration verifies persisted profile fields, email behavior, avatar preservation and the legacy Identity name/surname behavior; Figma visual parity remains open.",
      permissionsTenantFilters:
        "Invoked through authenticated customer profile operations; caller supplies only permitted profile fields and service scope is tenant-bound.",
      databaseFilesEventsSideEffects:
        "Updates the corresponding CustomerUserProfile fields; avatar mutation is coordinated with uploaded-file storage by the application operation.",
      verification:
        "Disposable PostgreSQL HTTP integration covers address, note, full name, birth date, job post, avatar preservation and email updates. Exact Figma parity remains open.",
    },
  ]),
  ...[
    "DeleteAsync",
    "GetAsync",
    "GetListAsync",
    "UpdateAsync",
    "CreateAsync",
    "GetTenantProfileListAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.Application/TenantProfile/CRUDTenantProfileAppService.cs#${method}`,
    {
      auditStatus: "partial",
      parityEvidence:
        "TenantProfile CRUD has a matching Nest API with the legacy DTO projection, host-only create/delete rules, soft delete and caller paging/sorting. The tenant page wiring and exact legacy validation/sorting edges remain under review.",
      permissionsTenantFilters:
        "Uses the legacy TenantProfileManagement group and child grants; create/delete are host-only. Profile lookup follows the legacy supplied tenant ID and never turns profile soft-delete into tenant deletion.",
      databaseFilesEventsSideEffects:
        "Reads and writes TenantProfiles; delete records ABP-style soft-delete audit fields. No ticket, file or notification side effects.",
      verification:
        "Disposable PostgreSQL HTTP suite verifies denial/grant boundaries, DTO whitelist/projection, pagination/sorting, audit fields and that profile delete preserves AbpTenant. Exact ABP edge and Figma parity remain open.",
    },
  ]),
  ...[
    [
      "KV.Server/src/KV.Server.Application/SubscribeEventHandlers/TenantCreatedDistributedEventHandler.cs#HandleEventAsync",
      {
        auditStatus: "partial",
        parityEvidence:
          "The C# distributed handler changes the current tenant, inserts TenantProfile from TenantEto.Id/Name, and catches/logs every insertion exception. The Nest consumer accepts both serializer casings, inserts only when missing, and records the inbox message transactionally. A savepoint now matches catch-and-log behavior for insert failures while allowing the inbox entry to commit. Shared-database persistence has no ABP tenant-scoped context to change.",
        permissionsTenantFilters:
          "Trusted RabbitMQ distributed-event consumer, outside HTTP authorization. C# changes ICurrentTenant to the event tenant while inserting the profile.",
        databaseFilesEventsSideEffects:
          "Creates TenantProfiles with short name from tenant name and empty long name/address. Nest applies the insert and inbox idempotency in one PostgreSQL transaction; it has no tenant-scoped persistence context.",
        verification:
          "Disposable PostgreSQL integration verifies lowercase/PascalCase envelopes, insert-if-missing, duplicate delivery, and that an invalid PostgreSQL text insert is logged and acknowledged by committing the inbox row without a profile. The existing staging audit records two tenant.created deliveries, but the revised savepoint failure behavior has not been rechecked on staging. TenantProfile does not implement IMultiTenant, so ICurrentTenant does not scope this insert.",
      },
    ],
    [
      "KV.Server/src/KV.Server.Application/SubscribeEventHandlers/TenantDeletedDistributedEventHandler.cs#HandleEventAsync",
      {
        auditStatus: "partial",
        parityEvidence:
          "The C# distributed handler physically deletes TenantProfile by the deleted TenantEto.Id. Nest performs the same physical delete and stores the inbox message in one transaction; duplicate delivery is a no-op, while an FK violation rolls the inbox insert back so delivery is retried.",
        permissionsTenantFilters:
          "Trusted RabbitMQ distributed-event consumer, outside HTTP authorization. The handler deletes globally by the tenant ID carried by the event.",
        databaseFilesEventsSideEffects:
          "Physically deletes TenantProfiles. Dependent rows with restrictive foreign keys must already be removed; the transactional consumer preserves the event for retry when deletion fails.",
        verification:
          "Disposable PostgreSQL integration verifies physical deletion, inbox deduplication, and that an FK failure rolls back the inbox row so retry succeeds after dependent ticket cleanup. Live RabbitMQ delivery and production dependent-row ordering remain unverified.",
      },
    ],
  ],
  ...[
    ["ContractStatuses/Index.cshtml.cs", "OnGet"],
    ["ContractStatuses/CreateModal.cshtml.cs", "OnPostAsync"],
    ["ContractStatuses/EditModal.cshtml.cs", "OnGetAsync"],
    ["ContractStatuses/EditModal.cshtml.cs", "OnPostAsync"],
  ].map(([file, method]) => [
    `KV.Server/src/KV.Server.Web/Pages/${file}#${method}`,
    {
      auditStatus: "partial",
      parityEvidence:
        "The legacy authenticated ContractStatuses page displays a server-side list sorted by Title with modal create/edit and permission-gated row delete. Next now provides /contract-statuses with the same Title/Code fields, title sorting, 10-row paging, grant-gated actions, source 20-character form limits, inline error reporting and confirmed physical deletion. The list is an equivalent route, while modal geometry is not reproduced.",
      permissionsTenantFilters:
        "Razor page shell requires authentication; API operations require ContractStatus.Get/Create/Edit/Delete. Nest CRUD scopes tenant callers to their own tenant and host callers retain global list scope.",
      databaseFilesEventsSideEffects:
        "Reads and mutates ContractStatuses only. Create inherits the current tenant from the authenticated principal, edit updates the selected status, and delete physically removes it; dropdown consumers continue using the raw Contract.Get catalog.",
      verification:
        "PostgreSQL integration verifies the paged Nest list total and ordered IDs against SQL Title/Id order, plus create/update/delete endpoints. Frontend typecheck/ESLint cover the new screen. The NEW Figma inventory has no status-management frame, and exact old modal response states remain partial.",
    },
  ]),
  ...["SetDescription", "SetInternal", "SetType", "WriteDescription"].map(
    (method) => [
      `KV.Server/src/KV.Server.Domain/Tickets/TicketHistory.cs#${method}`,
      {
        auditStatus: "partial",
        parityEvidence:
          "TicketHistory domain mutations were traced through the C# application and page callers to the corresponding Nest history/reply operations. The setters preserve message type, internal visibility and description behavior; unused helper paths are not exposed as new endpoints.",
        permissionsTenantFilters:
          "Authorization and visibility are enforced by the calling history/reply application operation, matching the relevant caller grants and tenant checks.",
        databaseFilesEventsSideEffects:
          "Mutates TicketHistory description, internal marker or type; related status and spent-history side effects are performed by the calling application service.",
        verification:
          "Backend unit and disposable PostgreSQL integration cover public/internal history, description updates, status changes and spent-history side effects. Exact full DTO and Figma parity remain open.",
      },
    ],
  ),
  ...[
    "OnGetAsync",
    "OnPostAsync",
    "OnPostRightNavMenuAsync",
    "OnGetSetFavoriteAsync",
    "OnGetDeleteFavoriteAsync",
    "OnGetTakeResponsibleAsync",
    "OnGetDropResponsibleAsync",
    "OnGetDownloadAllFileAsync",
    "OnGetDownloadFileTicketZipAsync",
    "OnGetDownloadTicketHistoryZipFileAsync",
    "OnGetDownloadOneFileAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.Web/Pages/Tickets/Details.cshtml.cs#${method}`,
    {
      auditStatus: "partial",
      parityEvidence:
        "The staff Details Razor handler is mapped to the Nest detail/history/read, reply, ordered right-panel, favorite, assignment and ticket/file/history download commands. The right-panel client now skips status/section/type/constraint calls without Ticket.Edit and skips assignment without SpecialistManagement.Create, while retaining the legacy event→status→section→assignment→type→constraint order for authorized actions. Take/drop handlers have no matching button or JavaScript caller in the Razor page and are tracked as legacy orphan handlers; manual dropdown assignment is the live interaction.",
      permissionsTenantFilters:
        "Status/section/type/constraint require Ticket + Ticket.Edit; assignment requires SpecialistManagement.Create; events require a ticket-visible staff principal. The specialist catalog uses EmployeeProfile IDs and SpecialistManagement.Get, matching the old GetAllEmployeeAsync source/grant. Each Nest mutation also enforces its own authorization and ticket scope.",
      databaseFilesEventsSideEffects:
        "Read handlers load ticket/history/files; authorized command handlers preserve the ordered status/section/assignment/type/constraint sequence, assignment-history writes, monthly counters, favorites, notifications and ZIP/file streaming behavior.",
      verification:
        "Frontend unit tests verify the authorized call order, stop-on-failure behavior and that denied operations are omitted without blocking allowed mutations. Disposable PostgreSQL checks cover operation grants, history and counters. Figma/browser interaction parity remains open.",
    },
  ]),
  ...[
    "OnGetAsync",
    "OnGetDownloadAllFileAsync",
    "OnGetDownloadFileTicketZipAsync",
    "OnGetDownloadTicketHistoryZipFileAsync",
    "OnGetDownloadOneFileAsync",
    "OnGetSetFavoriteAsync",
    "OnPostAsync",
  ].map((method) => [
    `KV.Server/src/KV.Server.PublicWeb/Pages/Tickets/Details.cshtml.cs#${method}`,
    {
      auditStatus: "partial",
      parityEvidence:
        "The public Details Razor handlers are mapped to Nest portal ticket detail/history/read, reply, favorite and ticket/file/history download operations. Full caller walkthrough and Figma visual parity remain open.",
      permissionsTenantFilters:
        "Tenant identity comes from the authenticated session; the caller mapping verifies public ticket visibility and separate client-history read markers.",
      databaseFilesEventsSideEffects:
        "Reads ticket/history/file projections, sets client read markers, updates favorites or posts a client reply; file download and ZIP operations stream only visible attachments.",
      verification:
        "Existing disposable PostgreSQL assertions cover read markers, reply notification/status/file effects, ZIP contents and privacy. Full caller-flow and Figma visual validation remain open.",
    },
  ]),
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#GetSpecialistByTicketIdAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "Staff detail loading uses the legacy SpecialistManagement.Get-protected specialist lookup; Nest detail now enforces this grant before exposing the profile. Full profile DTO and Figma detail parity remain open.",
      permissionsTenantFilters:
        "Requires SpecialistManagement.Get for staff callers; the lookup preserves legacy global assigned-profile behavior.",
      databaseFilesEventsSideEffects:
        "Read-only EmployeeProfile lookup by assigned ticket; no side effects.",
      verification:
        "Unit and disposable PostgreSQL integration verify the staff permission boundary and assigned/unassigned projection.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketsPublicAppService.cs#GetSpecialistByTicketIdAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "Public ticket detail caller reads the assigned specialist through the portal snapshot; it omits staff-only login data and preserves the public authenticated caller path. Full DTO and Figma parity remain open.",
      permissionsTenantFilters:
        "Requires authentication and tenant-visible ticket context; the legacy public operation has no additional specialist permission.",
      databaseFilesEventsSideEffects:
        "Read-only assigned EmployeeProfile lookup; no side effects.",
      verification:
        "Disposable PostgreSQL integration checks assigned profile projection and tenant visibility.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketStatusAppService.cs#GetListStatusesAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "Nest /ticket-status/statuses returns the complete legacy TicketStatusDto projection without imposing a sort or tenant filter; the paged catalog remains separate for the new UI.",
      permissionsTenantFilters:
        "Authenticated full catalog read, matching the legacy service operation.",
      databaseFilesEventsSideEffects: "Read-only TicketStatuses query.",
      verification:
        "Backend unit verifies no query arguments and DTO projection; disposable PostgreSQL integration verifies the authenticated array response. Figma catalog parity remains open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketsAppService.cs#CreateTicketAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "Staff CreateTicketAsync has a dedicated POST /tickets/legacy-create compatibility route preserving the old DTO fields, status, creator, tenant, contract, section and constructor deadline. The staff compose modal and per-file failure sequence still need full UI verification.",
      permissionsTenantFilters:
        "Requires Ticket.Create as the legacy service method; tenant/creator values are retained from the authorized legacy DTO path.",
      databaseFilesEventsSideEffects:
        "Creates the ticket before sequential attachment uploads, matching the Razor caller transaction boundaries; S3 names and UploadedFiles audit identity follow the original path.",
      verification:
        "Disposable PostgreSQL integration verifies PascalCase DTO fields, 60-hour due interval, contract, status, creator, tenant, section and attachment metadata. Figma modal states remain open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Tickets/EditModal.cshtml.cs#OnGetAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The Razor modal loaded Subject, Description and TicketType options. The live detail now exposes subject editing through PATCH /tickets/:id; description edits use PATCH /tickets/:id/description and type edits use POST /tickets/:id/type. The old OnPost was commented out and returned NoContent without saving, so no additional update behavior was lost there. Figma modal layout and field-by-field state parity remain open.",
      permissionsTenantFilters:
        "The new subject/type edits require Ticket and Ticket.Edit; description uses the same legacy grants. Nest enforces ticket visibility and staff-only subject edits.",
      databaseFilesEventsSideEffects:
        "Subject edit updates Subject and audit modification fields; description and type changes use their existing dedicated update paths. The old modal post itself performed no writes.",
      verification:
        "Frontend typecheck and targeted ESLint pass. Backend PATCH validation and Ticket.Edit authorization are already implemented; browser/Figma comparison and interaction verification remain open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Tickets/EditModal.cshtml.cs#OnPost",
    {
      auditStatus: "partial",
      parityEvidence:
        "The legacy handler called model validation, had UpdateTicketAsync commented out and returned NoContent. The live detail now provides the previously missing subject edit through the partial Nest PATCH endpoint; other fields use dedicated detail actions. The Razor form's visual states remain to compare with Figma.",
      permissionsTenantFilters:
        "Nest subject edit requires Ticket and Ticket.Edit plus visible staff ticket scope.",
      databaseFilesEventsSideEffects:
        "Legacy handler had no database or external side effects. Nest subject edit writes Subject and standard modification audit fields.",
      verification:
        "Frontend typecheck and targeted ESLint pass; no browser interaction check yet.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Tickets/EditTicketDescriptionModal.cshtml.cs#OnGetAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "Razor prefilled the initial description from ticket details. Live conversation shows the initial description and opens the edit dialog with its current text; Figma visual parity remains open.",
      permissionsTenantFilters:
        "The Razor page requires authentication; the live mutation requires Ticket and Ticket.Edit and a visible ticket. Exact GET caller grant parity remains under review.",
      databaseFilesEventsSideEffects:
        "Read-only ticket details lookup; no files or events changed.",
      verification:
        "The live ticket details projection supplies Description; targeted frontend typecheck and lint pass. Browser/Figma state comparison remains open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Tickets/EditTicketDescriptionModal.cshtml.cs#OnPostAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The live conversation editor saves the initial description with PATCH /tickets/:id/description. Nest updates modification audit fields and checks Ticket plus Ticket.Edit and visible ticket scope, matching the C# update method's service grants and tenant filtering. Exact modal validation and Figma layout remain open.",
      permissionsTenantFilters:
        "Ticket and Ticket.Edit are required; staff ticket visibility and tenant isolation are enforced by Nest.",
      databaseFilesEventsSideEffects:
        "Updates only Tickets.Description, LastModificationTime and LastModifierId; no attachment or notification side effects.",
      verification:
        "Existing backend operation tests cover description authorization/update. Frontend typecheck and targeted ESLint pass; browser/Figma check remains open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Tickets/DetailsMessage.cshtml.cs#OnGetAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The Razor page loads TicketMessages, total count, ascending CreationTime pages of 10, client profile identity, ticket-status counts and service packages. Live staff detail now has a dedicated #messages section with the same page size/order and author/date/comment fields; legacy DetailsMessage notifications route to that anchor. Side rail aggregates are already represented by the ticket list. Figma/browser comparison remains open.",
      permissionsTenantFilters:
        "Razor page requires authentication and underlying message list/count require TicketMessage.Get. Nest retains that grant and additionally checks visible ticket scope, Ticket and Ticket.Get for staff; this is stricter than the C# message service's direct global lookup and must remain an explicit security/parity decision.",
      databaseFilesEventsSideEffects:
        "Read-only TicketMessages and creator/profile/user joins, plus existing status and service-package aggregate reads; no writes or notifications.",
      verification:
        "Frontend typecheck, targeted ESLint and 54 tests pass; tests now distinguish legacy message anchors from ticket-detail links. Browser/Figma check and permission-denial integration for this exact caller remain open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Tickets/DetailsMessage.cshtml.cs#OnPostAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The Razor page sent comment, ticket ID, caller profile ID and clock time, then redirected back to the same 10-row page. Live detail sends through POST /tickets/:id/messages, clears the composer, reloads the list and keeps the message section anchor. Nest derives profile and timestamp from the authenticated session instead of trusting the hidden caller ID/date, and sends the existing notification to the ticket creator.",
      permissionsTenantFilters:
        "Razor requires authentication and TicketMessage.Create; Nest requires TicketMessage.Create and visible ticket scope. Staff access also requires Ticket + Ticket.Get, while tenant callers are restricted to their tenant and ticket visibility.",
      databaseFilesEventsSideEffects:
        "Creates TicketMessages row, provisions a staff CustomerUserProfile when absent, and inserts the legacy creator notification transactionally; empty trimmed comments are rejected.",
      verification:
        "The dedicated UI uses the existing Nest route. Frontend typecheck, lint and 54 tests pass; Postgres tests cover message persistence/notification, but browser flow and exact scope parity remain open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Tickets/EditTicketHistoryModal.cshtml.cs#OnGetAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The Razor modal loads a single history row by ID, including current HTML description. Live edit now reads GET /tickets/:id/history/:historyId before opening the dialog, instead of trusting the potentially stale list projection. The existing conversation displays edit controls for CustomerMessage, SpecialistMessage and HiddenForClient entries, matching the Razor switch cases.",
      permissionsTenantFilters:
        "The single-row GET requires TicketHistory.Get; the edit button requires TicketHistory.Get and TicketHistory.Edit plus visible ticket access. Razor page-level ticket read remains in force before opening the modal.",
      databaseFilesEventsSideEffects:
        "Single history row read by UUID; no writes, files or notifications.",
      verification:
        "Frontend access regression asserts that history edit without TicketHistory.Get is hidden, and the UI fetches the latest row through the protected Nest GET. Browser/Figma validation remains open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Tickets/EditTicketHistoryModal.cshtml.cs#OnPostAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The live editor saves the supplied description with PATCH /tickets/:id/history/:historyId. The backend requires TicketHistory.Edit, updates audit fields, and retains the legacy global lookup by history ID; the route ticket ID does not scope the update. Exact Summernote toolbar/HTML behavior remains to compare with the current sanitized editor and Figma.",
      permissionsTenantFilters:
        "TicketHistory.Edit is the service grant; no tenant or parent-ticket filter is applied to the direct update, matching C# service semantics. The UI also requires readable ticket context and the single-row TicketHistory.Get used to open the form.",
      databaseFilesEventsSideEffects:
        "Updates TicketHistory.Description, LastModificationTime and LastModifierId. No attachment, notification or ticket-status side effect.",
      verification:
        "Existing backend tests cover global update semantics and the frontend access test covers the required edit grants. Figma/browser rich-text parity remains open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Tickets/CreateTicketTagModal.cshtml.cs#OnGet",
    {
      auditStatus: "partial",
      parityEvidence:
        "The Razor GET initialized the modal with TicketId. The live staff detail provides an inline add form bound to the same ticket, alongside removal controls for existing tag links. The old modal is no longer needed for the action itself; Figma placement and empty/error states remain to verify.",
      permissionsTenantFilters:
        "The ticket detail is already protected by Ticket + Ticket.Get; tag mutations require Ticket + Ticket.Create or Ticket.Delete respectively.",
      databaseFilesEventsSideEffects:
        "GET has no side effects; it only binds the parent ticket number.",
      verification:
        "Existing backend tag routes preserve ticket association and grants. Frontend typecheck/lint and interaction tests remain required for the new delete affordance; Figma/browser state comparison is open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Web/Pages/Tickets/CreateTicketTagModal.cshtml.cs#OnPostAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "Razor calls InsertTagInTicketAsync, which reuses a tag by exact name or creates it and attaches it only if the link is absent. Nest POST /tickets/:id/tags implements the same create-or-reuse and idempotent-link behavior; the new live detail now also exposes the old delete-link action via DELETE /tickets/:id/tags/:tagId.",
      permissionsTenantFilters:
        "The legacy Tag service has class grant Ticket and method grant Ticket.Create; Nest requires Ticket + Ticket.Create. Delete requires Ticket + Ticket.Delete. Existing ticket visibility is enforced by the page/read path; direct legacy tag-link APIs are global by numeric ticket ID.",
      databaseFilesEventsSideEffects:
        "May insert a shared Tags row and TicketTags link; repeated names reuse the row and repeated link creation is idempotent. Delete removes only the TicketTags association, not the shared tag catalog row.",
      verification:
        "Backend routes and tag service implement both operations; current UI typecheck/lint and full tag-specific UI behavior still need verification. Figma/browser check remains open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.PublicWeb/Pages/Tickets/RatingModal.cshtml.cs#OnGetAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The legacy GET initializes an unrated ticket to 1.0, or prefills its current rating. The live client dialog uses the same default through initialTicketRatingDraft and now also prefills a saved comment. Nest returns Rating and Comment; the NEW Figma rating notification projection exposes immutable score/comment snapshots.",
      permissionsTenantFilters:
        "The page requires authentication. Nest GET /tickets/:id/rating derives identity from session and requires the ticket to be visible to the tenant; no separate rating grant exists in either service.",
      databaseFilesEventsSideEffects:
        "Reads Tickets.Rating and RatingComment; no write, notification or file effect.",
      verification:
        "Frontend regression asserts the null-rating default and repository payload; backend integration covers authenticated rating/comment read and tenant ticket visibility. Rating dialog visual parity remains open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.PublicWeb/Pages/Tickets/RatingModal.cshtml.cs#OnPostAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The live client dialog saves the selected half-star rating and optional comment through POST /tickets/:id/rating. C# SetRatingTicketAsync persists Rating and ignores Comment; the new implementation additionally persists RatingComment and emits a score/comment snapshot notification to the assigned specialist in the same Prisma transaction. Both preserve unbounded finite API ratings. The legacy action is present regardless of status, matching the NEW Figma detail and target UI; an in-progress ticket can be rated.",
      permissionsTenantFilters:
        "Authenticated session; Nest restricts the route to tenant principals and a tenant-visible ticket. No separate named permission is required, matching the public service method.",
      databaseFilesEventsSideEffects:
        "Updates Tickets.Rating/RatingComment plus LastModificationTime/LastModifierId, and inserts UserNotifications with the submitted rating/comment. No ticket history, file or email is created.",
      verification:
        "Frontend repository and half-star tests cover the comment payload and rating an in-progress ticket; disposable PostgreSQL integration checks saved rating/comment, recipient/category/URL snapshot, notification API projection, repeated-rating snapshots, tenant visibility and staff denial. Figma rating-dialog and success-state comparison remain open.",
    },
  ],
  ...["OnGetAsync", "OnPostAsync"].map((method) => [
    `KV.Server/src/KV.Server.PublicWeb/Pages/Tickets/Compose.cshtml.cs#${method}`,
    {
      auditStatus: "partial",
      parityEvidence:
        "The legacy compose page loads ticket statuses, service packages, types, sections, active contract selection and customer profile context; POST creates a New or Draft ticket and uploads all selected files before redirecting according to ticket visibility. The Next portal provides the corresponding type/section/contract selectors, WYSIWYG HTML editor, file list, send/cancel/draft actions, renewal restriction and upload limits. The textarea/markdown-marker mismatch was replaced with the shared sanitized HTML editor; arbitrary file types are now accepted as in the old file input.",
      permissionsTenantFilters:
        "The old public page is authenticated and derives creator and tenant from the ABP session. Nest uses the authenticated portal principal, checks ticket create and attachment grants where applicable, scopes selected contracts to the tenant, and permits only the owner's Draft when editing an existing draft.",
      databaseFilesEventsSideEffects:
        "Creates Tickets and ticket attachments, persists selected type/section/contract, recalculates SLA and performs the existing ticket event/notification behavior. New file bytes use the existing S3 storage namespace and the 30-file/50 MiB aggregate limit. Draft updates retain the existing ticket identity and previously stored attachments.",
      verification:
        "Frontend typecheck and targeted ESLint pass after replacing the marker toolbar with WYSIWYG HTML editing and aligning the chooser with the legacy aggregate 50 MiB limit (and target's 30-file cap). Existing disposable PostgreSQL coverage checks selected type/section/contract persistence, draft publication, create permissions, attachment upload and rollback. Full browser/Figma comparison, draft attachment removal semantics, status/error edge cases and end-to-end UI exercise remain open.",
    },
  ]),
  ...["OnGetAsync", "OnPostAsync"].map((method) => [
    `KV.Server/src/KV.Server.PublicWeb/Pages/Tickets/EditCompose.cshtml.cs#${method}`,
    {
      auditStatus: "partial",
      parityEvidence:
        "The legacy edit page loads the owner's draft and prior attachments, preloads its description/type/section, selects a sole non-expired tenant contract when applicable and submits the draft as a New ticket. Nest portal loads the owner's Draft into the same WYSIWYG form and the existing-ticket command validates owner, tenant and Draft status, updates type/section/contract/SLA, writes the status history and adds newly selected files without deleting existing attachments. There is intentionally no existing-file removal control in the old page or migrated form. Direct POST by another user in the same tenant appears less restricted in the old Razor handler; the Nest owner check is stricter.",
      permissionsTenantFilters:
        "Normal legacy GET flow is authenticated and checks CreatorId before rendering; legacy UpdateTicketDraftAsync itself enables IMultiTenant but does not check CreatorId. Nest requires the authenticated principal to match both CreatorId and TenantId, and hides non-owned/non-Draft tickets as not found.",
      databaseFilesEventsSideEffects:
        "Publishes Draft to New, updates subject/description/type/section/contract and SLA deadline, writes a status-update history row, performs the legacy monthly type/section counter path for an auto-selected contract, and uploads any additional files to the ticket. Existing attachments remain linked.",
      verification:
        "Code-path comparison confirms the customer portal route reuses the same WYSIWYG editor and repository command. Earlier disposable PostgreSQL integration checks expired and future-start contract selection, single-versus-multiple draft contract metadata, monthly type/section counts, draft publication, owner/tenant access, history, file upload and rollback. Frontend typecheck/targeted ESLint pass. Legacy direct POST is less restrictive than the authenticated GET flow; Nest keeps the explicit owner check instead of reproducing the same-tenant direct-POST weakness. End-to-end browser/Figma flow and remaining status/error cases are open.",
    },
  ]),
  [
    "KV.Server/src/KV.Server.PublicWeb/Pages/Tickets/RulesModal.cshtml.cs#OnGet",
    {
      auditStatus: "partial",
      parityEvidence:
        "The legacy RulesModal GET is a no-op and its Razor modal intentionally has an empty body, the title 'Правила сервиса' and Save/Cancel footer actions. The Next portal previously showed invented sample instructions; that text is removed and the legacy empty-body title/actions are restored. No actual rules content exists in this legacy source.",
      permissionsTenantFilters:
        "The modal is called from the authenticated compose and draft-edit pages and has no separate data access or grant check.",
      databaseFilesEventsSideEffects:
        "No database reads, writes, files, notifications or jobs; both footer actions only dismiss the client modal.",
      verification:
        "Compared RulesModal.cshtml and its OnGet source with the Next form. Frontend typecheck and targeted ESLint pass. Figma modal screenshot and browser interaction remain unverified; status stays partial.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Domain/OpenIddict/OpenIddictDataSeedContributor.cs#SeedAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "Nest registers the three clients created by the C# seeder, mounts /connect endpoints and discovery, stores provider models in PostgreSQL, validates interactive login with shared Identity policy, and returns account claims for active users. Signing keys, cookie key and confidential client secrets are external configuration.",
      permissionsTenantFilters:
        "Browser clients use the provider interaction login form and confidential clients authenticate at the token endpoint; Swagger uses public PKCE authorization code.",
      databaseFilesEventsSideEffects:
        "Issues discovery, JWKS and configured authorization/token/userinfo/logout/revoke endpoints, creates durable codes/sessions/grants and routes login through AuthService.",
      verification:
        "HTTP unit tests exercise discovery/JWKS and Authorization Code + S256 PKCE, a standard opaque UserInfo token, and a separate JWT resource token with aud=Server. Consent now persists requested resource scopes. The disposable PostgreSQL integration starts the real Nest/provider flow and verifies durable Interaction/token models, Identity login, token exchange, UserInfo, aud=Server and authorization-code replay rejection. Full disposable suite passes 93 unit + 48 integration. Production client journeys, refresh/revoke/logout, remaining claims parity, old stored client data, signing/client secrets and real consumers remain unverified.",
    },
  ],
  [
    "KV.Server/src/KV.Server.PublicWeb/Pages/Tickets/Index.cshtml.cs#OnGetAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The legacy client list prepares tenant ticket-status counts, removes Renewed from the status catalog, loads service packages, defaults to the first status, resolves the client profile, and calculates My/Favorite/status result counts. The new portal snapshot supplies status navigation counts, favorite and tenant-wide My counts, package filters and ticket data; the client page maps special favorites/draft tabs, filters packages and search text, and paginates locally. NEW Figma `116:14586` confirms the toolbar, sidebar, category badges, five table columns and pager. `PublicWeb/Pages/Tickets/Index.js` formats CreationTime as DD.MM.YYYY; the live list now uses that date-only projection while ticket details retain date/time. The client shell now uses the exact Figma home/ticket navigation SVGs. The server-rendered Razor sidebar/default-first-status behavior and dynamic legacy status catalog have no exact NEW UI equivalent; query-state compatibility is restored for legacy status/package/subject/skipPage links.",
      permissionsTenantFilters:
        "Legacy page requires authentication and derives the current customer identity/profile. Nest portal snapshot requires the authenticated tenant principal and profile, scopes tickets/packages/counts to that tenant, and includes only public statuses plus the current user's drafts.",
      databaseFilesEventsSideEffects:
        "Read-only status, package, client-profile, favorite-count and ticket-list reads; no writes, files, events or jobs.",
      verification:
        "Legacy handler, Razor markup and DataTables parameters were compared with PortalService.snapshot and ClientTicketsPage. Unit coverage verifies old status aliases/GUIDs, package/search aliases and zero-based skipPage mapping; database snapshot integration verifies status ID and tenant-scoped ticket navigation counts. Figma screenshot/context `116:14586` was compared with the callsites; frontend test verifies the date-only DD.MM.YYYY formatter and all static navigation/toolbar/category assets exist locally and are used. Full authenticated browser flow, dynamic status catalog, responsive and populated/empty/error states remain open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Domain/Tenants/TenantProfileSeederContributor.cs#SeedAsync",
    {
      auditStatus: "not-applicable",
      parityEvidence:
        "The legacy TenantProfileSeederContributor.SeedAsync contains only a comment and performs no directory or tenant-profile initialization. Target provisioning uses the tenant profile CRUD/provisioning flows; there is no legacy seed behavior to reproduce.",
      permissionsTenantFilters:
        "No authorization or tenant behavior; the legacy contributor has no implementation.",
      databaseFilesEventsSideEffects:
        "No database reads or writes, files, events, or background jobs.",
      verification:
        "Read the full legacy contributor and searched Nest tenant profile provisioning and migration paths; no seed operation exists in the source method.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Domain/Data/ServerDbMigrationService.cs#MigrateAsync",
    {
      auditStatus: "partial",
      parityEvidence:
      "The Nest deployment separates Prisma schema migration (`cli migrate`) and explicit bootstrap of the first host administrator/role/grants. The SQL Server data import is a separate `cli import-legacy` workflow with 13 dependency-ordered phases for the 14 legacy migration methods. The EF ServerDbMigrationService also migrates and seeds every tenant-specific database connection string, then seeds host and each tenant. The new target uses one shared PostgreSQL database and derives tenancy from row TenantId, so it does not migrate or seed separate per-tenant databases. ContractSeederContributor's ticket status defaults are supplied by the imported TicketStatuses phase; TenantProfileSeeder is empty. OpenIddict scope/application rows are not imported from the old database; the OIDC runtime separately registers three source-seeded client contracts from environment configuration.",
      permissionsTenantFilters:
        "Operator-controlled deployment/migration CLI, outside web authentication. Bootstrap refuses to modify an existing host directory and requires explicit production credentials; full SQL Server import requires explicit --execute.",
      databaseFilesEventsSideEffects:
        "Applies Prisma migrations to the shared PostgreSQL schema, creates one initial host administrator and role grants, or reads legacy SQL Server tables and writes the shared PostgreSQL tenant/profile/ticket/contract/file/history data. No per-tenant database or OpenIddict client registrations are created.",
      verification:
        "Disposable PostgreSQL integration verifies fresh Prisma deploy, importer target rows/relationships, sequence repair, dry-run, execute guard and reruns. The real SQL Server source, production data counts/checksums, tenant-specific legacy connections, OpenIddict clients/authorization flows and restore/cutover rehearsal remain unverified.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Domain/Data/NullServerDbSchemaMigrator.cs#MigrateAsync",
    {
      auditStatus: "not-applicable",
      parityEvidence:
        "This is the framework's no-op IServerDbSchemaMigrator fallback when no provider implementation is registered. Production SQL Server uses EntityFrameworkCoreServerDbSchemaMigrator; the new shared-PostgreSQL runtime uses Prisma migrations instead.",
      permissionsTenantFilters: "No user or tenant data is read.",
      databaseFilesEventsSideEffects: "No operation; returns Task.CompletedTask.",
      verification:
        "Repository-wide registrations show the concrete EF implementation is present for KV.Server's provider; the null class contains only a completed task.",
    },
  ],
  [
    "KV.Server/src/KV.Server.HttpApi/Controllers/EmployeeAvatarController.cs#Avatar",
    legacyEmployeeAvatarControllerAudit,
  ],
  [
    "KV.Server/src/KV.Server.HttpApi/Controllers/EmployeeAvatarController.cs#Index",
    {
      auditStatus: "not-applicable",
      parityEvidence:
        "The old Index action only returned View(), but the repository has no matching EmployeeAvatar/Index.cshtml view and no caller links to this action. All discovered image callers invoke Avatar; the legacy image URL is preserved by the Next Avatar route.",
      permissionsTenantFilters:
        "No independent authorization or tenant behavior; the action is an unrenderable view stub.",
      databaseFilesEventsSideEffects:
        "No database, file, event, or background-job effects.",
      verification:
        "Repository search finds the controller action only and no EmployeeAvatar/Index view. Razor callers use Url.Action(\"Avatar\", \"EmployeeAvatar\", ...).",
    },
  ],
  [
    "KV.Server/src/KV.Server.Domain/Contracts/ContractSeederContributor.cs#SeedAsync",
    {
      auditStatus: "partial",
      parityEvidence:
        "The legacy database migration service runs IDataSeeder for the host and each tenant after schema migrations. ContractSeederContributor inserts seven public defaults only when the exact Name is absent: Renewed, New, InProgress, WaitingForSpecialistResponse, MoreDetails, Answered and Draft, with Russian labels, icons and styles. Nest exposes an explicit idempotent `db:seed-ticket-statuses` command and the compose migrator applies migrations then seeds these defaults before API startup. The seed preserves imported/custom rows by exact Name; complete SQL Server reference-data import before the first compose API deployment so imported IDs and values take precedence.",
      permissionsTenantFilters:
        "Offline operator-controlled initialization; the old migration runs under host and tenant context, while the target uses one shared database and inserts global public statuses without TenantId.",
      databaseFilesEventsSideEffects:
        "Inserts only absent TicketStatuses rows, including all display/icon/style fields and IsPublic=true. A PostgreSQL advisory transaction lock serializes concurrent seeder invocations. Existing/imported rows are never updated or deleted.",
      verification:
        "Disposable PostgreSQL integration verifies a fresh deploy inserts all seven defaults, six missing rows are inserted when imported New already exists, imported New values remain unchanged, Draft matches the legacy fields, and repeated migration/deploy inserts zero duplicate defaults. Compose runs the same migration-and-seed helper before API startup; SQL Server import must precede the first compose deployment.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Application/Employees/IdentityUserExtensions.cs#SetTenantId",
    {
      auditStatus: "partial",
      parityEvidence:
        "The C# helper uses reflection only to assign IdentityUser.TenantId. Nest maps the target tenant directly on AbpUsers during creation and customer-user provisioning; no reflection equivalent is needed. The creation flows and target-tenant assignment are implemented, while the full Identity compatibility surface remains audited on its own rows.",
      permissionsTenantFilters:
        "The extension adds no authorization or filter behavior; caller authorization and target tenant validation are enforced by the user/customer services.",
      databaseFilesEventsSideEffects:
        "The helper mutates only the in-memory TenantId property. Nest writes the requested tenant ID in the same transaction that creates the identity/profile rows.",
      verification:
        "UsersService.create and createUserByTenantId write tenantId directly; PostgreSQL integration verifies the assigned target tenant and linked profile. This helper has no standalone API or persistence operation.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Application/ServerApplicationModule.cs#ConfigureServices",
    {
      auditStatus: "partial",
      parityEvidence:
        "Nest AppModule and feature modules replace ABP registration for identity, permissions, tenants, OIDC, events, jobs, files and integrations. The public S3 provider and bucket creation settings are ported. ABP development-only filesystem container selection is not reproduced; local development uses the configured S3-compatible endpoint. Provider behavior and real production configuration still require deployment verification.",
      permissionsTenantFilters:
        "Module composition installs Nest's global AuthGuard and grants checks; tenant scope is derived from the authenticated principal instead of ABP ambient scopes.",
      databaseFilesEventsSideEffects:
        "Registers application services, RabbitMQ-backed tenant events/jobs, OIDC and S3 storage configuration; equivalent target features live in independent Nest modules and the worker.",
      verification:
        "Inspected the full ABP module and Nest AppModule, Auth/Access, OIDC, Events, jobs and S3 modules. Integration covers OIDC and durable outbox; RabbitMQ and production S3 deployment checks remain open, so this infrastructure row stays partial.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Application/Tickets/CrudTicketSectionAppService.cs#base",
    {
      auditStatus: "partial",
      parityEvidence:
        "The inherited ABP CrudAppService supplies create/get/list/delete/update for TicketSection; Nest implements the CRUD routes and preserves the distinct global unpaged selector list. Row-specific method grants and host/tenant filtering are mapped in the corresponding service-operation entries; DTO validation, sorting/paging, and soft-delete edges remain under those rows.",
      permissionsTenantFilters:
        "The base class does not set the leaf grants; overrides do. Nest route guards apply the same TicketSection.Create/Get/Edit/Delete grants and staff/global catalog scope.",
      databaseFilesEventsSideEffects:
        "Reads and writes TicketSections through the repository; Nest uses Prisma and preserves the legacy table, including operation-specific update/delete behavior.",
      verification:
        "Inspected the inherited CRUD base, overrides and Nest TicketSection controller/service. CRUD and selector routes have PostgreSQL coverage, but generic ABP validation/error and all UI states are not yet certified end-to-end.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Application/Tickets/TicketTypeAppService.cs#base",
    {
      auditStatus: "partial",
      parityEvidence:
        "The inherited ReadOnlyAppService exposes generic get/list projections in addition to GetTicketTypesAsync. Nest ticket type catalog routes provide the same read-only table data to ticket forms. ABP paging, sorting, object mapping and generated route details still require method-by-method API comparison.",
      permissionsTenantFilters:
        "No method-level grant or explicit tenant filter is declared on this base service. Nest routes enforce authenticated access through the global guard and use the shared global type catalog.",
      databaseFilesEventsSideEffects:
        "Read-only TicketTypes queries; no file, event, notification or job side effects.",
      verification:
        "Inspected the C# base and GetTicketTypesAsync plus Nest ticket type endpoints and ticket form callers. Catalog list tests exist; exact generic Get/List wire compatibility remains open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Domain/BusinessExceptions/ExistingUserException.cs#base",
    {
      auditStatus: "not-applicable",
      parityEvidence:
        "The exception wrapper only forwards the constant code KV.Server:USER_ALREADY_EXISTS to ABP BusinessException; its overload's message parameter is ignored. The class has no callers anywhere in the old source, so it defines no reachable behavior to port.",
      permissionsTenantFilters:
        "No independent authorization or tenant behavior.",
      databaseFilesEventsSideEffects:
        "No reads, writes, files, events or jobs.",
      verification:
        "Repository-wide search finds only the declaration and the unused error-code constant; target services do not call this exception.",
    },
  ],
  ...[
    [
      "KV.Server/src/KV.Server.Domain/Contracts/ContractServicePackage.cs#GetKeys",
      "ContractServicePackages has Prisma @@id([contractId, servicePackageId]); the helper only returns those two values as the EF composite key.",
    ],
    [
      "KV.Server/src/KV.Server.Domain/Contracts/ContractTag.cs#GetKeys",
      "ContractTags has Prisma @@id([contractId, tagId]); the helper only returns those two values as the EF composite key.",
    ],
    [
      "KV.Server/src/KV.Server.Domain/Tenants/TenantProfileManager.cs#GetKeys",
      "TenantProfileManagers has Prisma @@id([tenantProfileId, managerId]); the helper only returns those two values as the EF composite key.",
    ],
    [
      "KV.Server/src/KV.Server.Domain/Tickets/TicketAttachment.cs#GetKeys",
      "TicketAttachments has Prisma @@id([ticketId, uploadedFileId]); the helper only returns those two values as the EF composite key.",
    ],
    [
      "KV.Server/src/KV.Server.Domain/Tickets/TicketClientFavorite.cs#GetKeys",
      "TicketClientFavorites has Prisma @@id([clientId, ticketId]); the helper only returns those two values as the EF composite key.",
    ],
    [
      "KV.Server/src/KV.Server.Domain/Tickets/TicketHistoryAttachment.cs#GetKeys",
      "TicketHistoryAttachments has Prisma @@id([ticketHistoryId, uploadedFileId]); the helper only returns those two values as the EF composite key.",
    ],
    [
      "KV.Server/src/KV.Server.Domain/Tickets/TicketSpecialistFavorite.cs#GetKeys",
      "TicketSpecialistFavorites has Prisma @@id([specialistId, ticketId]); the helper only returns those two values as the EF composite key.",
    ],
    [
      "KV.Server/src/KV.Server.Domain/Tickets/TicketTag.cs#GetKeys",
      "TicketTags has Prisma @@id([ticketId, tagId]); the helper only returns those two values as the EF composite key.",
    ],
  ].map(([source, schemaEvidence]) => [
    source,
    {
      auditStatus: "not-applicable",
      parityEvidence:
        "This is an EF Core IEntity.GetKeys override that returns the listed composite key values. Prisma expresses the same primary key declaratively on the target model; no runtime method is required.",
      permissionsTenantFilters:
        "The helper contains no authorization or tenant logic; filters are enforced by callers and target services.",
      databaseFilesEventsSideEffects:
        "No independent database operation or side effect; it identifies the entity primary key for EF Core.",
      verification:
        `Compared the old GetKeys body with backend/prisma/schema.prisma: ${schemaEvidence}`,
    },
  ]),
  [
    "KV.Server/src/KV.Server.Domain/Contracts/ContractStatus.cs#SetStatusId",
    {
      auditStatus: "not-applicable",
      parityEvidence:
        "SetStatusId only assigns its Guid argument to the entity Id. Target import/bootstrap paths provide the ID directly when creating ContractStatuses; the helper has no independent domain rule.",
      permissionsTenantFilters:
        "No authorization or tenant behavior beyond the entity's TenantId field.",
      databaseFilesEventsSideEffects:
        "Mutates only the in-memory Id property; persistence is performed by callers.",
      verification:
        "Repository-wide search finds no callers of SetStatusId; contract status migration and seed code assign IDs directly.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Domain/ServerDomainModule.cs#ConfigureServices",
    {
      auditStatus: "partial",
      parityEvidence:
        "The module enables ABP multi-tenancy and replaces IEmailSender with NullEmailSender in DEBUG while registering identity, OpenIddict, settings, tenant, event, job and blob domain modules. Nest enforces tenant IDs through AuthGuard/principal-scoped services and implements OIDC, configured email challenges, outbox/events and S3 in separate modules. DEBUG email suppression is not an explicit Nest mode; full infrastructure parity depends on deployment configuration.",
      permissionsTenantFilters:
        "Nest derives tenant context from authenticated Identity rows and enforces it in service predicates; this replaces ABP's ambient CurrentTenant/DataFilter.",
      databaseFilesEventsSideEffects:
        "Module registration only; its runtime effects come from registered identity, email, OIDC, outbox/event and storage services.",
      verification:
        "Inspected all module dependencies and ConfigureServices behavior against Nest module registrations and integration coverage. Runtime DEBUG email behavior and full production external-service parity remain open.",
    },
  ],
  [
    "KV.Server/src/KV.Server.Domain/Settings/ServerSettingDefinitionProvider.cs#Define",
    {
      auditStatus: "not-applicable",
      parityEvidence:
        "Define contains only commented example code and registers no application-specific settings. Identity settings are separately supplied by ABP Identity and are implemented by Nest IdentitySettingsService.",
      permissionsTenantFilters:
        "No settings, authorization or tenant behavior is defined in this provider.",
      databaseFilesEventsSideEffects:
        "No database, file, event, notification or job effects.",
      verification:
        "Read the full provider and compared registered target settings consumers; the method has no executable statements.",
    },
  ],
]);

async function candidates(source) {
  const match = mappings.find(([prefix]) => source.includes(prefix));
  if (!match) {
    return {
      target: "MANUAL REVIEW: cross-cutting/ABP/infrastructure source",
      ui: "not necessarily a user-facing screen",
      presence: "manual review required",
    };
  }

  const targets = match[1]
    .split("; ")
    .filter(
      (target) => !target.includes("(missing)") && !target.includes("NestJS"),
    );
  const existing = [];
  for (const target of targets) {
    try {
      await access(path.join(projectRoot, target));
      existing.push(target);
    } catch {
      // Keep absent modules visible as migration work in the generated matrix.
    }
  }

  const presence =
    targets.length === 0
      ? "planned path only"
      : existing.length === 0
        ? "target module missing"
        : existing.length === targets.length
          ? "candidate path exists; behavior unaudited"
          : `partial candidate paths exist (${existing.join("; ")})`;
  return { target: match[1], ui: match[2], presence };
}

function csv(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

const header = [
  "source",
  "line",
  "method",
  "source_status",
  "candidate_target",
  "candidate_ui",
  "candidate_path_presence",
  "audit_status",
  "parity_evidence",
  "permissions_tenant_filters",
  "database_files_events_side_effects",
  "verification",
];
const rows = await Promise.all(
  operations.map(async (operation) => {
    const candidate = await candidates(operation.source);
    const audit = auditedOperations.get(
      `${operation.source}#${operation.method}`,
    );
    return [
      operation.source,
      operation.line,
      operation.method,
      operation.status,
      candidate.target,
      candidate.ui,
      candidate.presence,
      audit?.auditStatus ?? "not-audited",
      audit?.parityEvidence ?? "",
      audit?.permissionsTenantFilters ?? "",
      audit?.databaseFilesEventsSideEffects ?? "",
      audit?.verification ?? "",
    ]
      .map(csv)
      .join(",");
  }),
);

await writeFile(
  outputPath,
  [header.map(csv).join(","), ...rows].join("\n") + "\n",
  "utf8",
);
console.log(
  `Wrote ${rows.length} source operations to docs/migration-parity-matrix.csv`,
);
console.log(
  "Candidate targets are discovery hints only; no row is marked as parity-complete.",
);

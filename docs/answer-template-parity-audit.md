# Answer template parity audit

## Source

- `KV.Server/src/KV.Server.Application/Template/CrudAnswerTemplateService.cs`
- `KV.Server/src/KV.Server.Domain/Templates/AnswerTemplate.cs`
- `KV.Server/src/KV.Server.Application.Contracts/Permissions/Template/AnswerTemplatePermissions.cs`
- Staff UI: `KV.Server/src/KV.Server.Web/Pages/AnswerTemplates/` and ticket details
- New UI: `frontend/src/views/backend/ui/live-answer-templates.tsx` and
  `frontend/src/views/backend/ui/live-ticket-details.tsx`

## Migrated behavior

Nest now serves answer template create, read, paged list, update, delete and
`ToListAsync`. It keeps the legacy PascalCase DTO and accepts both management
`PATCH` and ABP `PUT` update methods. List sorting is limited to Title and
Description; pagination defaults to 10 and caps at 1000. The `/api/v1` catalog
adapter maps its `skip`/`take` parameters into Nest pagination. Ticket detail
loads the reply-form options through Nest directly.

Create, detail/list, update and delete require their corresponding
`AnswerTemplate.*` grants. The old `ToListAsync` and the response form's catalog
list had no method-level grant, so they require an authenticated session only.
`AnswerTemplate` has no tenant field in the source entity or database model;
the list is global, as in the old service. Deletes are physical and there are no
template-owned files, events or jobs.

The admin screen hides create/edit/delete actions according to the current
session's separate grants. The NEW Figma node `461:14497` is implemented with
Excel download, status filter, title/body search, 10-row pagination, status
markers, creation date, and an edit dialog with a rich-text body and active
toggle. The ticket composer still uses the dedicated unpaged Nest catalog read.
Server-side checks remain authoritative.

Figma context and screenshot were re-read on 5 December from file key
`za0k2COvn1jIYRdQudeRcl`. Table descriptions are rich HTML in the source entity,
while the frame shows readable text fragments. The new list preview strips markup
and non-visible script/style content, decodes entities, and leaves table output as
escaped React text; the preview also supplies the title tooltip. Filter and Excel
icons now render at the source SVG canvas size (16x16).

The legacy entity and public table have only `Id`, `Title`, and `Description`.
To support the Figma status and creation date without changing the legacy public
schema, the migration creates `backend.answer_template_metadata`, keyed by the
same template ID. Existing rows are seeded as active with the migration time;
records later created by the old server are lazily given the same defaults when
the new service reads them. New UI creates and deletes update both tables
transactionally. Whether the new Figma-only status/date fields are approved
product behavior still needs confirmation against the intended product rules.

## Verification

Disposable PostgreSQL integration checks CRUD and the catalog alias, list/detail
DTOs, pagination/sorting, old PUT and current PATCH, guest rejection, list
availability without a management grant, 403 for ungranted management
operations, active/inactive search, metadata defaults, and XLSX response
headers. The public legacy-schema equality check ensures the extension stays in
the backend schema. The replacement editor supports formatting, lists, color,
tables, embedded images and HTML source mode.

Repeated DELETE now returns success and removes template metadata atomically,
matching ABP 8.0.4's repository behavior when an ID is absent. A disposable
PostgreSQL HTTP regression sends DELETE twice and checks the second 200 response.
The legacy service's host-only helper does invoke its delegate twice; reproducing
the exact second invocation inside the original server's unit of work remains
open.

Remaining: browser screenshot comparison at Figma dimensions and exact modal
interaction/validation parity. This confirms only the list frame, not the rest
of the app's Figma frames.

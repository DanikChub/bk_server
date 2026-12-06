import { z } from "zod";
import { cookies } from "next/headers";
import { api } from "@/server/http";
import { assert } from "@/server/errors";
import { sessionCookie } from "@/server/auth/session";
import {
  proxyNestMultipartRequest,
  proxyNestRequest,
  proxyTicketPatch,
} from "@/server/nest-proxy";
import {
  listTickets,
  ticketDetails,
  createTicket,
  mutateTicket,
  deleteTicket,
} from "@/server/modules/tickets";
import { contracts } from "@/server/modules/contracts";
import { customers } from "@/server/modules/customers";
import { customerEditor } from "@/server/modules/customer-editor";
import { users, profile, changeOwnPassword } from "@/server/modules/users";
import { resource } from "@/server/modules/resources";
import { servicePackageCatalogInNest } from "@/server/modules/service-package-catalog";
import { ticketSectionCatalogInNest } from "@/server/modules/ticket-section-catalog";
import { uploadFiles, multipartForm } from "@/server/modules/files";
import { productionCalendar } from "@/server/integrations/calendar";
import { externalResource } from "@/server/integrations/external-auth";
import { requirePermission, requireStaff } from "@/server/auth/session";
import {
  portalSnapshot,
  portalTicketConversation,
  portalProfile,
  completeEvent,
} from "@/server/modules/portal";
import { asset } from "@/server/modules/assets";
import { roles, userPermissions } from "@/server/modules/permissions";
import { transaction } from "@/server/db";
import {
  customerStatistics,
  spentTime,
  ticketSpent,
  statusCounts,
} from "@/server/modules/statistics";
import { jobs } from "@/server/modules/jobs";
import permissionCatalog from "@/server/auth/permission-catalog.json";
import { isHostAdmin } from "@/server/auth/session";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function legacyStaffTicketCreate(value: unknown) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const fields = value as Record<string, unknown>;
  return (
    ("creatorId" in fields || "CreatorId" in fields) &&
    ("ticketStatusId" in fields || "TicketStatusId" in fields)
  );
}

async function patchTicketInNest(request: Request, id: string, body: unknown) {
  const token = (await cookies()).get(sessionCookie)?.value;
  return proxyTicketPatch(request, id, body, token);
}

async function specialistWorkloadInNest(request: Request) {
  const token = (await cookies()).get(sessionCookie)?.value;
  return proxyNestRequest(request, ["specialists", "workload"], token);
}

async function ticketMessagesInNest(
  request: Request,
  id: string,
  child: string | undefined,
  body: unknown,
) {
  const token = (await cookies()).get(sessionCookie)?.value;
  return proxyNestRequest(
    request,
    ["tickets", id, "messages", ...(child ? [child] : [])],
    token,
    body,
  );
}

async function ticketReadInNest(
  request: Request,
  id: string,
  body: unknown,
  historyId?: string,
) {
  const token = (await cookies()).get(sessionCookie)?.value;
  return proxyNestRequest(
    request,
    historyId
      ? ["tickets", id, "history", historyId, "read"]
      : ["tickets", id, "read"],
    token,
    body,
  );
}

async function ticketHistoryInNest(
  request: Request,
  id: string,
  historyId?: string,
  body?: unknown,
) {
  const token = (await cookies()).get(sessionCookie)?.value;
  return proxyNestRequest(
    request,
    ["tickets", id, "history", ...(historyId ? [historyId] : [])],
    token,
    body,
  );
}

const handler = api(async (req, s) => {
  const parts = req.nextUrl.pathname
    .slice("/api/v1/".length)
    .split("/")
    .map(decodeURIComponent);
  const [module, id, action, child] = parts,
    method = req.method,
    q = req.nextUrl.searchParams;
  assert(parts.length <= 4, 404, "Маршрут не найден");
  const permitted = (methods: string[]) =>
    assert(methods.includes(method), 405, "Метод не поддерживается");
  if (
    ["contracts", "customers", "users", "employees", "roles"].includes(module)
  ) {
    assert(!child, 404, "Маршрут не найден");
    if (!id) permitted(["GET", "POST"]);
    else if (!action)
      permitted(
        module === "customers" && id === "new"
          ? ["POST"]
          : ["GET", "PATCH", "DELETE"],
      );
    else {
      const operations: Record<string, Record<string, string[]>> = {
        contracts: {
          statistics: ["GET"],
          packages: ["GET", "POST", "DELETE"],
          "replace-package": ["POST"],
          limits: ["POST"],
          tags: ["GET", "POST", "DELETE"],
        },
        customers: {
          statistics: ["GET"],
          users: ["GET"],
          events: ["GET"],
          packages: ["GET"],
          managers: ["GET"],
          manager: ["POST", "DELETE"],
          contacts: ["POST"],
          "edit-form": ["GET", "PATCH"],
        },
        users: {
          profile: ["GET", "POST", "PATCH"],
          password: ["POST"],
          roles: ["POST"],
          permissions: ["GET", "PUT"],
          active: ["POST"],
          avatar: ["GET", "POST"],
          "reveal-password": ["POST"],
        },
        employees: {
          profile: ["GET", "POST", "PATCH"],
          password: ["POST"],
          roles: ["POST"],
          permissions: ["GET", "PUT"],
          active: ["POST"],
          avatar: ["GET", "POST"],
          "reveal-password": ["POST"],
        },
        roles: { permissions: ["POST"] },
      };
      const methods = operations[module]?.[action];
      assert(methods, 404, "Операция не найдена");
      permitted(methods);
    }
  }
  if (module === "catalogs") {
    assert(id && !child, 404, "Маршрут не найден");
    permitted(
      action
        ? id === "answer-templates"
          ? ["GET", "PATCH", "PUT", "DELETE"]
          : ["GET", "PATCH", "DELETE"]
        : ["GET", "POST"],
    );
  }
  if (module === "notifications") {
    assert(!child, 404, "Маршрут не найден");
    permitted(action === "read" ? ["POST"] : ["GET"]);
  }
  if (module === "events") {
    assert(!action, 404, "Маршрут не найден");
    permitted(id ? ["GET", "PATCH", "DELETE"] : ["GET", "POST"]);
  }
  if (module === "stories") {
    assert(!action || action === "slides", 404, "Маршрут не найден");
    permitted(
      action === "slides"
        ? child
          ? ["GET", "PATCH", "DELETE"]
          : ["GET", "POST"]
        : id
          ? ["GET", "PATCH", "DELETE"]
          : ["GET", "POST"],
    );
  }
  if (
    module === "profile" &&
    id === "avatar" &&
    ["GET", "POST"].includes(method)
  )
    return asset(s, "avatar", method, req);
  if (module === "employees" && id && action === "avatar") {
    permitted(["GET", "POST"]);
    const token = (await cookies()).get(sessionCookie)?.value;
    const path = ["employees", "by-identity", id, "avatar"];
    if (method === "POST") return proxyNestMultipartRequest(req, path, token);
    return proxyNestRequest(req, path, token);
  }
  if (module === "users" && id && action === "avatar") {
    const token = (await cookies()).get(sessionCookie)?.value;
    const path = ["customers", "users", "by-identity", id, "avatar"];
    if (method === "POST") return proxyNestMultipartRequest(req, path, token);
    return proxyNestRequest(req, path, token);
  }
  if (
    module === "assets" &&
    id === "stories" &&
    ["GET", "POST"].includes(method)
  ) {
    const token = (await cookies()).get(sessionCookie)?.value;
    if (method === "POST") return proxyNestMultipartRequest(req, ["assets", "stories"], token);
    assert(action, 404, "Изображение отсутствует");
    return proxyNestRequest(req, ["assets", "stories", action], token);
  }
  const multipart = req.headers
    .get("content-type")
    ?.startsWith("multipart/form-data");
  if (
    method === "POST" &&
    multipart &&
    module === "tickets" &&
    id &&
    action === "reply"
  ) {
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestMultipartRequest(req, ["tickets", id, "reply"], token);
  }
  if (
    method === "POST" &&
    multipart &&
    module === "portal" &&
    id === "renewals"
  ) {
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestMultipartRequest(req, ["portal", "renewals"], token);
  }
  if (
    method === "POST" &&
    multipart &&
    !child &&
    module === "tickets" &&
    (!id || action === "draft")
  ) {
    if (id && action === "draft") {
      const token = (await cookies()).get(sessionCookie)?.value;
      return proxyNestMultipartRequest(req, ["tickets", id, "draft"], token);
    }
    const proxyRequest = req.clone();
    const form = await multipartForm(req),
      raw = form.get("data");
    assert(
      typeof raw === "string" && raw.length <= 2_000_000,
      400,
      "Нет данных операции",
    );
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      assert(false, 400, "Некорректный JSON");
    }
    if (!id && !s.tenantId && legacyStaffTicketCreate(data)) {
      const token = (await cookies()).get(sessionCookie)?.value;
      return proxyNestMultipartRequest(proxyRequest, ["tickets", "legacy-create"], token);
    }
    return transaction(async () => {
      const result = !id
        ? await createTicket(s, data)
        : await mutateTicket(s, id, action, data);
      const record = result as { Id: unknown },
        ticketId = !id ? String(record.Id) : id;
      if (form.getAll("files").length) await uploadFiles(s, ticketId, form);
      return result;
    });
  }
  if (module === "tickets" && action === "files") {
    const token = (await cookies()).get(sessionCookie)?.value;
    const path = ["tickets", id, "files", ...(child ? [child] : [])];
    if (!child && method === "POST")
      return proxyNestMultipartRequest(req, path, token);
    if (method === "GET") return proxyNestRequest(req, path, token);
    assert(false, 405, "Метод не поддерживается");
  }
  if (module === "tickets" && id && action === "pdf" && method === "GET") {
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestRequest(req, ["tickets", id, "pdf"], token);
  }
  if (
    module === "ticket-file" &&
    id === "pdf-file-stream" &&
    method === "GET"
  ) {
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestRequest(req, ["ticket-file", "pdf-file-stream"], token);
  }
  if (
    module === "tickets" &&
    id &&
    action === "draft" &&
    method === "POST"
  ) {
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestRequest(req, ["tickets", id, "draft"], token);
  }
  let body: unknown;
  if (!["GET", "HEAD", "DELETE"].includes(method)) {
    assert(
      Number(req.headers.get("content-length") ?? 0) <= 2_000_000,
      413,
      "Слишком большой запрос",
    );
    // Bound chunked bodies as well as requests with Content-Length.
    const reader = req.body?.getReader();
    let size = 0;
    const chunks: Uint8Array[] = [];
    if (reader)
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.byteLength;
          assert(size <= 2_000_000, 413, "Слишком большой запрос");
          chunks.push(part.value);
        }
      } catch (e) {
        await reader.cancel();
        throw e;
      }
    if (size)
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        assert(false, 400, "Некорректный JSON");
      }
  } else if (
    method === "DELETE" &&
    ["packages", "manager", "tags"].includes(action)
  )
    body = Object.fromEntries(q);
  if (module === "ticket-hours-spent-history") {
    const token = (await cookies()).get(sessionCookie)?.value;
    if (id === "to-list-constraint-types" && method === "GET" && !action)
      return proxyNestRequest(
        req,
        ["ticket-hours-spent-history", "to-list-constraint-types"],
        token,
      );
    if (
      id === "to-list-ticket-range-by-ticket-id" &&
      method === "GET" &&
      action
    )
      return proxyNestRequest(
        req,
        ["ticket-hours-spent-history", id, action],
        token,
      );
    if (
      id === "to-list-display-constraint-types-contract-id" &&
      method === "GET" &&
      action
    )
      return proxyNestRequest(
        req,
        ["ticket-hours-spent-history", id, action],
        token,
      );
    if (id === "set-spent-time" && method === "POST")
      return proxyNestRequest(
        req,
        ["ticket-hours-spent-history", "set-spent-time"],
        token,
        body,
      );
    assert(false, 404, "Маршрут не найден");
  }
  if (module === "tags") {
    const token = (await cookies()).get(sessionCookie)?.value;
    if (id === "popular-by-ticket-tag" && method === "GET")
      return proxyNestRequest(req, ["tags", "popular-by-ticket-tag"], token);
    if (id === "tag" && method === "POST")
      return proxyNestRequest(req, ["tags"], token, body);
    if (id === "tag-in-ticket" && method === "POST") {
      assert(
        typeof body === "object" && body !== null && !Array.isArray(body),
        400,
        "Некорректные данные тега",
      );
      const input = body as Record<string, unknown>;
      const ticketId = String(input.TicketId ?? input.ticketId ?? "");
      const name = input.TagName ?? input.tagName ?? input.name;
      return proxyNestRequest(req, ["tickets", ticketId, "tags"], token, {
        name,
      });
    }
    if (id === "tag-in-ticket" && method === "DELETE") {
      const ticketId = q.get("ticketId") ?? "";
      const tagId = q.get("tagId") ?? "";
      return proxyNestRequest(req, ["tickets", ticketId, "tags", tagId], token);
    }
    assert(false, 404, "Маршрут не найден");
  }
  if (module === "customers" && id && action === "managers") {
    if (method === "GET") {
      if (s.tenantId) assert(s.tenantId === id, 404, "Организация не найдена");
      else requirePermission(s, "CustomerManagement.Get");
      requirePermission(s, "ManagerManagement.Get");
      const token = (await cookies()).get(sessionCookie)?.value;
      return proxyNestRequest(req, ["customers", id, "managers"], token, body);
    }
  }
  if (module === "customers" && id && action === "manager") {
    requireStaff(s);
    requirePermission(s, "CustomerManagement.Edit");
    const managerId = z
      .string()
      .uuid()
      .parse(
        (body as { managerId?: unknown } | undefined)?.managerId ??
          q.get("managerId"),
      );
    requirePermission(
      s,
      method === "DELETE"
        ? "ManagerManagement.Delete"
        : "ManagerManagement.Create",
    );
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestRequest(
      req,
      [
        "customers",
        id,
        "managers",
        ...(method === "DELETE" ? [managerId] : []),
      ],
      token,
      method === "DELETE" ? undefined : { managerId },
    );
  }
  if (module === "users" && id && action === "active" && method === "POST") {
    const token = (await cookies()).get(sessionCookie)?.value;
    const updateRequest = new Request(req.url, {
      method: "PUT",
      headers: req.headers,
      signal: req.signal,
    });
    return proxyNestRequest(
      updateRequest,
      ["users", "customer-profiles", id, "active"],
      token,
      body,
    );
  }
  if (module === "users" && id && action === "profile") {
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestRequest(
      req,
      ["users", "by-identity", id, "profile"],
      token,
      body,
    );
  }
  if (module === "tickets" && id && action === "reply" && method === "POST") {
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestRequest(req, ["tickets", id, "reply"], token, body);
  }
  if (module === "portal" && id === "renewals" && method === "POST") {
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestRequest(req, ["portal", "renewals"], token, body);
  }
  if (module === "me" && method === "GET" && !id) return s;
  if (module === "permissions" && method === "GET" && !id) {
    assert(
      isHostAdmin(s) ||
        s.permissions.some((permission) =>
          [
            "AbpIdentity.Roles.ManagePermissions",
            "AbpIdentity.Users.ManagePermissions",
          ].includes(permission),
        ),
      403,
      "Недостаточно прав",
    );
    return permissionCatalog;
  }
  if (module === "identities" && method === "GET" && !id) {
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestRequest(req, ["users", "identity-directory"], token);
  }
  if (module === "profile" && id === "password" && !action && method === "POST")
    return changeOwnPassword(s, body);
  if (
    module === "jobs" &&
    ((!id && method === "GET") ||
      (id && action === "retry" && method === "POST"))
  )
    return jobs(s, id, method, q);
  if (module === "specialists" && id === "workload" && method === "GET")
    return specialistWorkloadInNest(req);
  if (module === "specialists" && method === "GET" && !id) {
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestRequest(req, ["specialists"], token);
  }
  if (
    (module === "tickets" || module === "contracts") &&
    id &&
    action === "tags"
  ) {
    const token = (await cookies()).get(sessionCookie)?.value;
    if (module === "tickets") {
      if (method === "GET" && !child)
        return proxyNestRequest(req, ["tickets", id, "tags"], token);
      if (method === "POST" && !child)
        return proxyNestRequest(req, ["tickets", id, "tags"], token, body);
      if (method === "DELETE") {
        const tagId = child ?? q.get("tagId") ?? "";
        return proxyNestRequest(req, ["tickets", id, "tags", tagId], token);
      }
    } else {
      if (method === "GET" && !child)
        return proxyNestRequest(req, ["contracts", id, "tags"], token);
      if (method === "POST" && !child)
        return proxyNestRequest(req, ["contracts", id, "tags"], token, body);
      if (method === "DELETE") {
        const tagId = child ?? q.get("tagId") ?? "";
        return proxyNestRequest(req, ["contracts", id, "tags", tagId], token);
      }
    }
    assert(false, 405, "Метод не поддерживается");
  }
  if (module === "ticket-status") {
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestRequest(req, [module, ...parts.slice(1)], token);
  }
  if (module === "tickets") {
    if (id === "status-counts" && !action && method === "GET")
      return statusCounts(s, q);
    if (!id) {
      assert(!action, 404, "Маршрут не найден");
      if (method === "GET") return listTickets(s, q);
      if (method === "POST") {
        if (!s.tenantId && legacyStaffTicketCreate(body)) {
          const token = (await cookies()).get(sessionCookie)?.value;
          return proxyNestRequest(req, ["tickets", "legacy-create"], token, body);
        }
        return createTicket(s, body);
      }
    } else if (!action) {
      if (method === "GET") return ticketDetails(s, id);
      if (method === "PATCH") return patchTicketInNest(req, id, body);
      if (method === "DELETE") return deleteTicket(s, id);
    } else if (
      action === "messages" &&
      (child
        ? method === "GET" && ["count", "exists"].includes(child)
        : ["GET", "POST"].includes(method))
    )
      return ticketMessagesInNest(req, id, child, body);
    else if (action === "read" && method === "POST")
      return ticketReadInNest(req, id, body);
    else if (
      action === "history" &&
      ["GET", "PATCH", "DELETE"].includes(method)
    )
      return ticketHistoryInNest(req, id, child, body);
    else if (action === "read-history" && child && method === "POST")
      return ticketReadInNest(req, id, body, child);
    else if (action === "spent" && method === "POST")
      return spentTime(s, id, body);
    else if (action === "spent" && method === "GET") return ticketSpent(s, id);
    else if (!child && method === "POST")
      return mutateTicket(s, id, action, body);
    assert(false, 405, "Метод не поддерживается");
  }
  if (module === "customers" && id === "new" && !action && method === "POST")
    return customerEditor(s, undefined, method, body);
  if (
    module === "customers" &&
    id &&
    action === "edit-form" &&
    ["GET", "PATCH"].includes(method)
  )
    return customerEditor(s, id, method, body);
  if (
    (module === "users" || module === "employees") &&
    id &&
    action === "permissions"
  )
    return userPermissions(s, id, method, body);
  if (module === "portal") {
    if (!id && method === "GET") return portalSnapshot(s);
    if (id === "tickets" && action && child === "conversation" && method === "GET")
      return portalTicketConversation(s, action);
    if (id === "profile" && method === "PATCH") return portalProfile(s, body);
    if (id === "events" && action && method === "POST")
      return completeEvent(s, action, body);
    assert(false, 405, "Метод не поддерживается");
  }
  if (
    module === "contracts" &&
    ["active", "first-active"].includes(id) &&
    !action &&
    method === "GET"
  ) {
    const filter = new URLSearchParams(q);
    filter.set("active", "true");
    filter.set("activePolicy", "public");
    filter.set("sort", "start");
    filter.set("direction", "desc");
    if (id === "first-active") filter.set("take", "1");
    const result = (await contracts(
      s,
      undefined,
      undefined,
      "GET",
      undefined,
      filter,
    )) as { items: unknown[] };
    return id === "first-active" ? (result.items[0] ?? null) : result;
  }
  if (module === "contracts") return contracts(s, id, action, method, body, q);
  if (module === "roles") return roles(s, id, action, method, body, q);
  if (module === "customers" && id && action === "statistics")
    return customerStatistics(s, id);
  if (module === "customers") return customers(s, id, action, method, body, q);
  if (module === "users" && id === "birthdays" && method === "GET") {
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestRequest(req, ["users", "birthdays"], token);
  }
  if (
    (module === "users" || module === "employees") &&
    id &&
    action === "reveal-password"
  ) {
    const token = (await cookies()).get(sessionCookie)?.value;
    const readRequest = new Request(req.url, {
      method: "GET",
      headers: req.headers,
      signal: req.signal,
    });
    const path =
      module === "employees"
        ? ["employees", id, "password"]
        : ["users", "customer-profiles", id, "password"];
    return proxyNestRequest(readRequest, path, token);
  }
  if (module === "users" || module === "employees")
    return users(s, id, action, method, body, q, module === "employees");
  if (module === "profile" && !id && ["GET", "PATCH"].includes(method))
    return profile(s, method, body);
  if (module === "catalogs" && id === "answer-templates" && !child) {
    const token = (await cookies()).get(sessionCookie)?.value;
    const upstreamUrl = new URL(req.url);
    if (upstreamUrl.searchParams.has("skip")) {
      upstreamUrl.searchParams.set(
        "skipCount",
        upstreamUrl.searchParams.get("skip") ?? "0",
      );
      upstreamUrl.searchParams.delete("skip");
    }
    if (upstreamUrl.searchParams.has("take")) {
      upstreamUrl.searchParams.set(
        "maxResultCount",
        upstreamUrl.searchParams.get("take") ?? "10",
      );
      upstreamUrl.searchParams.delete("take");
    }
    const upstreamRequest = new Request(upstreamUrl, {
      method: req.method,
      headers: req.headers,
      signal: req.signal,
    });
    return proxyNestRequest(
      upstreamRequest,
      method === "GET" && !action
        ? ["catalogs", "answer-templates"]
        : ["answer-templates", ...(action ? [action] : [])],
      token,
      body,
    );
  }
  if (module === "catalogs" && id === "service-packages" && !child)
    return servicePackageCatalogInNest(
      req,
      action,
      method,
      body,
      (await cookies()).get(sessionCookie)?.value,
    );
  if (module === "catalogs" && id === "ticket-sections" && !child) {
    if (method === "GET" && !s.tenantId) {
      requireStaff(s);
      requirePermission(s, "TicketSection.Get");
    }
    return ticketSectionCatalogInNest(
      req,
      action,
      method,
      body,
      (await cookies()).get(sessionCookie)?.value,
    );
  }
  if (module === "catalogs" && id && !child)
    return resource(s, id, action, method, body, q);
  if (module === "events" && !action) {
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestRequest(req, ["events", ...(id ? [id] : [])], token, body);
  }
  if (module === "notifications") {
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestRequest(
      req,
      ["notifications", ...(id ? [id] : []), ...(action ? [action] : [])],
      token,
      body,
    );
  }
  if (module === "stories" && (!action || action === "slides")) {
    const token = (await cookies()).get(sessionCookie)?.value;
    const path = ["stories", ...(id ? [id] : [])];
    if (action === "slides") {
      path.push("slides");
      if (child && child !== "new") path.push(child);
    }
    return proxyNestRequest(req, path, token, body);
  }
  if (module === "reports" && id && method === "GET") {
    assert(!action && !child, 404, "Маршрут отчёта не найден");
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestRequest(req, ["reports", id], token);
  }
  if (module === "calendar" && method === "GET") {
    requirePermission(s, "Calendar.Get");
    return productionCalendar(
      z.string().parse(q.get("start")),
      z.string().parse(q.get("end")),
    );
  }
  if (module === "content" && id && method === "GET") {
    const token = (await cookies()).get(sessionCookie)?.value;
    return proxyNestRequest(req, ["content", id], token);
  }
  if (module === "legacy-content" && id && method === "GET") {
    const token = (await cookies()).get(sessionCookie)?.value;
    const legacyUrl = new URL(req.url);
    if (
      !legacyUrl.searchParams.has("take") &&
      !legacyUrl.searchParams.has("maxResultCount")
    ) {
      legacyUrl.searchParams.set("take", "30");
    }
    return proxyNestRequest(new Request(legacyUrl, req), ["bk-content", id], token);
  }
  if (module === "external-resource" && method === "GET")
    return Response.redirect(
      externalResource(
        s,
        z.string().url().parse(q.get("source")),
        z.string().parse(q.get("resourceId")),
      ),
    );
  assert(false, 404, "Маршрут не найден");
});
export {
  handler as GET,
  handler as POST,
  handler as PUT,
  handler as PATCH,
  handler as DELETE,
};

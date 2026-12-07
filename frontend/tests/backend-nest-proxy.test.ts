import assert from "node:assert/strict";
import { test } from "node:test";
import { AppError } from "../src/server/errors";
import {
  proxyNestMultipartRequest,
  proxyNestRequest,
  proxyLegacyEmployeeAvatar,
  proxyLegacyAvatarImage,
  proxyLegacyStoryAsset,
  proxyPublicNestRequest,
  proxyTicketPatch,
} from "../src/server/nest-proxy";
import { servicePackageCatalogInNest } from "../src/server/modules/service-package-catalog";
import { ticketSectionCatalogInNest } from "../src/server/modules/ticket-section-catalog";
import { isAllowedAuthenticatedAuthRoute } from "../src/server/modules/auth-proxy-policy";

const token = "a".repeat(64);

test("legacy EmployeeAvatar controller URL keeps query semantics and response cache", async () => {
  let requestUrl = "";
  const body = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const response = await proxyLegacyEmployeeAvatar(
    new Request(
      "https://app.example/EmployeeAvatar/Avatar?employeeId=employee-id&indentityUserId=identity-id",
    ),
    token,
    "http://127.0.0.1:3002/api",
    async (input) => {
      requestUrl = String(input);
      return new Response(body, {
        headers: { "Content-Type": "application/octet-stream" },
      });
    },
  );

  assert.equal(
    requestUrl,
    "http://127.0.0.1:3002/api/employee-avatar/avatar?employeeId=employee-id&indentityUserId=identity-id",
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/octet-stream");
  assert.equal(response.headers.get("cache-control"), "public, max-age=180");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), body);
});

test("authenticated Nest proxy only opens the current identity and self-service two-factor routes", () => {
  assert.equal(isAllowedAuthenticatedAuthRoute(["auth", "me"], "GET"), true);
  assert.equal(isAllowedAuthenticatedAuthRoute(["auth", "me"], "POST"), false);
  assert.equal(isAllowedAuthenticatedAuthRoute(["auth", "two-factor"], "GET"), true);
  for (const action of ["setup", "enable", "disable", "recovery-codes"]) {
    assert.equal(
      isAllowedAuthenticatedAuthRoute(["auth", "two-factor", action], "POST"),
      true,
    );
    assert.equal(
      isAllowedAuthenticatedAuthRoute(["auth", "two-factor", action], "GET"),
      false,
    );
  }
  assert.equal(isAllowedAuthenticatedAuthRoute(["auth", "login"], "POST"), false);
  assert.equal(isAllowedAuthenticatedAuthRoute(["auth", "unknown"], "GET"), false);
  assert.equal(isAllowedAuthenticatedAuthRoute(["employees"], "GET"), true);
});

test("authenticated Nest proxy forwards only localization headers and cookies", async () => {
  let requestInit: RequestInit | undefined;
  await proxyNestRequest(
    new Request("https://app.example/api/nest/customers/editor?culture=en", {
      method: "POST",
      headers: {
        "Accept-Language": "en-US,en;q=0.9",
        Cookie: "session=secret; .AspNetCore.Culture=c%3Den%7Cuic%3Den",
      },
      body: "{}",
    }),
    ["customers", "editor"],
    token,
    {},
    "http://127.0.0.1:3002/api",
    async (_input, init) => {
      requestInit = init;
      return Response.json({ id: "customer-id" });
    },
  );

  assert.deepEqual(requestInit?.headers, {
    Authorization: `Bearer ${token}`,
    "Accept-Language": "en-US,en;q=0.9",
    Cookie: ".AspNetCore.Culture=c%3Den%7Cuic%3Den",
    "Content-Type": "application/json",
  });
});

test("service package catalog compatibility route uses Nest paging and legacy DTO casing", async () => {
  let requestUrl = "";
  const response = await servicePackageCatalogInNest(
    new Request("https://app.example/api/v1/catalogs/service-packages?skip=10&take=25"),
    undefined,
    "GET",
    undefined,
    token,
    "http://127.0.0.1:3002/api",
    async (input) => {
      requestUrl = String(input);
      return Response.json({
        totalCount: 30,
        items: [{ id: "package-id", name: "Пакет", style: "teal" }],
      });
    },
  );

  assert.equal(
    requestUrl,
    "http://127.0.0.1:3002/api/service-packages?skipCount=10&maxResultCount=25&sorting=id+asc",
  );
  assert.deepEqual(await response.json(), {
    totalCount: 30,
    items: [{ Id: "package-id", Name: "Пакет", Style: "teal" }],
  });
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("service package catalog compatibility route maps legacy PATCH payloads to Nest PUT", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const response = await servicePackageCatalogInNest(
    new Request("https://app.example/api/v1/catalogs/service-packages/package-id", {
      method: "PATCH",
    }),
    "package-id",
    "PATCH",
    { Name: "Новое имя", Style: "green" },
    token,
    "http://127.0.0.1:3002/api",
    async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return Response.json({ id: "package-id", name: "Новое имя", style: "green" });
    },
  );

  assert.equal(requestUrl, "http://127.0.0.1:3002/api/service-packages/package-id");
  assert.equal(requestInit?.method, "PUT");
  assert.equal(requestInit?.body, JSON.stringify({ name: "Новое имя", style: "green" }));
  assert.deepEqual(await response.json(), {
    Id: "package-id",
    Name: "Новое имя",
    Style: "green",
  });
});

test("ticket section compatibility route preserves the catalog response and maps legacy PATCH to Nest PUT", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const response = await ticketSectionCatalogInNest(
    new Request("https://app.example/api/v1/catalogs/ticket-sections/section-id", {
      method: "PATCH",
    }),
    "section-id",
    "PATCH",
    { Name: "Раздел изменён" },
    token,
    "http://127.0.0.1:3002/api",
    async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return Response.json({ Id: "section-id", Name: "Раздел изменён" });
    },
  );

  assert.equal(requestUrl, "http://127.0.0.1:3002/api/ticket-sections/section-id");
  assert.equal(requestInit?.method, "PUT");
  assert.equal(requestInit?.body, JSON.stringify({ name: "Раздел изменён" }));
  assert.deepEqual(await response.json(), {
    Id: "section-id",
    Name: "Раздел изменён",
  });
});

test("ticket section compatibility route preserves the legacy page and ID ordering", async () => {
  let requestUrl = "";
  const response = await ticketSectionCatalogInNest(
    new Request("https://app.example/api/v1/catalogs/ticket-sections?skip=1&take=1"),
    undefined,
    "GET",
    undefined,
    token,
    "http://127.0.0.1:3002/api",
    async (input) => {
      requestUrl = String(input);
      return Response.json({
        totalCount: 3,
        items: [
          { Id: "00000000-0000-0000-0000-000000000003", Name: "Третий" },
          { Id: "00000000-0000-0000-0000-000000000001", Name: "Первый" },
          { Id: "00000000-0000-0000-0000-000000000002", Name: "Второй" },
        ],
      });
    },
  );

  assert.equal(requestUrl, "http://127.0.0.1:3002/api/ticket-sections?skip=1&take=1");
  assert.deepEqual(await response.json(), {
    totalCount: 3,
    items: [{ Id: "00000000-0000-0000-0000-000000000002", Name: "Второй" }],
  });
});

test("ticket patch proxy forwards the shared session and preserves the Nest response", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const responseBody = JSON.stringify({ Id: "42", Subject: "Обновлено" });
  const response = await proxyTicketPatch(
    new Request("https://app.example/api/v1/tickets/42", { method: "PATCH" }),
    "42",
    { subject: "Обновлено" },
    token,
    "http://127.0.0.1:3002/api/",
    async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return new Response(responseBody, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  );

  assert.equal(requestUrl, "http://127.0.0.1:3002/api/tickets/42");
  assert.equal(requestInit?.method, "PATCH");
  assert.equal(
    (requestInit?.headers as Record<string, string>).Authorization,
    `Bearer ${token}`,
  );
  assert.equal(requestInit?.body, JSON.stringify({ subject: "Обновлено" }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.equal(await response.text(), responseBody);
});

test("ticket patch proxy rejects missing or invalid cookie tokens before calling Nest", async () => {
  let called = false;
  await assert.rejects(
    proxyTicketPatch(
      new Request("https://app.example/api/v1/tickets/42", { method: "PATCH" }),
      "42",
      {},
      "invalid",
      "http://127.0.0.1:3002/api",
      async () => {
        called = true;
        return new Response(null);
      },
    ),
    (error: unknown) => error instanceof AppError && error.status === 401,
  );
  assert.equal(called, false);
});

test("ticket patch proxy maps an unavailable Nest API to 503", async () => {
  await assert.rejects(
    proxyTicketPatch(
      new Request("https://app.example/api/v1/tickets/42", { method: "PATCH" }),
      "42",
      {},
      token,
      "http://127.0.0.1:3002/api",
      async () => {
        throw new TypeError("connection refused");
      },
    ),
    (error: unknown) => error instanceof AppError && error.status === 503,
  );
});

test("legacy ContentFile story URL proxies authenticated binary and keeps the old MIME type", async () => {
  const id = "c0d8a2c2-3725-4c55-999f-55e11dce7921";
  let requestUrl = "";
  const response = await proxyLegacyStoryAsset(
    new Request(`https://app.example/api/content/stories/${id}`),
    id,
    token,
    "http://127.0.0.1:3002/api",
    async (input, init) => {
      requestUrl = String(input);
      assert.equal(
        (init?.headers as Record<string, string>).Authorization,
        `Bearer ${token}`,
      );
      return new Response("story-image", {
        headers: { "Content-Type": "image/webp" },
      });
    },
  );

  assert.equal(requestUrl, `http://127.0.0.1:3002/api/assets/stories/${id}`);
  assert.equal(response.headers.get("content-type"), "image/jpeg");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(await response.text(), "story-image");
});

test("legacy ContentFile story URL rejects malformed IDs before proxying", async () => {
  let called = false;
  await assert.rejects(
    proxyLegacyStoryAsset(
      new Request("https://app.example/api/content/stories/not-a-guid"),
      "not-a-guid",
      token,
      "http://127.0.0.1:3002/api",
      async () => {
        called = true;
        return new Response(null);
      },
    ),
    (error: unknown) => error instanceof AppError && error.status === 400,
  );
  assert.equal(called, false);
});

test("legacy avatar routes proxy tenant file and employee IDs through the expected asset paths", async () => {
  const fileId = "c0d8a2c2-3725-4c55-999f-55e11dce7921";
  const employeeId = "f96d70ba-c91c-4f4d-bb11-1c9a15d4cacc";
  const paths: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    paths.push(String(input));
    assert.equal(
      (init?.headers as Record<string, string>).Authorization,
      `Bearer ${token}`,
    );
    return new Response("avatar-image", {
      headers: { "Content-Type": "image/webp" },
    });
  };

  const fileResponse = await proxyLegacyAvatarImage(
    new Request(`https://app.example/avatar/image?fileId=${fileId}`),
    ["assets", "public"],
    fileId,
    token,
    "http://127.0.0.1:3002/api",
    fetcher,
  );
  const employeeResponse = await proxyLegacyAvatarImage(
    new Request(`https://app.example/publicavatar/image?responsibleId=${employeeId}`),
    ["assets", "public-avatar"],
    employeeId,
    token,
    "http://127.0.0.1:3002/api",
    fetcher,
  );

  assert.deepEqual(paths, [
    `http://127.0.0.1:3002/api/assets/public/${fileId}?fileId=${fileId}`,
    `http://127.0.0.1:3002/api/assets/public-avatar/${employeeId}?responsibleId=${employeeId}`,
  ]);
  assert.equal(fileResponse.headers.get("content-type"), "image/jpeg");
  assert.equal(employeeResponse.headers.get("content-type"), "image/jpeg");
  assert.equal(await fileResponse.text(), "avatar-image");
  assert.equal(await employeeResponse.text(), "avatar-image");
});

test("legacy avatar proxy rejects invalid IDs without contacting Nest", async () => {
  let called = false;
  await assert.rejects(
    proxyLegacyAvatarImage(
      new Request("https://app.example/avatar/image?fileId=invalid"),
      ["assets", "public"],
      "invalid",
      token,
      "http://127.0.0.1:3002/api",
      async () => {
        called = true;
        return new Response(null);
      },
    ),
    (error: unknown) => error instanceof AppError && error.status === 400,
  );
  assert.equal(called, false);
});

test("public Nest proxy forwards recovery POST without a session cookie", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const body = { userName: "user@example.test", tenant: "Tenant A" };
  const response = await proxyPublicNestRequest(
    new Request("https://app.example/api/auth/forgot-password", {
      method: "POST",
    }),
    ["auth", "forgot-password"],
    body,
    "http://127.0.0.1:3002/api",
    async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return Response.json({ ok: true, message: "Если аккаунт найден, письмо отправлено." });
    },
  );

  assert.equal(requestUrl, "http://127.0.0.1:3002/api/auth/forgot-password");
  assert.equal(requestInit?.method, "POST");
  assert.deepEqual(requestInit?.headers, { "Content-Type": "application/json" });
  assert.equal(requestInit?.body, JSON.stringify(body));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    ok: true,
    message: "Если аккаунт найден, письмо отправлено.",
  });
});

test("public Nest proxy rejects methods and routes outside the public caller", async () => {
  let called = false;
  await assert.rejects(
    proxyPublicNestRequest(
      new Request("https://app.example/api/auth/forgot-password", {
        method: "GET",
      }),
      ["auth", "forgot-password"],
      {},
      "http://127.0.0.1:3002/api",
      async () => {
        called = true;
        return new Response(null);
      },
    ),
    (error: unknown) => error instanceof AppError && error.status === 405,
  );
  assert.equal(called, false);

  await assert.rejects(
    proxyPublicNestRequest(
      new Request("https://app.example/api/auth/forgot-password", {
        method: "POST",
      }),
      ["auth", "..", "logout-all"],
      {},
      "http://127.0.0.1:3002/api",
      async () => {
        called = true;
        return new Response(null);
      },
    ),
    (error: unknown) => error instanceof AppError && error.status === 400,
  );
  assert.equal(called, false);
});

test("external resource proxy preserves the redirect target and referrer policy", async () => {
  let requestUrl = "";
  const response = await proxyNestRequest(
    new Request(
      "https://app.example/custom-account/AuthorizeResource?resId=resource&source=https%3A%2F%2Flibrary.example%2Fopen",
    ),
    ["custom-account", "AuthorizeResource"],
    token,
    undefined,
    "http://127.0.0.1:3002/api",
    async (input) => {
      requestUrl = String(input);
      return new Response(null, {
        status: 302,
        headers: {
          Location: "https://library.example/open?token=signed.jwt.value",
          "Referrer-Policy": "no-referrer",
        },
      });
    },
  );

  assert.equal(
    requestUrl,
    "http://127.0.0.1:3002/api/custom-account/AuthorizeResource?resId=resource&source=https%3A%2F%2Flibrary.example%2Fopen",
  );
  assert.equal(response.status, 302);
  assert.equal(
    response.headers.get("location"),
    "https://library.example/open?token=signed.jwt.value",
  );
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
});

test("workload proxy preserves query bounds and uses the same Nest session", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const response = await proxyNestRequest(
    new Request(
      "https://app.example/api/v1/specialists/workload?start=2026-01-01T00%3A00%3A00Z&end=2026-02-01T00%3A00%3A00Z",
    ),
    ["specialists", "workload"],
    token,
    undefined,
    "http://127.0.0.1:3002/api",
    async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return Response.json([{ Id: "specialist-id", CountTicketTake: 2 }]);
    },
  );

  assert.equal(
    requestUrl,
    "http://127.0.0.1:3002/api/specialists/workload?start=2026-01-01T00%3A00%3A00Z&end=2026-02-01T00%3A00%3A00Z",
  );
  assert.equal(requestInit?.method, "GET");
  assert.equal(
    (requestInit?.headers as Record<string, string>).Authorization,
    `Bearer ${token}`,
  );
  assert.equal("body" in (requestInit ?? {}), false);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), [
    { Id: "specialist-id", CountTicketTake: 2 },
  ]);
});

test("legacy Posts API proxy sends articles and paging query to Nest", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const response = await proxyNestRequest(
    new Request("https://app.example/api/v1/content/articles?page=2&take=5"),
    ["content", "articles"],
    token,
    undefined,
    "http://127.0.0.1:3002/api",
    async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return Response.json({ totalCount: 1, items: [{ Id: 42, Title: "Article" }] });
    },
  );

  assert.equal(requestUrl, "http://127.0.0.1:3002/api/content/articles?page=2&take=5");
  assert.equal(requestInit?.method, "GET");
  assert.equal(
    (requestInit?.headers as Record<string, string>).Authorization,
    `Bearer ${token}`,
  );
  assert.deepEqual(await response.json(), {
    totalCount: 1,
    items: [{ Id: 42, Title: "Article" }],
  });
});

test("message proxy forwards the ticket route, paging query, body and shared session", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const response = await proxyNestRequest(
    new Request(
      "https://app.example/api/v1/tickets/42/messages?skipCount=10&maxResultCount=10&sorting=CreationTime%20ASC",
      { method: "POST" },
    ),
    ["tickets", "42", "messages"],
    token,
    { comment: "Ответ" },
    "http://127.0.0.1:3002/api",
    async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return Response.json(
        { Comment: "Ответ", CreatorId: "user-id" },
        { status: 201 },
      );
    },
  );

  assert.equal(
    requestUrl,
    "http://127.0.0.1:3002/api/tickets/42/messages?skipCount=10&maxResultCount=10&sorting=CreationTime%20ASC",
  );
  assert.equal(requestInit?.method, "POST");
  assert.equal(
    (requestInit?.headers as Record<string, string>).Authorization,
    `Bearer ${token}`,
  );
  assert.equal(requestInit?.body, JSON.stringify({ comment: "Ответ" }));
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), {
    Comment: "Ответ",
    CreatorId: "user-id",
  });
});

test("history read proxy supports the Nest route and preserves the session", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const response = await proxyNestRequest(
    new Request(
      "https://app.example/api/v1/tickets/42/read-history/history-id",
      {
        method: "POST",
      },
    ),
    ["tickets", "42", "history", "history-id", "read"],
    token,
    undefined,
    "http://127.0.0.1:3002/api",
    async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return Response.json({ ReadBySpecialistDate: "2026-12-01T10:00:00Z" });
    },
  );

  assert.equal(
    requestUrl,
    "http://127.0.0.1:3002/api/tickets/42/history/history-id/read",
  );
  assert.equal(requestInit?.method, "POST");
  assert.equal(
    (requestInit?.headers as Record<string, string>).Authorization,
    `Bearer ${token}`,
  );
  assert.equal(response.status, 200);
});

test("history page proxy preserves ABP paging and sorting parameters", async () => {
  let requestUrl = "";
  const response = await proxyNestRequest(
    new Request(
      "https://app.example/api/v1/tickets/42/history?skipCount=10&maxResultCount=10&sorting=CreationTime%20DESC",
    ),
    ["tickets", "42", "history"],
    token,
    undefined,
    "http://127.0.0.1:3002/api",
    async (input) => {
      requestUrl = String(input);
      return Response.json({ items: [], totalCount: 0 });
    },
  );

  assert.equal(
    requestUrl,
    "http://127.0.0.1:3002/api/tickets/42/history?skipCount=10&maxResultCount=10&sorting=CreationTime%20DESC",
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { items: [], totalCount: 0 });
});

test("ticket PDF proxy preserves inline print disposition and query", async () => {
  let requestUrl = "";
  const response = await proxyNestRequest(
    new Request("https://app.example/api/v1/tickets/42/pdf?inline=true"),
    ["tickets", "42", "pdf"],
    token,
    undefined,
    "http://127.0.0.1:3002/api",
    async (input) => {
      requestUrl = String(input);
      return new Response("%PDF-test", {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": 'inline; filename="ticket-42.pdf"',
        },
      });
    },
  );

  assert.equal(
    requestUrl,
    "http://127.0.0.1:3002/api/tickets/42/pdf?inline=true",
  );
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.equal(
    response.headers.get("content-disposition"),
    'inline; filename="ticket-42.pdf"',
  );
  assert.equal(await response.text(), "%PDF-test");
});

test("multipart file proxy preserves boundary, payload, query and shared session", async () => {
  const form = new FormData();
  form.append("historyId", "history-id");
  form.append("files", new Blob(["attachment bytes"]), "note.txt");
  const incoming = new Request(
    "https://app.example/api/v1/tickets/42/files?scope=history",
    { method: "POST", body: form },
  );
  const expectedBody = new TextDecoder().decode(
    await incoming.clone().arrayBuffer(),
  );
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const response = await proxyNestMultipartRequest(
    incoming,
    ["tickets", "42", "files"],
    token,
    "http://127.0.0.1:3002/api",
    async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return Response.json([{ Id: "file-id" }], {
        status: 201,
        headers: { "Content-Disposition": 'attachment; filename="result"' },
      });
    },
  );

  assert.equal(
    requestUrl,
    "http://127.0.0.1:3002/api/tickets/42/files?scope=history",
  );
  const headers = requestInit?.headers as Record<string, string>;
  assert.equal(headers.Authorization, `Bearer ${token}`);
  assert.match(headers["Content-Type"]!, /^multipart\/form-data; boundary=/);
  assert.equal(
    new TextDecoder().decode(requestInit?.body as ArrayBuffer),
    expectedBody,
  );
  assert.equal(response.status, 201);
  assert.equal(
    response.headers.get("content-disposition"),
    'attachment; filename="result"',
  );
  assert.deepEqual(await response.json(), [{ Id: "file-id" }]);
});

test("multipart file proxy rejects non-multipart requests and invalid sessions", async () => {
  let called = false;
  await assert.rejects(
    proxyNestMultipartRequest(
      new Request("https://app.example/api/v1/tickets/42/files", {
        method: "POST",
      }),
      ["tickets", "42", "files"],
      token,
      "http://127.0.0.1:3002/api",
      async () => {
        called = true;
        return new Response(null);
      },
    ),
    (error: unknown) => error instanceof AppError && error.status === 415,
  );
  await assert.rejects(
    proxyNestMultipartRequest(
      new Request("https://app.example/api/v1/tickets/42/files", {
        method: "POST",
        body: new FormData(),
      }),
      ["tickets", "42", "files"],
      "invalid",
      "http://127.0.0.1:3002/api",
      async () => {
        called = true;
        return new Response(null);
      },
    ),
    (error: unknown) => error instanceof AppError && error.status === 401,
  );
  assert.equal(called, false);
});

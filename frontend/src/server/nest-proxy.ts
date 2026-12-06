import { AppError, assert } from "./errors";

function localizationHeaders(request: Request) {
  const headers: Record<string, string> = {};
  const acceptLanguage = request.headers.get("accept-language");
  if (acceptLanguage) headers["Accept-Language"] = acceptLanguage;

  const cultureCookies = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((cookie) => cookie.trim())
    .filter((cookie) =>
      cookie.startsWith(".AspNetCore.Culture=") ||
      cookie.startsWith("Abp.Localization.CultureName="),
    );
  if (cultureCookies.length) headers.Cookie = cultureCookies.join("; ");
  return headers;
}

export async function proxyNestRequest(
  request: Request,
  path: string[],
  token: string | undefined,
  body?: unknown,
  apiBase = process.env.NEST_API_BASE_URL ?? "http://127.0.0.1:3002/api",
  fetcher: typeof fetch = fetch,
) {
  assert(token && /^[a-f0-9]{64}$/.test(token), 401, "Требуется вход");
  assert(
    path.length > 0 &&
      path.every(
        (part) => part !== "." && part !== ".." && /^[A-Za-z0-9._-]+$/.test(part),
      ),
    400,
    "Некорректный маршрут NestJS API.",
  );
  let base: URL;
  try {
    base = new URL(apiBase);
  } catch {
    throw new AppError(503, "Адрес NestJS API настроен неверно.");
  }
  assert(
    ["http:", "https:"].includes(base.protocol) &&
      !base.username &&
      !base.password,
    503,
    "Адрес NestJS API настроен неверно",
  );
  base.pathname = `${base.pathname.replace(/\/$/, "")}/${path.map(encodeURIComponent).join("/")}`;
  base.search = new URL(request.url).search;

  let upstream: Response;
  try {
    const hasBody =
      !["GET", "HEAD", "DELETE"].includes(request.method) && body !== undefined;
    upstream = await fetcher(base, {
      method: request.method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...localizationHeaders(request),
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
      },
      ...(hasBody ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      redirect: "manual",
      signal: request.signal,
    });
  } catch {
    throw new AppError(503, "NestJS API временно недоступен.");
  }
  const headers = new Headers({ "Cache-Control": "no-store" });
  for (const name of [
    "content-type",
    "content-disposition",
    "location",
    "referrer-policy",
  ]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

export async function proxyPublicNestRequest(
  request: Request,
  path: string[],
  body: unknown,
  apiBase = process.env.NEST_API_BASE_URL ?? "http://127.0.0.1:3002/api",
  fetcher: typeof fetch = fetch,
) {
  assert(request.method === "POST", 405, "Метод не поддерживается.");
  assert(
    path.length === 2 &&
      path[0] === "auth" &&
      ["forgot-password", "reset-password"].includes(path[1] ?? ""),
    400,
    "Публичный маршрут NestJS API не разрешён.",
  );
  let base: URL;
  try {
    base = new URL(apiBase);
  } catch {
    throw new AppError(503, "Адрес NestJS API настроен неверно.");
  }
  assert(
    ["http:", "https:"].includes(base.protocol) &&
      !base.username &&
      !base.password,
    503,
    "Адрес NestJS API настроен неверно",
  );
  base.pathname = `${base.pathname.replace(/\/$/, "")}/${path.map(encodeURIComponent).join("/")}`;

  let upstream: Response;
  try {
    upstream = await fetcher(base, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "manual",
      signal: request.signal,
    });
  } catch {
    throw new AppError(503, "NestJS API временно недоступен.");
  }
  const headers = new Headers({ "Cache-Control": "no-store" });
  const contentType = upstream.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  return new Response(upstream.body, { status: upstream.status, headers });
}

export function proxyTicketPatch(
  request: Request,
  id: string,
  body: unknown,
  token: string | undefined,
  apiBase?: string,
  fetcher?: typeof fetch,
) {
  return proxyNestRequest(
    request,
    ["tickets", id],
    token,
    body,
    apiBase,
    fetcher,
  );
}

export async function proxyLegacyStoryAsset(
  request: Request,
  id: string,
  token: string | undefined,
  apiBase?: string,
  fetcher?: typeof fetch,
) {
  assert(
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id),
    400,
    'Некорректный идентификатор изображения.',
  );
  const response = await proxyNestRequest(
    request,
    ['assets', 'stories', id],
    token,
    undefined,
    apiBase,
    fetcher,
  );
  if (!response.ok) return response;
  const headers = new Headers(response.headers);
  // ContentFileController.GetStoryFileContentAsync always emitted image/jpeg.
  headers.set('Content-Type', 'image/jpeg');
  return new Response(response.body, { status: response.status, headers });
}

export async function proxyLegacyAvatarImage(
  request: Request,
  path: string[],
  id: string,
  token: string | undefined,
  apiBase?: string,
  fetcher?: typeof fetch,
) {
  assert(
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id),
    400,
    'Некорректный идентификатор аватара.',
  );
  const response = await proxyNestRequest(
    request,
    [...path, id],
    token,
    undefined,
    apiBase,
    fetcher,
  );
  if (!response.ok) return response;
  const headers = new Headers(response.headers);
  // Both legacy ContentFileController avatar routes always emitted image/jpeg.
  headers.set('Content-Type', 'image/jpeg');
  return new Response(response.body, { status: response.status, headers });
}

export async function proxyLegacyEmployeeAvatar(
  request: Request,
  token: string | undefined,
  apiBase?: string,
  fetcher?: typeof fetch,
) {
  const response = await proxyNestRequest(
    request,
    ['employee-avatar', 'avatar'],
    token,
    undefined,
    apiBase,
    fetcher,
  );
  if (!response.ok) return response;

  const headers = new Headers(response.headers);
  headers.set('Content-Type', 'application/octet-stream');
  headers.set('Cache-Control', 'public, max-age=180');
  return new Response(response.body, { status: response.status, headers });
}

export async function proxyNestMultipartRequest(
  request: Request,
  path: string[],
  token: string | undefined,
  apiBase = process.env.NEST_API_BASE_URL ?? "http://127.0.0.1:3002/api",
  fetcher: typeof fetch = fetch,
) {
  assert(token && /^[a-f0-9]{64}$/.test(token), 401, "Требуется вход");
  assert(
    path.length > 0 &&
      path.every(
        (part) => part !== "." && part !== ".." && /^[A-Za-z0-9._-]+$/.test(part),
      ),
    400,
    "Некорректный маршрут NestJS API.",
  );
  const contentType = request.headers.get("content-type") ?? "";
  assert(
    contentType.toLowerCase().startsWith("multipart/form-data;"),
    415,
    "Ожидался multipart-запрос.",
  );
  const maxBytes = 53 * 1024 * 1024;
  assert(
    Number(request.headers.get("content-length") ?? 0) <= maxBytes,
    413,
    "Запрос слишком большой.",
  );
  const body = await request.arrayBuffer();
  assert(body.byteLength <= maxBytes, 413, "Запрос слишком большой.");

  let base: URL;
  try {
    base = new URL(apiBase);
  } catch {
    throw new AppError(503, "Адрес NestJS API настроен неверно.");
  }
  assert(
    ["http:", "https:"].includes(base.protocol) &&
      !base.username &&
      !base.password,
    503,
    "Адрес NestJS API настроен неверно.",
  );
  base.pathname = `${base.pathname.replace(/\/$/, "")}/${path.map(encodeURIComponent).join("/")}`;
  base.search = new URL(request.url).search;

  let upstream: Response;
  try {
    upstream = await fetcher(base, {
      method: request.method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...localizationHeaders(request),
        "Content-Type": contentType,
      },
      body,
      cache: "no-store",
      redirect: "manual",
      signal: request.signal,
    });
  } catch {
    throw new AppError(503, "NestJS API временно недоступен.");
  }
  const headers = new Headers({ "Cache-Control": "no-store" });
  for (const name of [
    "content-type",
    "content-disposition",
    "location",
    "referrer-policy",
  ]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

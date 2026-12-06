import { proxyNestRequest } from "../nest-proxy";

export async function servicePackageCatalogInNest(
  request: Request,
  action: string | undefined,
  method: string,
  body: unknown,
  token: string | undefined,
  apiBase?: string,
  fetcher?: typeof fetch,
) {
  const url = new URL(request.url);
  if (!action) {
    url.searchParams.set("skipCount", url.searchParams.get("skip") ?? "0");
    url.searchParams.set("maxResultCount", url.searchParams.get("take") ?? "100");
    url.searchParams.set("sorting", url.searchParams.get("sorting") ?? "id asc");
    url.searchParams.delete("skip");
    url.searchParams.delete("take");
  }
  const upstreamRequest = new Request(url, {
    method: method === "PATCH" ? "PUT" : method,
    headers: request.headers,
    signal: request.signal,
  });
  const input =
    typeof body === "object" && body !== null && !Array.isArray(body)
      ? body as Record<string, unknown>
      : {};
  const upstream = await proxyNestRequest(
    upstreamRequest,
    ["service-packages", ...(action ? [action] : [])],
    token,
    method === "POST" || method === "PATCH" || method === "PUT"
      ? { name: input.Name ?? input.name, style: input.Style ?? input.style }
      : undefined,
    apiBase,
    fetcher,
  );
  if (!upstream.ok) return upstream;
  if (method === "DELETE") {
    return Response.json(
      { ok: true },
      { status: upstream.status, headers: { "Cache-Control": "no-store" } },
    );
  }
  const result = await upstream.json();
  const map = (item: Record<string, unknown>) => ({
    Id: item.id,
    Name: item.name,
    Style: item.style,
  });
  const value = Array.isArray(result?.items)
    ? { ...result, items: result.items.map(map) }
    : result && typeof result === "object" && "id" in result
      ? map(result as Record<string, unknown>)
      : result;
  return Response.json(value, {
    status: upstream.status,
    headers: { "Cache-Control": "no-store" },
  });
}

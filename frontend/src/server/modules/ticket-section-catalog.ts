import { proxyNestRequest } from "../nest-proxy";

export async function ticketSectionCatalogInNest(
  request: Request,
  action: string | undefined,
  method: string,
  body: unknown,
  token: string | undefined,
  apiBase?: string,
  fetcher?: typeof fetch,
) {
  const input =
    typeof body === "object" && body !== null && !Array.isArray(body)
      ? body as Record<string, unknown>
      : {};
  const upstreamRequest = new Request(request.url, {
    method: method === "PATCH" ? "PUT" : method,
    headers: request.headers,
    signal: request.signal,
  });
  const upstream = await proxyNestRequest(
    upstreamRequest,
    ["ticket-sections", ...(action ? [action] : [])],
    token,
    method === "POST" || method === "PATCH" || method === "PUT"
      ? { name: input.Name ?? input.name }
      : undefined,
    apiBase,
    fetcher,
  );
  if (!upstream.ok) return upstream;
  if (method === "GET" && !action) {
    const result = await upstream.json();
    const items: Record<string, unknown>[] = Array.isArray(result?.items)
      ? result.items
      : [];
    const url = new URL(request.url);
    const skip = Number(url.searchParams.get("skip") ?? 0);
    const take = Number(url.searchParams.get("take") ?? 100);
    if (
      !Number.isInteger(skip) ||
      skip < 0 ||
      !Number.isInteger(take) ||
      take < 1 ||
      take > 200
    ) {
      return Response.json(
        { message: "Некорректная пагинация каталога." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    items.sort((left, right) => String(left.Id).localeCompare(String(right.Id), "en"));
    return Response.json(
      { totalCount: items.length, items: items.slice(skip, skip + take) },
      { status: upstream.status, headers: { "Cache-Control": "no-store" } },
    );
  }
  return upstream;
}

import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { sessionCookie } from "@/server/auth/session";
import { checkOrigin, errorResponse } from "@/server/http";
import { AppError } from "@/server/errors";
import { isAllowedAuthenticatedAuthRoute } from "@/server/modules/auth-proxy-policy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ path: string[] }> };

async function proxy(request: NextRequest, context: RouteContext) {
  try {
    checkOrigin(request);
    const token = (await cookies()).get(sessionCookie)?.value;
    if (!token || !/^[a-f0-9]{64}$/.test(token)) {
      return NextResponse.json(
        { message: "Требуется вход." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    const { path } = await context.params;
    if (
      !path.length ||
      path.some((part) => !/^[A-Za-z0-9._-]+$/.test(part)) ||
      !isAllowedAuthenticatedAuthRoute(path, request.method)
    ) {
      return NextResponse.json(
        { message: "Маршрут не найден." },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
      return NextResponse.json(
        { message: "Метод не поддерживается." },
        { status: 405, headers: { "Cache-Control": "no-store" } },
      );
    }

    let body: ArrayBuffer | undefined;
    const hasBody = !["GET", "HEAD", "DELETE"].includes(request.method);
    if (hasBody) {
      const contentType = request.headers.get("content-type") ?? "";
      const isJson = contentType.toLowerCase().includes("application/json");
      const isMultipart = contentType
        .toLowerCase()
        .startsWith("multipart/form-data;");
      if (!isJson && !isMultipart) {
        return NextResponse.json(
          { message: "Поддерживаются JSON и multipart-запросы." },
          { status: 415, headers: { "Cache-Control": "no-store" } },
        );
      }
      const maxBodyBytes = isMultipart ? 53 * 1024 * 1024 : 2_000_000;
      if (Number(request.headers.get("content-length") ?? 0) > maxBodyBytes) {
        return NextResponse.json(
          { message: "Запрос слишком большой." },
          { status: 413, headers: { "Cache-Control": "no-store" } },
        );
      }
      body = await request.arrayBuffer();
      if (body.byteLength > maxBodyBytes) {
        return NextResponse.json(
          { message: "Запрос слишком большой." },
          { status: 413, headers: { "Cache-Control": "no-store" } },
        );
      }
    }

    const base = new URL(
      process.env.NEST_API_BASE_URL ?? "http://127.0.0.1:3002/api",
    );
    if (
      !["http:", "https:"].includes(base.protocol) ||
      base.username ||
      base.password
    ) {
      return NextResponse.json(
        { message: "Адрес NestJS API настроен неверно." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    base.pathname = `${base.pathname.replace(/\/$/, "")}/${path.map(encodeURIComponent).join("/")}`;
    base.search = request.nextUrl.search;

    const upstream = await fetch(base, {
      method: request.method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body
          ? {
              "Content-Type":
                request.headers.get("content-type") ?? "application/json",
            }
          : {}),
      },
      body,
      cache: "no-store",
      redirect: "manual",
      signal: request.signal,
    });
    const headers = new Headers({ "Cache-Control": "no-store" });
    const contentType = upstream.headers.get("content-type");
    if (contentType) headers.set("content-type", contentType);
    const disposition = upstream.headers.get("content-disposition");
    if (disposition) headers.set("content-disposition", disposition);
    const location = upstream.headers.get("location");
    if (location) headers.set("location", location);
    const referrerPolicy = upstream.headers.get("referrer-policy");
    if (referrerPolicy) headers.set("referrer-policy", referrerPolicy);
    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch (error) {
    if (error instanceof AppError) return errorResponse(error);
    return NextResponse.json(
      { message: "Сервис API временно недоступен." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;

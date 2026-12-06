import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { sessionCookie } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { errorResponse } from "@/server/http";
import { proxyNestRequest } from "@/server/nest-proxy";

export const runtime = "nodejs";

function loginRedirect(request: NextRequest) {
  const login = new URL("/client/login", request.url);
  login.searchParams.set(
    "returnTo",
    request.nextUrl.pathname + request.nextUrl.search,
  );
  return new Response(null, {
    status: 302,
    headers: { Location: login.toString(), "Cache-Control": "no-store" },
  });
}

export async function GET(request: NextRequest) {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return loginRedirect(request);

  try {
    const response = await proxyNestRequest(
      request,
      ["custom-account", "AuthorizeResource"],
      token,
    );
    return response.status === 401 ? loginRedirect(request) : response;
  } catch (error) {
    if (error instanceof AppError && error.status === 401) {
      return loginRedirect(request);
    }
    return errorResponse(error);
  }
}

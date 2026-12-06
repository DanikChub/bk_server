import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { sessionCookie } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { checkOrigin, errorResponse } from "@/server/http";
import { proxyNestRequest } from "@/server/nest-proxy";
import { beginOidcLogout, oidcCookieOptions, oidcLogoutHintCookie, oidcLogoutStateCookie, openOidcLogoutHint, sealOidcState } from "@/server/auth/oidc-client";
import { randomState } from "openid-client";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    checkOrigin(request);
    const cookieJar = await cookies();
    const token = cookieJar.get(sessionCookie)?.value;
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      const response = await proxyNestRequest(
        request,
        ["auth", "logout"],
        token,
        {},
      );
      if (!response.ok && response.status !== 401) return response;
    }
    cookieJar.delete(sessionCookie);
    let logoutUrl = "/client/login";
    const hint = cookieJar.get(oidcLogoutHintCookie)?.value;
    cookieJar.delete(oidcLogoutHintCookie);
    if (hint) {
      try {
        const state = randomState();
        const idToken = openOidcLogoutHint(hint);
        const logout = await beginOidcLogout(idToken, state);
        cookieJar.set(oidcLogoutStateCookie, sealOidcState({
          state,
          nonce: "logout",
          verifier: "logout",
          returnTo: "/client/login",
          expiresAt: Date.now() + 10 * 60_000,
        }), oidcCookieOptions(process.env.NODE_ENV === "production" || new URL(request.url).protocol === "https:"));
        logoutUrl = logout.url.toString();
      } catch {
        cookieJar.delete(oidcLogoutStateCookie);
      }
    }
    return NextResponse.json(
      { ok: true, logoutUrl },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AppError) return errorResponse(error);
    return NextResponse.json(
      { message: "Не удалось завершить сеанс." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

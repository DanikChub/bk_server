import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { sessionCookie } from "@/server/auth/session";
import { assert } from "@/server/errors";
import { errorResponse } from "@/server/http";
import { proxyNestRequest } from "@/server/nest-proxy";
import { beginOidcLogout, oidcCookieOptions, oidcLogoutHintCookie, oidcLogoutStateCookie, openOidcLogoutHint, safeReturnTo, sealOidcState } from "@/server/auth/oidc-client";
import { randomState } from "openid-client";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const origin = new URL(process.env.APP_URL ?? request.url).origin;
    const site = request.headers.get("sec-fetch-site");
    const referrer = request.headers.get("referer");
    assert(
      site === "same-origin" ||
        site === "none" ||
        Boolean(referrer && new URL(referrer).origin === origin),
      403,
      "Недопустимый источник выхода",
    );

    const cookieJar = await cookies();
    const token = cookieJar.get(sessionCookie)?.value;
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      const logoutRequest = new Request(request.url, {
        method: "POST",
        signal: request.signal,
      });
      const response = await proxyNestRequest(
        logoutRequest,
        ["auth", "logout"],
        token,
        {},
      );
      if (!response.ok && response.status !== 401) return response;
    }
    cookieJar.delete(sessionCookie);

    const target =
      request.nextUrl.searchParams.get("returnUrl") ?? "/client/login";
    const url = new URL(target, origin);
    assert(
      url.origin === origin && !target.includes("\\"),
      400,
      "Недопустимый адрес возврата",
    );
    const hash = request.nextUrl.searchParams.get("returnUrlHash");
    if (hash) url.hash = hash;

    const stateCookie = cookieJar.get(oidcLogoutHintCookie)?.value;
    cookieJar.delete(oidcLogoutHintCookie);
    if (stateCookie) {
      try {
        const state = randomState();
        const idToken = openOidcLogoutHint(stateCookie);
        const logout = await beginOidcLogout(idToken, state);
        cookieJar.set(oidcLogoutStateCookie, sealOidcState({
          state,
          nonce: "logout",
          verifier: "logout",
          returnTo: safeReturnTo(`${url.pathname}${url.search}${url.hash}`),
          expiresAt: Date.now() + 10 * 60_000,
        }), oidcCookieOptions(process.env.NODE_ENV === "production" || new URL(request.url).protocol === "https:"));
        return new Response(null, {
          status: 302,
          headers: { Location: logout.url.toString(), "Cache-Control": "no-store" },
        });
      } catch {
        cookieJar.delete(oidcLogoutStateCookie);
      }
    }

    return new Response(null, {
      status: 302,
      headers: { Location: url.toString(), "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

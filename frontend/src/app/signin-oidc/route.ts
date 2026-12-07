import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { createSessionFromOidcSubject, sessionCookie } from '@/server/auth/session';
import { finishOidc, oidcCookieOptions, oidcLogoutHintCookie, oidcStateCookie, openOidcState, sealOidcLogoutHint } from '@/server/auth/oidc-client';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const jar = await cookies();
  const response = (location: string) => {
    const result = new NextResponse(null, { status: 302, headers: { Location: location } });
    result.cookies.delete(oidcStateCookie);
    result.headers.set('Cache-Control', 'no-store');
    return result;
  };
  try {
    const stateCookie = jar.get(oidcStateCookie)?.value;
    if (!stateCookie) throw new Error('Missing OIDC transaction.');
    const state = openOidcState(stateCookie);
    const callback = new URL(request.url);
    const origin = new URL(process.env.APP_URL ?? request.url).origin;
    const identity = await finishOidc(new URL(`${callback.pathname}${callback.search}`, origin), state);
    const session = await createSessionFromOidcSubject(identity.subject);
    const target = identity.returnTo === '/client' && !session.tenantId ? '/tickets' : identity.returnTo;
    const redirect = response(target);
    redirect.cookies.set(sessionCookie, session.token, {
      ...oidcCookieOptions(process.env.NODE_ENV === 'production' || new URL(request.url).protocol === 'https:'),
      maxAge: 12 * 60 * 60,
    });
    redirect.cookies.set(oidcLogoutHintCookie, sealOidcLogoutHint(identity.idToken), {
      ...oidcCookieOptions(process.env.NODE_ENV === 'production' || new URL(request.url).protocol === 'https:'),
      maxAge: 12 * 60 * 60,
    });
    return redirect;
  } catch {
    return response('/client/login?error=oidc');
  }
}

import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { createSessionFromOidcSubject, sessionCookie } from '@/server/auth/session';
import { finishOidc, oidcCookieOptions, oidcLogoutHintCookie, oidcStateCookie, openOidcState, sealOidcLogoutHint } from '@/server/auth/oidc-client';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const jar = await cookies();
  const response = (location: URL) => {
    const result = NextResponse.redirect(location, 302);
    result.cookies.delete(oidcStateCookie);
    result.headers.set('Cache-Control', 'no-store');
    return result;
  };
  try {
    const stateCookie = jar.get(oidcStateCookie)?.value;
    if (!stateCookie) throw new Error('Missing OIDC transaction.');
    const state = openOidcState(stateCookie);
    const identity = await finishOidc(new URL(request.url), state);
    const session = await createSessionFromOidcSubject(identity.subject);
    const redirect = response(new URL(identity.returnTo, request.url));
    redirect.cookies.set(sessionCookie, session.token, {
      ...oidcCookieOptions(process.env.NODE_ENV === 'production' || new URL(request.url).protocol === 'https:'),
      maxAge: 12 * 60 * 60,
    });
    redirect.cookies.set(oidcLogoutHintCookie, sealOidcLogoutHint(identity.idToken), {
      ...oidcCookieOptions(process.env.NODE_ENV === 'production' || new URL(request.url).protocol === 'https:'),
      maxAge: 12 * 60 * 60,
    });
    const target = identity.returnTo === '/client' && !session.tenantId ? '/tickets' : identity.returnTo;
    redirect.headers.set('Location', new URL(target, request.url).toString());
    return redirect;
  } catch {
    return response(new URL('/client/login?error=oidc', request.url));
  }
}

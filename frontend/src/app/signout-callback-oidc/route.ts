import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { oidcLogoutHintCookie, oidcLogoutStateCookie, oidcStateCookie, openOidcState, safeReturnTo } from '@/server/auth/oidc-client';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const jar = await cookies();
  const response = new NextResponse(null, { status: 302 });
  response.cookies.delete(oidcLogoutStateCookie);
  response.cookies.delete(oidcLogoutHintCookie);
  response.cookies.delete(oidcStateCookie);
  response.headers.set('Cache-Control', 'no-store');
  try {
    const stored = jar.get(oidcLogoutStateCookie)?.value;
    const returned = request.nextUrl.searchParams.get('state');
    const state = stored ? openOidcState(stored) : undefined;
    if (!state || !returned || state.state !== returned) {
      response.headers.set('Location', '/client/login?error=oidc');
    } else {
      response.headers.set('Location', safeReturnTo(state.returnTo));
    }
  } catch {
    response.headers.set('Location', '/client/login?error=oidc');
  }
  return response;
}

import { NextRequest, NextResponse } from 'next/server';
import { beginOidc, oidcCookieOptions, oidcStateCookie, safeReturnTo, sealOidcState } from '@/server/auth/oidc-client';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const flow = await beginOidc(safeReturnTo(request.nextUrl.searchParams.get('returnTo')));
    const response = NextResponse.redirect(flow.url, 302);
    response.cookies.set(oidcStateCookie, sealOidcState(flow.state), oidcCookieOptions(new URL(flow.redirectUri).protocol === 'https:'));
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch {
    const response = NextResponse.redirect(new URL('/client/login?error=oidc', request.url), 302);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
}

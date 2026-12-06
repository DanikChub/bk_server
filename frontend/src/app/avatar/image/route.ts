import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { sessionCookie } from '@/server/auth/session';
import { AppError } from '@/server/errors';
import { checkOrigin, errorResponse } from '@/server/http';
import { proxyLegacyAvatarImage } from '@/server/nest-proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    checkOrigin(request);
    const token = (await cookies()).get(sessionCookie)?.value;
    const fileId = request.nextUrl.searchParams.get('fileId') ?? '';
    return await proxyLegacyAvatarImage(
      request,
      ['assets', 'public'],
      fileId,
      token,
    );
  } catch (error) {
    if (error instanceof AppError) return errorResponse(error);
    return NextResponse.json(
      { message: 'Не удалось получить аватар.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

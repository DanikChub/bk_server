import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { sessionCookie } from '@/server/auth/session';
import { AppError } from '@/server/errors';
import { checkOrigin, errorResponse } from '@/server/http';
import { proxyLegacyEmployeeAvatar } from '@/server/nest-proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    checkOrigin(request);
    const token = (await cookies()).get(sessionCookie)?.value;
    return await proxyLegacyEmployeeAvatar(request, token);
  } catch (error) {
    if (error instanceof AppError) return errorResponse(error);
    return NextResponse.json(
      { message: 'Не удалось получить аватар сотрудника.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

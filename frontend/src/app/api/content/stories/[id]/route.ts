import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { sessionCookie } from '@/server/auth/session';
import { AppError } from '@/server/errors';
import { checkOrigin, errorResponse } from '@/server/http';
import { proxyLegacyStoryAsset } from '@/server/nest-proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    checkOrigin(request);
    const token = (await cookies()).get(sessionCookie)?.value;
    const { id } = await context.params;
    return await proxyLegacyStoryAsset(request, id, token);
  } catch (error) {
    if (error instanceof AppError) return errorResponse(error);
    return NextResponse.json(
      { message: 'Не удалось получить изображение истории.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

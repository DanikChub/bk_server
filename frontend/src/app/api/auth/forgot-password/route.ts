import { NextRequest } from 'next/server';
import { checkOrigin, errorResponse, jsonBody } from '@/server/http';
import { proxyPublicNestRequest } from '@/server/nest-proxy';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    checkOrigin(request);
    const body = await jsonBody(request, 16384);
    const response = await proxyPublicNestRequest(
      request,
      ['auth', 'forgot-password'],
      body,
    );
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}

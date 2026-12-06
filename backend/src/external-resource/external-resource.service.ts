import {
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';

function encode(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

@Injectable()
export class ExternalResourceService {
  authorize(resourceId: string, source: string, userName: string) {
    const expectedKey = process.env.EXTERNAL_API_KEY;
    if (!expectedKey) {
      throw new ServiceUnavailableException('Внешняя авторизация не настроена.');
    }
    const expected = Buffer.from(expectedKey);
    const supplied = Buffer.from(resourceId);
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
      throw new ForbiddenException('Вы не авторизованы.');
    }

    const secret = process.env.EXTERNAL_JWT_SECRET;
    if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
      throw new ServiceUnavailableException('Внешняя авторизация не настроена.');
    }

    let target: URL;
    try {
      target = new URL(source);
    } catch {
      throw new ForbiddenException('Адрес ресурса недоступен.');
    }
    const allowedOrigins = (process.env.EXTERNAL_ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
    if (
      target.protocol !== 'https:' ||
      target.username ||
      target.password ||
      !allowedOrigins.includes(target.origin)
    ) {
      throw new ForbiddenException('Адрес ресурса недоступен.');
    }

    const now = Math.floor(Date.now() / 1000);
    const header = encode({ alg: 'HS512', typ: 'JWT' });
    const payload = encode({
      UserName: userName,
      nbf: now,
      exp: now + 6 * 60 * 60,
      iat: now,
    });
    const unsigned = `${header}.${payload}`;
    const signature = createHmac('sha512', secret).update(unsigned).digest('base64url');

    target.searchParams.set('token', `${unsigned}.${signature}`);
    return target.toString();
  }
}

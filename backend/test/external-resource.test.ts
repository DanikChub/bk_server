import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { ExternalResourceService } from '../src/external-resource/external-resource.service';

function saveExternalSettings() {
  const previous = {
    apiKey: process.env.EXTERNAL_API_KEY,
    secret: process.env.EXTERNAL_JWT_SECRET,
    origins: process.env.EXTERNAL_ALLOWED_ORIGINS,
  };
  process.env.EXTERNAL_API_KEY = 'test-resource-key';
  process.env.EXTERNAL_JWT_SECRET = 'test-secret-with-at-least-thirty-two-bytes';
  process.env.EXTERNAL_ALLOWED_ORIGINS = 'https://library.test';

  return () => {
    if (previous.apiKey === undefined) delete process.env.EXTERNAL_API_KEY;
    else process.env.EXTERNAL_API_KEY = previous.apiKey;
    if (previous.secret === undefined) delete process.env.EXTERNAL_JWT_SECRET;
    else process.env.EXTERNAL_JWT_SECRET = previous.secret;
    if (previous.origins === undefined) delete process.env.EXTERNAL_ALLOWED_ORIGINS;
    else process.env.EXTERNAL_ALLOWED_ORIGINS = previous.origins;
  };
}

test('external resource token preserves the legacy HS512 claims and redirect query', () => {
  const restore = saveExternalSettings();
  try {
    const service = new ExternalResourceService();
    const result = new URL(
      service.authorize(
        'test-resource-key',
        'https://library.test/open?section=consulting&token=old',
        'specialist@example.test',
      ),
    );
    const [headerPart, payloadPart, signature] = result.searchParams
      .get('token')!
      .split('.');
    const unsigned = `${headerPart}.${payloadPart}`;
    const expectedSignature = createHmac('sha512', process.env.EXTERNAL_JWT_SECRET!)
      .update(unsigned)
      .digest('base64url');
    const header = JSON.parse(Buffer.from(headerPart!, 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(payloadPart!, 'base64url').toString('utf8'));

    assert.deepEqual(header, { alg: 'HS512', typ: 'JWT' });
    assert.equal(payload.UserName, 'specialist@example.test');
    assert.equal(payload.exp - payload.iat, 6 * 60 * 60);
    assert.equal(payload.nbf, payload.iat);
    assert.equal(signature, expectedSignature);
    assert.equal(result.searchParams.get('section'), 'consulting');
    assert.equal(result.searchParams.get('token')?.split('.').length, 3);
  } finally {
    restore();
  }
});

test('external resource redirect rejects invalid keys, destinations and missing secrets', () => {
  const restore = saveExternalSettings();
  try {
    const service = new ExternalResourceService();
    assert.throws(
      () => service.authorize('wrong-key', 'https://library.test/open', 'specialist'),
      ForbiddenException,
    );
    assert.throws(
      () =>
        service.authorize('test-resource-key', 'http://library.test/open', 'specialist'),
      ForbiddenException,
    );
    assert.throws(
      () =>
        service.authorize('test-resource-key', 'https://other.test/open', 'specialist'),
      ForbiddenException,
    );
    assert.throws(
      () =>
        service.authorize(
          'test-resource-key',
          'https://user:password@library.test/open',
          'specialist',
        ),
      ForbiddenException,
    );

    delete process.env.EXTERNAL_JWT_SECRET;
    assert.throws(
      () =>
        service.authorize('test-resource-key', 'https://library.test/open', 'specialist'),
      ServiceUnavailableException,
    );
  } finally {
    restore();
  }
});

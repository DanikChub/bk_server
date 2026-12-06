import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';
import { OidcService } from '../src/oidc/oidc.service';

test('OIDC discovery exposes the legacy-compatible Nest endpoints', async () => {
  const keys = [
    generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
      format: 'jwk',
    }),
  ];
  const values: Record<string, string | undefined> = {
    OIDC_ISSUER: process.env.OIDC_ISSUER,
    OIDC_COOKIE_KEY: process.env.OIDC_COOKIE_KEY,
    OIDC_JWKS_JSON: process.env.OIDC_JWKS_JSON,
    OIDC_SERVER_WEB_CLIENT_SECRET: process.env.OIDC_SERVER_WEB_CLIENT_SECRET,
    OIDC_SERVER_PUBLICWEB_CLIENT_SECRET: process.env.OIDC_SERVER_PUBLICWEB_CLIENT_SECRET,
  };
  process.env.OIDC_ISSUER = 'http://127.0.0.1:43017';
  process.env.OIDC_COOKIE_KEY = 'test-oidc-cookie-key-0123456789-abcd';
  process.env.OIDC_JWKS_JSON = JSON.stringify({ keys });
  process.env.OIDC_SERVER_WEB_CLIENT_SECRET = 'test-web-secret';
  process.env.OIDC_SERVER_PUBLICWEB_CLIENT_SECRET = 'test-public-secret';

  let service: OidcService | undefined;
  const server = createServer((request, response) => {
    const middleware = service?.middleware();
    middleware?.(request, response, () => {
      response.statusCode = 404;
      response.end();
    });
  });

  try {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    process.env.OIDC_ISSUER = `http://127.0.0.1:${address.port}`;
    service = new OidcService(
      {} as ConstructorParameters<typeof OidcService>[0],
      { oidcClaims: async () => undefined } as unknown as ConstructorParameters<
        typeof OidcService
      >[1],
    );
    const response = await fetch(
      `http://127.0.0.1:${address.port}/.well-known/openid-configuration`,
      {
        headers: {
          Host: 'attacker.example',
          'X-Forwarded-Host': 'attacker.example',
          'X-Forwarded-Proto': 'https',
        },
      },
    );
    assert.equal(response.status, 200);
    const discovery = (await response.json()) as Record<string, unknown>;
    assert.equal(discovery.issuer, process.env.OIDC_ISSUER);
    assert.equal(
      discovery.authorization_endpoint,
      `${process.env.OIDC_ISSUER}/connect/authorize`,
    );
    assert.equal(discovery.token_endpoint, `${process.env.OIDC_ISSUER}/connect/token`);
    assert.equal(
      discovery.userinfo_endpoint,
      `${process.env.OIDC_ISSUER}/connect/userinfo`,
    );
    assert.equal(discovery.jwks_uri, `${process.env.OIDC_ISSUER}/connect/jwks`);

    const jwksResponse = await fetch(`${process.env.OIDC_ISSUER}/connect/jwks`, {
      headers: { Host: 'attacker.example', 'X-Forwarded-Host': 'attacker.example' },
    });
    assert.equal(jwksResponse.status, 200);
    const publishedKeys = (await jwksResponse.json()) as {
      keys: Record<string, unknown>[];
    };
    assert.equal(publishedKeys.keys.length, 1);
    assert.equal('d' in publishedKeys.keys[0]!, false);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    for (const [name, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

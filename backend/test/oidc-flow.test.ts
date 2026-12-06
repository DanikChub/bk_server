import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { test } from 'node:test';
import { Response } from 'express';
import { OidcController } from '../src/oidc/oidc.controller';
import { OidcService } from '../src/oidc/oidc.service';

type StoredModel = {
  payload: Record<string, unknown>;
  expiresAt: number | null;
};

function memoryDatabase() {
  const models = new Map<string, StoredModel>();
  return {
    models,
    async query<T>(sql: string, values: unknown[] = []) {
      const model = String(values[0] ?? '');
      const id = String(values[1] ?? '');
      if (sql.includes('INSERT INTO backend.oidc_provider_models')) {
        const ttl = values[3] == null ? null : Number(values[3]);
        models.set(`${model}:${id}`, {
          payload: JSON.parse(String(values[2])) as Record<string, unknown>,
          expiresAt: ttl === null ? null : Date.now() + ttl * 1000,
        });
        return { rows: [] as T[], rowCount: 1 };
      }
      if (sql.includes('UPDATE backend.oidc_provider_models')) {
        const item = models.get(`${model}:${id}`);
        if (
          !item ||
          item.payload.consumed ||
          (item.expiresAt && item.expiresAt <= Date.now())
        ) {
          return { rows: [] as T[], rowCount: 0 };
        }
        item.payload.consumed = Math.floor(Date.now() / 1000);
        return { rows: [{ id } as T], rowCount: 1 };
      }
      if (sql.includes('DELETE FROM backend.oidc_provider_models')) {
        if (sql.includes("payload ->> 'grantId'")) {
          const grantId = String(values[0] ?? '');
          for (const [key, item] of models) {
            if (item.payload.grantId === grantId) models.delete(key);
          }
        } else {
          models.delete(`${model}:${id}`);
        }
        return { rows: [] as T[], rowCount: 1 };
      }
      if (sql.includes('SELECT payload FROM backend.oidc_provider_models')) {
        const item = sql.includes("payload ->> 'userCode'")
          ? [...models.entries()].find(
              ([key, value]) =>
                key.startsWith(`${model}:`) && value.payload.userCode === id,
            )?.[1]
          : sql.includes("payload ->> 'uid'")
            ? [...models.entries()].find(
                ([key, value]) => key.startsWith(`${model}:`) && value.payload.uid === id,
              )?.[1]
            : models.get(`${model}:${id}`);
        if (!item || (item.expiresAt && item.expiresAt <= Date.now())) {
          return { rows: [] as T[], rowCount: 0 };
        }
        return { rows: [{ payload: item.payload } as T], rowCount: 1 };
      }
      throw new Error('Unexpected OIDC adapter query.');
    },
  };
}

function responseAdapter(response: ServerResponse) {
  const adapter = {
    get statusCode() {
      return response.statusCode;
    },
    set statusCode(code: number) {
      response.statusCode = code;
    },
    status(code: number) {
      response.statusCode = code;
      return adapter;
    },
    type(contentType: string) {
      response.setHeader('Content-Type', contentType);
      return adapter;
    },
    send(body: string) {
      response.end(body);
      return adapter;
    },
    sendStatus(code: number) {
      response.statusCode = code;
      response.end();
      return adapter;
    },
    setHeader(name: string, value: string) {
      response.setHeader(name, value);
      return adapter;
    },
    set(headers: Record<string, string>) {
      for (const [name, value] of Object.entries(headers)) {
        response.setHeader(name, value);
      }
      return adapter;
    },
    end(body?: string) {
      response.end(body);
      return adapter;
    },
  };
  return adapter as unknown as Response;
}

function cookieHeader(response: globalThis.Response, current: string) {
  const cookies = response.headers.getSetCookie?.() ?? [];
  const values = new Map(
    current
      .split('; ')
      .filter(Boolean)
      .map((part) => [
        part.slice(0, part.indexOf('=')),
        part.slice(part.indexOf('=') + 1),
      ]),
  );
  for (const cookie of cookies) {
    const pair = cookie.split(';', 1)[0]!;
    const separator = pair.indexOf('=');
    values.set(pair.slice(0, separator), pair.slice(separator + 1));
  }
  return [...values].map(([name, value]) => `${name}=${value}`).join('; ');
}

function hiddenInputValue(html: string, name: string) {
  const match = new RegExp(`<input[^>]*name="${name}"[^>]*value="([^"]*)"`, 'i').exec(
    html,
  );
  assert.ok(match, `Expected hidden input ${name}.`);
  return match[1]!;
}

test('OIDC authorization code with PKCE reaches UserInfo and rejects code replay', async () => {
  const db = memoryDatabase();
  const signingKey = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  }).privateKey.export({
    format: 'jwk',
  });
  const env = [
    'OIDC_ISSUER',
    'OIDC_COOKIE_KEY',
    'OIDC_JWKS_JSON',
    'OIDC_SERVER_WEB_CLIENT_SECRET',
    'OIDC_SERVER_PUBLICWEB_CLIENT_SECRET',
    'OIDC_SERVER_SWAGGER_ROOT_URL',
    'OIDC_ADDITIONAL_CLIENTS_JSON',
  ] as const;
  const previous = Object.fromEntries(env.map((name) => [name, process.env[name]]));
  process.env.OIDC_COOKIE_KEY = 'test-oidc-cookie-key-0123456789-abcd';
  process.env.OIDC_JWKS_JSON = JSON.stringify({ keys: [signingKey] });
  process.env.OIDC_SERVER_WEB_CLIENT_SECRET = 'test-web-secret';
  process.env.OIDC_SERVER_PUBLICWEB_CLIENT_SECRET = 'test-public-secret';
  process.env.OIDC_ADDITIONAL_CLIENTS_JSON = JSON.stringify([
    {
      client_id: 'Server_Device_Test',
      client_name: 'Device flow test',
      token_endpoint_auth_method: 'none',
      redirect_uris: ['https://device-test.example/callback'],
      grant_types: ['urn:ietf:params:oauth:grant-type:device_code'],
      scope: 'openid profile email',
    },
  ]);

  let oidc: OidcService | undefined;
  let controller: OidcController | undefined;
  const providerErrors: string[] = [];
  const server = createServer(
    async (request: IncomingMessage, response: ServerResponse) => {
      const res = responseAdapter(response);
      try {
        if (request.url?.startsWith('/api/oidc/interaction/')) {
          if (request.method === 'GET') {
            await controller!.show(request as never, res);
            return;
          }
          const chunks: Buffer[] = [];
          for await (const chunk of request) chunks.push(Buffer.from(chunk));
          const form = new URLSearchParams(Buffer.concat(chunks).toString());
          await controller!.submit(
            request as never,
            res,
            Object.fromEntries(form) as never,
          );
          return;
        }
        const middleware = oidc!.middleware();
        middleware?.(request, response, () => {
          response.statusCode = 404;
          response.end();
        });
      } catch (error) {
        response.statusCode = 500;
        response.end((error as Error).message);
      }
    },
  );

  try {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const issuer = `http://127.0.0.1:${address.port}`;
    process.env.OIDC_ISSUER = issuer;
    process.env.OIDC_SERVER_SWAGGER_ROOT_URL = issuer;
    const auth = {
      login: async () => ({ token: 'temporary-login-token' }),
      authenticate: async () => ({
        principal: { id: 'user-123', mustChangePassword: false },
        sessionHash: 'temporary-session-hash',
      }),
      logout: async () => ({ success: true }),
      oidcClaims: async () => ({
        sub: 'user-123',
        preferred_username: 'employee',
        email: 'employee@example.test',
        email_verified: true,
        name: 'Test User',
      }),
    };
    oidc = new OidcService(db as never, auth as never);
    oidc.provider!.on('server_error', (_ctx, error) =>
      providerErrors.push(error.stack ?? error.message),
    );
    controller = new OidcController(oidc, auth as never);

    let response = await fetch(`${issuer}/.well-known/openid-configuration`);
    assert.equal(response.status, 200);
    const discovery = (await response.json()) as Record<string, unknown>;
    assert.equal(discovery.device_authorization_endpoint, `${issuer}/connect/device`);

    response = await fetch(`${issuer}/connect/verify`);
    assert.equal(response.status, 200);
    const devicePage = await response.text();
    assert.match(devicePage, /Подтверждение устройства/);
    assert.match(devicePage, /name="user_code"/);
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);

    response = await fetch(`${issuer}/connect/device`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: 'Server_Swagger', scope: 'openid' }),
    });
    assert.equal(response.status, 400);
    const deviceGrantError = (await response.json()) as {
      error?: string;
      error_description?: string;
    };
    assert.ok(
      ['invalid_request', 'unauthorized_client'].includes(deviceGrantError.error ?? ''),
      `Existing clients must not gain the device grant: ${deviceGrantError.error} ${deviceGrantError.error_description ?? ''}`,
    );

    response = await fetch(`${issuer}/connect/device`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: 'Server_Device_Test', scope: 'openid profile email' }),
    });
    assert.equal(response.status, 200, await response.clone().text());
    const device = (await response.json()) as {
      device_code: string;
      user_code: string;
      verification_uri: string;
      expires_in: number;
    };
    assert.ok(device.device_code);
    assert.ok(device.user_code);
    assert.equal(device.verification_uri, `${issuer}/connect/verify`);
    assert.ok(device.expires_in > 0);

    let deviceCookies = '';
    response = await fetch(`${issuer}/connect/verify`);
    deviceCookies = cookieHeader(response, deviceCookies);
    const inputPage = await response.text();
    const inputXsrf = hiddenInputValue(inputPage, 'xsrf');
    response = await fetch(`${issuer}/connect/verify`, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        Cookie: deviceCookies,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ xsrf: inputXsrf, user_code: device.user_code }),
    });
    assert.equal(response.status, 200, await response.clone().text());
    deviceCookies = cookieHeader(response, deviceCookies);
    const confirmPage = await response.text();
    assert.match(confirmPage, /Device flow test/);
    const confirmXsrf = hiddenInputValue(confirmPage, 'xsrf');
    const confirmCode = hiddenInputValue(confirmPage, 'user_code');

    response = await fetch(`${issuer}/connect/verify`, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        Cookie: deviceCookies,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        xsrf: confirmXsrf,
        user_code: confirmCode,
        confirm: 'yes',
      }),
    });
    assert.equal(response.status, 303, await response.clone().text());
    deviceCookies = cookieHeader(response, deviceCookies);
    let deviceNext = new URL(response.headers.get('location')!, issuer);
    let deviceSuccess = '';
    for (let attempt = 0; attempt < 12; attempt++) {
      if (deviceNext.pathname.startsWith('/api/oidc/interaction/')) {
        response = await fetch(deviceNext, { headers: { Cookie: deviceCookies } });
        assert.equal(response.status, 200, await response.clone().text());
        deviceCookies = cookieHeader(response, deviceCookies);
        const page = await response.text();
        const body = page.includes('id="userName"')
          ? new URLSearchParams({ userName: 'employee', password: 'valid-password' })
          : new URLSearchParams({ approve: 'yes' });
        response = await fetch(deviceNext, {
          method: 'POST',
          redirect: 'manual',
          headers: {
            Cookie: deviceCookies,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body,
        });
      } else {
        response = await fetch(deviceNext, {
          redirect: 'manual',
          headers: { Cookie: deviceCookies },
        });
      }
      assert.ok(response.status < 400, `${response.status}: ${await response.clone().text()}`);
      deviceCookies = cookieHeader(response, deviceCookies);
      const location = response.headers.get('location');
      if (!location) {
        deviceSuccess = await response.text();
        break;
      }
      deviceNext = new URL(location, deviceNext);
    }
    assert.match(deviceSuccess, /Авторизация завершена/);

    await new Promise((resolve) => setTimeout(resolve, 5_200));
    response = await fetch(`${issuer}/connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        client_id: 'Server_Device_Test',
        device_code: device.device_code,
      }),
    });
    assert.equal(response.status, 200, await response.clone().text());
    const deviceTokens = (await response.json()) as { access_token: string };
    assert.ok(deviceTokens.access_token);

    const redirectUri = `${issuer}/swagger/oauth2-redirect.html`;
    const verifier = 'a'.repeat(43);
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const authorization = new URL('/connect/authorize', issuer);
    authorization.search = new URLSearchParams({
      client_id: 'Server_Swagger',
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid profile email',
      state: 'test-state',
      nonce: 'test-nonce',
      code_challenge: challenge,
      code_challenge_method: 'S256',
    }).toString();
    response = await fetch(authorization, { redirect: 'manual' });
    assert.equal(response.status, 303, await response.text());
    let cookies = cookieHeader(response, '');
    const interactionUrl = new URL(response.headers.get('location')!, issuer);
    assert.match(interactionUrl.pathname, /^\/api\/oidc\/interaction\//);

    response = await fetch(interactionUrl, { headers: { Cookie: cookies } });
    assert.equal(response.status, 200);
    const loginHtml = await response.text();
    assert.match(loginHtml, /ИПС Консалтинг/);
    assert.match(loginHtml, /design\/client\/52de5\.png/);
    assert.match(loginHtml, /design\/client\/57372\.png/);
    assert.match(response.headers.get('content-security-policy') ?? '', /img-src/);
    cookies = cookieHeader(response, cookies);

    response = await fetch(interactionUrl, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        Cookie: cookies,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ userName: 'employee', password: 'valid-password' }),
    });
    assert.equal(response.status, 303, await response.text());
    cookies = cookieHeader(response, cookies);
    let next = new URL(response.headers.get('location')!, issuer);
    for (let attempt = 0; attempt < 12; attempt++) {
      if (next.origin !== issuer) break;
      if (next.pathname.startsWith('/api/oidc/interaction/')) {
        response = await fetch(next, { headers: { Cookie: cookies } });
        assert.equal(response.status, 200);
        assert.match(await response.text(), /Подтверждение доступа/);
        cookies = cookieHeader(response, cookies);
        response = await fetch(next, {
          method: 'POST',
          redirect: 'manual',
          headers: {
            Cookie: cookies,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ approve: 'yes' }),
        });
        assert.equal(response.status, 303, await response.text());
      } else {
        response = await fetch(next, {
          redirect: 'manual',
          headers: { Cookie: cookies },
        });
      }
      cookies = cookieHeader(response, cookies);
      const location = response.headers.get('location');
      if (!location) break;
      next = new URL(location, issuer);
    }
    assert.equal(next.origin, issuer);
    assert.equal(
      next.pathname,
      '/swagger/oauth2-redirect.html',
      `last response ${response.status}: ${await response.text()}\n${providerErrors.join('\n')}`,
    );
    assert.equal(next.searchParams.get('state'), 'test-state');
    const code = next.searchParams.get('code');
    assert.ok(code);

    const tokenBody = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: 'Server_Swagger',
      redirect_uri: redirectUri,
      code,
      code_verifier: verifier,
    });
    response = await fetch(`${issuer}/connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody,
    });
    assert.equal(response.status, 200);
    const tokens = (await response.json()) as {
      access_token: string;
      id_token: string;
      token_type: string;
    };
    assert.ok(tokens.access_token);
    assert.ok(tokens.id_token);
    assert.equal(tokens.token_type, 'Bearer');
    response = await fetch(`${issuer}/connect/userinfo`, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    assert.equal(response.status, 200, await response.clone().text());
    const user = (await response.json()) as Record<string, unknown>;
    assert.equal(user.sub, 'user-123');
    assert.equal(user.email, 'employee@example.test');
    assert.equal(user.email_verified, true);

    const resourceVerifier = 'b'.repeat(43);
    const resourceChallenge = createHash('sha256')
      .update(resourceVerifier)
      .digest('base64url');
    const resourceAuthorization = new URL('/connect/authorize', issuer);
    resourceAuthorization.search = new URLSearchParams({
      client_id: 'Server_Swagger',
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid Server',
      state: 'resource-state',
      nonce: 'resource-nonce',
      code_challenge: resourceChallenge,
      code_challenge_method: 'S256',
    }).toString();
    response = await fetch(resourceAuthorization, {
      redirect: 'manual',
      headers: { Cookie: cookies },
    });
    assert.equal(response.status, 303, await response.text());
    cookies = cookieHeader(response, cookies);
    next = new URL(response.headers.get('location')!, issuer);
    for (let attempt = 0; attempt < 12; attempt++) {
      if (next.origin !== issuer) break;
      if (next.pathname.startsWith('/api/oidc/interaction/')) {
        response = await fetch(next, { headers: { Cookie: cookies } });
        assert.equal(response.status, 200);
        const page = await response.text();
        assert.match(page, /Подтверждение доступа/);
        cookies = cookieHeader(response, cookies);
        response = await fetch(next, {
          method: 'POST',
          redirect: 'manual',
          headers: {
            Cookie: cookies,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ approve: 'yes' }),
        });
        assert.equal(response.status, 303, await response.text());
      } else {
        response = await fetch(next, {
          redirect: 'manual',
          headers: { Cookie: cookies },
        });
      }
      cookies = cookieHeader(response, cookies);
      const location = response.headers.get('location');
      if (!location) break;
      next = new URL(location, issuer);
    }
    assert.equal(next.pathname, '/swagger/oauth2-redirect.html');
    const resourceCode = next.searchParams.get('code');
    assert.ok(resourceCode);
    response = await fetch(`${issuer}/connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: 'Server_Swagger',
        redirect_uri: redirectUri,
        code: resourceCode,
        code_verifier: resourceVerifier,
      }),
    });
    const resourceResponse = await response.text();
    assert.equal(response.status, 200, resourceResponse);
    const resourceTokens = JSON.parse(resourceResponse) as { access_token: string };
    const resourceClaims = JSON.parse(
      Buffer.from(resourceTokens.access_token.split('.')[1]!, 'base64url').toString(),
    ) as Record<string, unknown>;
    assert.equal(resourceClaims.aud, 'Server');

    response = await fetch(`${issuer}/connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody,
    });
    assert.equal(response.status, 400);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    for (const name of env) {
      const value = previous[name] as string | undefined;
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

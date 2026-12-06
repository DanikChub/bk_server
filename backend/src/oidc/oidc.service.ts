import { Injectable } from '@nestjs/common';
import Provider, { errors, interactionPolicy, type ClientMetadata } from 'oidc-provider';
import { AuthService } from '../auth/auth.service';
import { DatabaseService } from '../database/database.service';
import { postgresAdapter } from './postgres-adapter';

function parseJson<T>(name: string): T {
  try {
    return JSON.parse(process.env[name] ?? '') as T;
  } catch {
    throw new Error(`${name} must contain valid JSON.`);
  }
}

const supportedClientGrantTypes = new Set([
  'authorization_code',
  'implicit',
  'urn:ietf:params:oauth:grant-type:device_code',
]);

function additionalClients(reservedClientIds: string[]): ClientMetadata[] {
  const raw = process.env.OIDC_ADDITIONAL_CLIENTS_JSON;
  if (!raw) return [];

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('OIDC_ADDITIONAL_CLIENTS_JSON must contain valid JSON.');
  }
  if (!Array.isArray(value)) {
    throw new Error('OIDC_ADDITIONAL_CLIENTS_JSON must be a JSON array.');
  }

  const clientIds = new Set(reservedClientIds);
  return value.map((item, index) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new Error(`OIDC additional client at index ${index} must be an object.`);
    }
    const metadata = item as Record<string, unknown>;
    const clientId = metadata.client_id;
    if (typeof clientId !== 'string' || !clientId.trim()) {
      throw new Error(`OIDC additional client at index ${index} requires client_id.`);
    }
    if (clientIds.has(clientId)) {
      throw new Error(`OIDC client_id ${clientId} is duplicated or reserved.`);
    }
    clientIds.add(clientId);

    const grants = metadata.grant_types;
    if (
      !Array.isArray(grants) ||
      grants.length === 0 ||
      grants.some(
        (grant) => typeof grant !== 'string' || !supportedClientGrantTypes.has(grant),
      )
    ) {
      throw new Error(
        `OIDC additional client ${clientId} must declare supported grant_types explicitly.`,
      );
    }
    return metadata as ClientMetadata;
  });
}

function absoluteUrl(name: string, value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be an absolute URL.`);
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(`${name} must be an HTTP(S) URL without credentials or query.`);
  }
  return url;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character]!;
  });
}

function devicePage(title: string, content: string) {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} — ИПС Консалтинг</title><style>
*{box-sizing:border-box}html,body{width:100%;min-height:100%;margin:0}body{min-height:100vh;display:flex;align-items:center;justify-content:center;background:#dbedf0;font-family:"Open Sans",Arial,sans-serif;color:#253340}main{width:min(376px,calc(100vw - 40px));padding:28px;border-radius:8px;background:#fff;box-shadow:0 12px 40px #2533401f}h1{margin:0 0 16px;font-size:20px;line-height:26px;font-weight:600}p{color:#676a6c;font-size:14px;line-height:20px}.field{display:block;width:100%;height:52px;margin:12px 0;padding:0 14px;border:1px solid #d6dce1;border-radius:6px;color:#253340;font:600 16px/20px "Open Sans",Arial,sans-serif}button{display:block;width:100%;height:48px;margin-top:12px;border:0;border-radius:6px;background:#1ab394;color:#fff;font:600 15px/20px "Open Sans",Arial,sans-serif;cursor:pointer}button:focus-visible,.field:focus-visible{outline:2px solid #253340;outline-offset:2px}.error{color:#a94442}code{display:block;margin:20px 0;text-align:center;font-size:28px;font-weight:600;letter-spacing:3px}
</style></head><body><main><h1>${title}</h1>${content}</main></body></html>`;
}

@Injectable()
export class OidcService {
  readonly provider?: Provider;
  readonly publicWebRoot?: URL;

  private readonly issuer?: URL;

  constructor(database: DatabaseService, auth: AuthService) {
    const issuerValue = process.env.OIDC_ISSUER;
    if (!issuerValue) return;
    const issuer = absoluteUrl('OIDC_ISSUER', issuerValue);
    if (issuer.pathname !== '/') {
      throw new Error('OIDC_ISSUER must be an origin URL without a path.');
    }
    this.issuer = issuer;
    const cookieKey = process.env.OIDC_COOKIE_KEY;
    if (!cookieKey || Buffer.byteLength(cookieKey) < 32) {
      throw new Error('OIDC_COOKIE_KEY must contain at least 32 bytes.');
    }
    const jwks = parseJson<{ keys: Record<string, unknown>[] }>('OIDC_JWKS_JSON');
    if (!Array.isArray(jwks.keys) || jwks.keys.length === 0) {
      throw new Error('OIDC_JWKS_JSON must contain at least one signing key.');
    }

    const webRoot = absoluteUrl(
      'OIDC_SERVER_WEB_ROOT_URL',
      process.env.OIDC_SERVER_WEB_ROOT_URL ?? 'https://kv-int.appricot.ru',
    );
    const publicRoot = absoluteUrl(
      'OIDC_SERVER_PUBLICWEB_ROOT_URL',
      process.env.OIDC_SERVER_PUBLICWEB_ROOT_URL ?? 'https://kv-lk.appricot.ru',
    );
    this.publicWebRoot = publicRoot;
    const swaggerRoot = absoluteUrl(
      'OIDC_SERVER_SWAGGER_ROOT_URL',
      process.env.OIDC_SERVER_SWAGGER_ROOT_URL ?? 'https://kv-int.appricot.ru',
    );
    const webSecret = process.env.OIDC_SERVER_WEB_CLIENT_SECRET;
    const publicSecret = process.env.OIDC_SERVER_PUBLICWEB_CLIENT_SECRET;
    if (!webSecret || !publicSecret) {
      throw new Error(
        'OIDC_SERVER_WEB_CLIENT_SECRET and OIDC_SERVER_PUBLICWEB_CLIENT_SECRET are required.',
      );
    }

    const confidential = (clientId: string, secret: string, root: URL) => ({
      client_id: clientId,
      client_secret: secret,
      token_endpoint_auth_method: 'client_secret_post' as const,
      grant_types: ['authorization_code', 'implicit'] as const,
      response_types: ['code', 'id_token', 'code id_token'] as const,
      redirect_uris: [new URL('signin-oidc', root).toString()],
      post_logout_redirect_uris: [new URL('signout-callback-oidc', root).toString()],
      client_uri: root.origin,
      scope: 'openid profile email phone roles address Server',
    });
    const extraClients = additionalClients([
      'Server_Web',
      'Server_PublicWeb',
      'Server_Swagger',
    ]);
    const serverResource = new URL('/resources/Server', issuer).toString();

    this.provider = new Provider(issuer.origin, {
      adapter: postgresAdapter(database),
      clients: [
        confidential('Server_Web', webSecret, webRoot),
        confidential('Server_PublicWeb', publicSecret, publicRoot),
        {
          client_id: 'Server_Swagger',
          token_endpoint_auth_method: 'none',
          grant_types: ['authorization_code'],
          response_types: ['code'],
          redirect_uris: [
            new URL('/swagger/oauth2-redirect.html', swaggerRoot).toString(),
          ],
          client_uri: swaggerRoot.origin,
          scope: 'openid profile email phone roles address Server',
        },
        ...extraClients,
      ],
      jwks,
      cookies: {
        keys: [cookieKey],
        long: { httpOnly: true, sameSite: 'lax', secure: issuer.protocol === 'https:' },
        short: { httpOnly: true, sameSite: 'lax', secure: issuer.protocol === 'https:' },
      },
      claims: {
        openid: ['sub'],
        profile: ['name', 'given_name', 'family_name', 'preferred_username'],
        email: ['email', 'email_verified'],
        phone: ['phone_number', 'phone_number_verified'],
        roles: ['roles'],
      },
      scopes: ['address', 'email', 'phone', 'profile', 'roles', 'Server'],
      ttl: {
        AccessToken: 60 * 60,
        AuthorizationCode: 5 * 60,
        IdToken: 20 * 60,
        RefreshToken: 14 * 24 * 60 * 60,
        Grant: 14 * 24 * 60 * 60,
        Interaction: 60 * 60,
        Session: 14 * 24 * 60 * 60,
      },
      routes: {
        authorization: '/connect/authorize',
        code_verification: '/connect/verify',
        device_authorization: '/connect/device',
        token: '/connect/token',
        userinfo: '/connect/userinfo',
        jwks: '/connect/jwks',
        revocation: '/connect/revocation',
        introspection: '/connect/introspect',
        end_session: '/connect/logout',
      },
      interactions: {
        policy: interactionPolicy.base(),
        url: (_ctx, interaction) => `/api/oidc/interaction/${interaction.uid}`,
      },
      features: {
        devInteractions: { enabled: false },
        deviceFlow: {
          enabled: true,
          userCodeInputSource: async (ctx, form, _out, error) => {
            const message = error
              ? '<p class="error" role="alert">Код не найден, истёк или уже использован. Проверьте код и попробуйте ещё раз.</p>'
              : '<p>Введите код, показанный на устройстве.</p>';
            ctx.type = 'html';
            ctx.set({
              'Cache-Control': 'no-store',
              'Content-Security-Policy':
                "default-src 'none'; form-action 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'",
              'Referrer-Policy': 'no-referrer',
              'X-Content-Type-Options': 'nosniff',
            });
            ctx.body = devicePage(
              'Подтверждение устройства',
              `${message}${form}<button type="submit" form="op.deviceInputForm">Продолжить</button>`,
            );
          },
          userCodeConfirmSource: async (ctx, form, client, _deviceInfo, userCode) => {
            const clientName = escapeHtml(client.clientName ?? client.clientId);
            const code = escapeHtml(userCode);
            ctx.type = 'html';
            ctx.set({
              'Cache-Control': 'no-store',
              'Content-Security-Policy':
                "default-src 'none'; form-action 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'",
              'Referrer-Policy': 'no-referrer',
              'X-Content-Type-Options': 'nosniff',
            });
            ctx.body = devicePage(
              'Подтвердите вход',
              `<p>Приложение <strong>${clientName}</strong> запрашивает доступ.</p><p>Сверьте код на этом экране с кодом на устройстве:</p><code>${code}</code>${form}<button type="submit" form="op.deviceConfirmForm">Разрешить</button>`,
            );
          },
          successSource: async (ctx) => {
            ctx.type = 'html';
            ctx.set({
              'Cache-Control': 'no-store',
              'Content-Security-Policy':
                "default-src 'none'; form-action 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'",
              'Referrer-Policy': 'no-referrer',
              'X-Content-Type-Options': 'nosniff',
            });
            ctx.body = devicePage(
              'Вход подтверждён',
              '<p>Авторизация завершена. Можно вернуться к устройству.</p>',
            );
          },
        },
        introspection: { enabled: true },
        registration: { enabled: false },
        revocation: { enabled: true },
        resourceIndicators: {
          enabled: true,
          getResourceServerInfo: async (_ctx, resource) => {
            if (resource !== serverResource) throw new errors.InvalidTarget();
            return {
              scope: 'Server',
              audience: 'Server',
              accessTokenTTL: 60 * 60,
              accessTokenFormat: 'jwt',
            };
          },
          defaultResource: async (ctx) => {
            const requestedScope = ctx.oidc.params?.scope;
            return typeof requestedScope === 'string' &&
              requestedScope.split(/\s+/).includes('Server')
              ? serverResource
              : undefined;
          },
          useGrantedResource: async (_ctx, grant) =>
            grant.resourceIndicators.has(serverResource),
        },
      },
      findAccount: async (_ctx, accountId) => {
        const claims = await auth.oidcClaims(accountId);
        if (!claims) return undefined;
        return {
          accountId,
          claims: async () => claims,
        };
      },
    });
    // OIDC has one configured public origin. Normalize Koa's origin inputs so
    // discovery and redirects cannot be changed by an untrusted Host header.
    this.provider.proxy = true;
  }

  middleware() {
    if (!this.provider) return undefined;
    const callback = this.provider.callback();
    return (
      request: import('node:http').IncomingMessage,
      response: import('node:http').ServerResponse,
      next: () => void,
    ) => {
      const path = request.url?.split('?', 1)[0] ?? '';
      if (path === '/.well-known/openid-configuration' || path.startsWith('/connect/')) {
        request.headers.host = this.issuer!.host;
        request.headers['x-forwarded-host'] = this.issuer!.host;
        request.headers['x-forwarded-proto'] = this.issuer!.protocol.slice(0, -1);
        callback(request, response);
      } else {
        next();
      }
    };
  }
}

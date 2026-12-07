import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import * as oidc from 'openid-client';

export const oidcStateCookie = 'consulting_oidc_state';
export const oidcLogoutHintCookie = 'consulting_oidc_logout_hint';
export const oidcLogoutStateCookie = 'consulting_oidc_logout_state';
export type OidcState = { state: string; nonce: string; verifier: string; returnTo: string; expiresAt: number };

let cached: { key: string; config: oidc.Configuration } | undefined;

export function isOidcConfigured() {
  return Boolean(process.env.OIDC_ISSUER && process.env.OIDC_SERVER_PUBLICWEB_CLIENT_SECRET &&
    process.env.OIDC_SERVER_PUBLICWEB_ROOT_URL && Buffer.byteLength(process.env.OIDC_COOKIE_KEY ?? '') >= 32);
}

function settings() {
  const issuer = process.env.OIDC_ISSUER;
  const secret = process.env.OIDC_SERVER_PUBLICWEB_CLIENT_SECRET;
  const publicRoot = process.env.OIDC_SERVER_PUBLICWEB_ROOT_URL;
  if (!issuer || !secret || !publicRoot) throw new Error('Вход через OIDC не настроен.');
  const root = new URL(publicRoot);
  if (!['https:', 'http:'].includes(root.protocol) || root.username || root.password || root.search || root.hash) throw new Error('Некорректная настройка адреса OIDC-клиента.');
  const issuerUrl = new URL(issuer);
  if (!['https:', 'http:'].includes(issuerUrl.protocol) || issuerUrl.username || issuerUrl.password || issuerUrl.search || issuerUrl.hash || issuerUrl.pathname !== '/') throw new Error('Некорректная настройка OIDC issuer.');
  if (issuerUrl.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(issuerUrl.hostname)) throw new Error('Внешний OIDC issuer должен использовать HTTPS.');
  if (process.env.APP_URL && new URL(process.env.APP_URL).origin !== root.origin) throw new Error('APP_URL и OIDC_SERVER_PUBLICWEB_ROOT_URL должны указывать на один внешний origin.');
  const redirectUri = new URL('signin-oidc', root).toString();
  return { issuerUrl, secret, redirectUri, cacheKey: `${issuerUrl.href}|${secret}` };
}

async function configuration() {
  const value = settings();
  if (!cached || cached.key !== value.cacheKey) {
    const config = await oidc.discovery(
      value.issuerUrl,
      'Server_PublicWeb',
      value.secret,
      undefined,
      value.issuerUrl.protocol === 'http:' ? { execute: [oidc.allowInsecureRequests] } : undefined,
    );
    cached = { key: value.cacheKey, config };
  }
  return { ...value, config: cached.config };
}

function encryptionKey() {
  const secret = process.env.OIDC_COOKIE_KEY;
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error('OIDC_COOKIE_KEY must contain at least 32 bytes.');
  return createHash('sha256').update(secret).digest();
}

export function sealOidcState(value: OidcState) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64url');
}

export function openOidcState(value: string): OidcState {
  const data = Buffer.from(value, 'base64url');
  if (data.length < 29 || data.length > 4096) throw new Error('Invalid OIDC state cookie.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  const state = JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')) as OidcState;
  if (!state || typeof state.state !== 'string' || typeof state.nonce !== 'string' || typeof state.verifier !== 'string' || typeof state.returnTo !== 'string' || typeof state.expiresAt !== 'number' || state.expiresAt <= Date.now()) throw new Error('Expired OIDC state.');
  return state;
}

export function sealOidcLogoutHint(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64url');
}

export function openOidcLogoutHint(value: string) {
  const data = Buffer.from(value, 'base64url');
  if (data.length < 29 || data.length > 8192) throw new Error('Invalid OIDC logout hint.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
}

export function safeReturnTo(value: string | null | undefined) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || /[\u0000-\u001f]/.test(value)) return '/client';
  try {
    const url = new URL(value, 'https://local.invalid');
    return url.origin === 'https://local.invalid' && !url.pathname.startsWith('//') ? `${url.pathname}${url.search}${url.hash}` : '/client';
  } catch { return '/client'; }
}

export async function beginOidc(returnTo: string) {
  const { config, redirectUri } = await configuration();
  const verifier = oidc.randomPKCECodeVerifier();
  const state = oidc.randomState();
  const nonce = oidc.randomNonce();
  const challenge = await oidc.calculatePKCECodeChallenge(verifier);
  const url = oidc.buildAuthorizationUrl(config, {
    client_id: 'Server_PublicWeb',
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid profile email phone roles address Server',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    nonce,
  });
  return { url, state: { state, nonce, verifier, returnTo: safeReturnTo(returnTo), expiresAt: Date.now() + 10 * 60_000 } satisfies OidcState, redirectUri };
}

export async function finishOidc(callbackUrl: URL, state: OidcState) {
  const { config, redirectUri } = await configuration();
  if (callbackUrl.origin !== new URL(redirectUri).origin || callbackUrl.pathname !== new URL(redirectUri).pathname) throw new Error('OIDC callback URL does not match the registered client.');
  const tokens = await oidc.authorizationCodeGrant(config, callbackUrl, {
    expectedState: state.state,
    expectedNonce: state.nonce,
    pkceCodeVerifier: state.verifier,
    idTokenExpected: true,
  });
  const subject = tokens.claims()?.sub;
  if (typeof subject !== 'string') throw new Error('OIDC identity has no subject.');
  if (tokens.access_token) await oidc.fetchUserInfo(config, tokens.access_token, subject);
  const idToken = tokens.id_token;
  if (!idToken) throw new Error('OIDC response has no ID token.');
  return { subject, idToken, returnTo: safeReturnTo(state.returnTo) };
}

export async function beginOidcLogout(idToken: string, state: string) {
  const { config, redirectUri } = await configuration();
  const publicRoot = new URL(settings().redirectUri);
  const postLogoutRedirectUri = new URL('signout-callback-oidc', publicRoot).toString();
  const url = oidc.buildEndSessionUrl(config, {
    id_token_hint: idToken,
    post_logout_redirect_uri: postLogoutRedirectUri,
    state,
  });
  return { url, postLogoutRedirectUri, redirectUri };
}

export function oidcCookieOptions(secure: boolean) {
  return { httpOnly: true, secure, sameSite: 'lax' as const, path: '/', maxAge: 10 * 60 };
}

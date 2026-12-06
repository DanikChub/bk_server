import { isIP } from 'node:net';

export interface Configuration {
  databaseUrl: string;
  databaseSsl: boolean;
  host: string;
  port: number;
  origins: string[];
  trustedProxies: string[];
  sessionTtl: number;
}

export function configuration(env = process.env): Configuration {
  if (!env.DATABASE_URL)
    throw new Error('DATABASE_URL is required (see backend/.env.example).');
  const url = new URL(env.DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(url.protocol))
    throw new Error('DATABASE_URL must use PostgreSQL.');
  function integer(name: string, fallback: number, min: number, max: number) {
    const value = Number(env[name] ?? fallback);
    if (!Number.isInteger(value) || value < min || value > max)
      throw new Error(`Invalid ${name}.`);
    return value;
  }
  const origins = (env.CORS_ORIGINS ?? 'http://localhost:3001,http://localhost:3000')
    .split(',')
    .map((x) => x.trim());
  for (const origin of origins) {
    const parsed = new URL(origin);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== origin)
      throw new Error('CORS_ORIGINS must contain exact HTTP origins.');
  }
  const trustedProxies = (env.TRUSTED_PROXIES ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  for (const proxy of trustedProxies) {
    const [address, prefix, extra] = proxy.split('/');
    const family = address ? isIP(address) : 0;
    const maximumPrefix = family === 4 ? 32 : 128;
    if (
      !family ||
      extra !== undefined ||
      (prefix !== undefined && (!/^\d+$/.test(prefix) || Number(prefix) > maximumPrefix))
    ) {
      throw new Error('TRUSTED_PROXIES must contain valid IP addresses or CIDR ranges.');
    }
  }
  if (env.DATABASE_SSL && !['true', 'false'].includes(env.DATABASE_SSL))
    throw new Error('Invalid DATABASE_SSL.');
  return {
    databaseUrl: env.DATABASE_URL,
    databaseSsl: env.DATABASE_SSL === 'true',
    host: env.HOST ?? '127.0.0.1',
    port: integer('PORT', 3002, 1, 65535),
    origins,
    trustedProxies,
    sessionTtl: integer('SESSION_TTL_SECONDS', 28800, 60, 604800),
  };
}

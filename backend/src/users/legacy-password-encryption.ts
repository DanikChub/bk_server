import { createCipheriv, createDecipheriv, pbkdf2Sync } from 'node:crypto';

const defaultSaltBase64 = Buffer.from('hgt!16kl', 'ascii').toString('base64');
const defaultIvBase64 = Buffer.from('jkE49230Tf093b42', 'ascii').toString('base64');

function parameters() {
  const secret = process.env.LEGACY_PASSWORD_ENCRYPTION_KEY;
  if (!secret) return null;
  const salt = process.env.LEGACY_ENCRYPTION_SALT_BASE64 || defaultSaltBase64;
  const iv = process.env.LEGACY_ENCRYPTION_IV_BASE64 || defaultIvBase64;
  const ivBytes = Buffer.from(iv, 'base64');
  if (ivBytes.length !== 16) throw new Error('Legacy encryption IV must have 16 bytes');
  return {
    key: pbkdf2Sync(secret, Buffer.from(salt, 'base64'), 1000, 32, 'sha1'),
    iv: ivBytes,
  };
}

export function encryptLegacyPassword(plain: string): string | undefined {
  if (process.env.LEGACY_PASSWORD_ENCRYPTION_ENABLED !== 'true') return undefined;
  const config = parameters();
  if (!config)
    throw new Error('Legacy password encryption is enabled but not configured.');
  const cipher = createCipheriv('aes-256-cbc', config.key, config.iv);
  return Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]).toString('base64');
}

export function decryptLegacyPassword(cipherText: string): string {
  const config = parameters();
  if (!config) throw new Error('Legacy password encryption is not configured.');
  const decipher = createDecipheriv('aes-256-cbc', config.key, config.iv);
  return Buffer.concat([
    decipher.update(Buffer.from(cipherText, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

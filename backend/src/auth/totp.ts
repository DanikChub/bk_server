import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const base32Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const recoveryAlphabet = '23456789BCDFGHJKMNPQRTVWXY';

export function generateAuthenticatorKey() {
  const bytes = randomBytes(20);
  let output = '';
  let bits = 0;
  let value = 0;

  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += base32Alphabet[(value >>> bits) & 31];
    }
  }
  if (bits > 0) output += base32Alphabet[(value << (5 - bits)) & 31];
  return output;
}

export function createAuthenticatorUri(secret: string, account: string, issuer: string) {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const query = new URLSearchParams({ secret, issuer, digits: '6', period: '30' });
  return `otpauth://totp/${label}?${query.toString()}`;
}

export function generateRecoveryCodes(count = 10) {
  return Array.from({ length: count }, () => {
    const characters = Array.from(
      { length: 10 },
      () => recoveryAlphabet[randomInt(recoveryAlphabet.length)],
    );
    return `${characters.slice(0, 5).join('')}-${characters.slice(5).join('')}`;
  });
}

function decodeBase32(input: string): Buffer {
  const text = input.toUpperCase().replace(/[\s=]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const character of text) {
    const digit = base32Alphabet.indexOf(character);
    if (digit < 0) throw new Error('Invalid authenticator key.');
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 255);
    }
  }

  if (bytes.length < 10) throw new Error('Authenticator key is too short.');
  return Buffer.from(bytes);
}

// Matches ASP.NET Core Identity AuthenticatorTokenProvider (SHA1, six digits,
// thirty-second steps and a two-step clock skew in either direction).
export function verifyAuthenticatorCode(secret: string, code: string, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return false;

  try {
    const key = decodeBase32(secret);
    const counter = Math.floor(now / 30_000);

    for (let offset = -2; offset <= 2; offset++) {
      if (counter + offset < 0) continue;
      const bytes = Buffer.alloc(8);
      bytes.writeBigUInt64BE(BigInt(counter + offset));
      const hmac = createHmac('sha1', key).update(bytes).digest();
      const index = hmac[hmac.length - 1]! & 15;
      const value = (hmac.readUInt32BE(index) & 0x7fffffff) % 1_000_000;
      const expected = Buffer.from(String(value).padStart(6, '0'));

      if (timingSafeEqual(expected, Buffer.from(code))) return true;
    }
  } catch {
    return false;
  }

  return false;
}

import { pbkdf2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(pbkdf2);
const ITERATIONS = 100000;

// ASP.NET Core Identity V2/V3 wire format; byte order and PRF identifiers match .NET.
// https://github.com/dotnet/aspnetcore/blob/v8.0.0/src/Identity/Extensions.Core/src/PasswordHasher.cs
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const subkey = await derive(password, salt, ITERATIONS, 32, 'sha512');
  const header = Buffer.alloc(13);
  header[0] = 1;
  header.writeUInt32BE(2, 1);
  header.writeUInt32BE(ITERATIONS, 5);
  header.writeUInt32BE(salt.length, 9);
  return Buffer.concat([header, salt, subkey]).toString('base64');
}

export async function verifyPassword(
  password: string,
  encoded: string | null,
): Promise<{ valid: boolean; rehash: boolean }> {
  const invalid = { valid: false, rehash: false };
  if (!encoded || encoded.length > 256 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
    return invalid;
  const data = Buffer.from(encoded, 'base64');
  if (data.toString('base64') !== encoded) return invalid;
  let salt: Buffer,
    expected: Buffer,
    iterations: number,
    digest: string,
    rehash = true;
  if (data[0] === 0 && data.length === 49) {
    salt = data.subarray(1, 17);
    expected = data.subarray(17);
    iterations = 1000;
    digest = 'sha1';
  } else if (data[0] === 1 && data.length >= 45) {
    const prf = data.readUInt32BE(1);
    iterations = data.readUInt32BE(5);
    const saltLength = data.readUInt32BE(9);
    // Bound corrupted/untrusted work factors; real Identity hashes use <= 100000 by default.
    if (
      prf > 2 ||
      iterations < 1 ||
      iterations > 2000000 ||
      saltLength < 16 ||
      13 + saltLength + 16 > data.length
    )
      return invalid;
    digest = ['sha1', 'sha256', 'sha512'][prf]!;
    salt = data.subarray(13, 13 + saltLength);
    expected = data.subarray(13 + saltLength);
    rehash = prf !== 2 || iterations < ITERATIONS;
  } else return invalid;
  const actual = await derive(password, salt, iterations, expected.length, digest);
  return { valid: timingSafeEqual(actual, expected), rehash };
}

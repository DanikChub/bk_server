import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { hashPassword, verifyPassword } = require('../dist/auth/password.js');
const dotnet = process.env.IDENTITY_DOTNET;
if (!dotnet)
  throw new Error(
    'Set IDENTITY_DOTNET to a .NET 8+ dotnet executable; this optional check is not a runtime requirement.',
  );
const dll = 'tools/IdentityOracle/bin/Debug/net8.0/IdentityOracle.dll';
const generated = spawnSync(dotnet, [dll], { encoding: 'utf8' });
if (generated.status !== 0) throw new Error(generated.stderr);
const fixtures = JSON.parse(generated.stdout);
assert.equal((await verifyPassword(fixtures.password, fixtures.v2)).valid, true);
assert.equal((await verifyPassword(fixtures.password, fixtures.v3)).valid, true);
console.log('PASS: TypeScript verifies actual .NET Identity V2 and V3 password hashes.');
const hash = await hashPassword(fixtures.password);
const verified = spawnSync(dotnet, [dll, 'verify'], {
  encoding: 'utf8',
  input: hash + '\n',
});
assert.equal(verified.status, 0, verified.stderr);
console.log(verified.stdout.trim());
await writeFile(
  'test/dotnet-password-fixtures.json',
  JSON.stringify(fixtures, null, 2) + '\n',
);

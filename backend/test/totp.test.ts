import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyAuthenticatorCode } from '../src/auth/totp';

test('ASP.NET Identity authenticator provider accepts its SHA1 RFC 6238 vector', () => {
  assert.equal(
    verifyAuthenticatorCode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', '287082', 59_000),
    true,
  );
  assert.equal(
    verifyAuthenticatorCode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', '287083', 59_000),
    false,
  );
  assert.equal(verifyAuthenticatorCode('invalid', '287082', 59_000), false);
});

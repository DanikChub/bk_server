import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import legacy from '../src/access/legacy-permissions.json';
import {
  allowedOnSide,
  clientPermissions,
  permissionDefinitions,
} from '../src/access/permissions';
import { configuration } from '../src/config';

test('imported definitions still match original C# sources', () => {
  for (const source of legacy.sources) {
    const text = readFileSync(resolve('..', source.file), 'utf8')
      .replaceAll('\r\n', '\n')
      .trimEnd();
    assert.equal(
      createHash('sha256').update(text).digest('hex'),
      source.sha256,
      source.file,
    );
  }
  assert.equal(legacy.permissions.length, 92);
  assert.equal(
    new Set(permissionDefinitions.map((p) => p.name)).size,
    permissionDefinitions.length,
  );
  assert.equal(clientPermissions.length, 11);
});

test('host-only C# permissions do not become tenant permissions', () => {
  assert.equal(allowedOnSide('EmployeeManagement.Create', null), true);
  assert.equal(allowedOnSide('EmployeeManagement.Create', 'tenant'), false);
  assert.equal(allowedOnSide('EmployeeManagement.Edit', 'tenant'), true);
  assert.equal(allowedOnSide('UnknownPermission', null), false);
  assert.equal(allowedOnSide('Ticket.Create', 'tenant'), true);
});

test('configuration rejects wildcard CORS, unsupported databases and invalid limits', () => {
  assert.throws(() => configuration({}), /DATABASE_URL/);
  assert.throws(
    () => configuration({ DATABASE_URL: 'mysql://localhost/db' }),
    /PostgreSQL/,
  );
  assert.throws(() =>
    configuration({ DATABASE_URL: 'postgres://localhost/db', CORS_ORIGINS: '*' }),
  );
  assert.throws(() =>
    configuration({ DATABASE_URL: 'postgres://localhost/db', PORT: 'NaN' }),
  );
  assert.throws(
    () =>
      configuration({
        DATABASE_URL: 'postgres://localhost/db',
        TRUSTED_PROXIES: '0.0.0.0/33',
      }),
    /TRUSTED_PROXIES/,
  );
  const defaults = configuration({ DATABASE_URL: 'postgres://localhost/db' });
  assert.equal(defaults.port, 3002);
  assert.deepEqual(defaults.trustedProxies, []);
  assert.deepEqual(
    configuration({
      DATABASE_URL: 'postgres://localhost/db',
      TRUSTED_PROXIES: '127.0.0.1,10.0.0.0/8,fd00::/8',
    }).trustedProxies,
    ['127.0.0.1', '10.0.0.0/8', 'fd00::/8'],
  );
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LEGACY_IMPORT_PHASES,
  resolveLegacyImportPhases,
} from '../src/migration/phase-order';

test('legacy all phase follows the original migration dependency order', () => {
  assert.deepEqual(resolveLegacyImportPhases('all', true), [
    'regions',
    'tenants',
    'customer-profiles',
    'ticket-statuses',
    'ticket-type',
    'tickets',
    'contract-statuses',
    'service-packages',
    'contracts',
    'files',
    'ticket-attachments',
    'ticket-history',
    'ticket-history-attachments',
  ]);
  assert.equal(LEGACY_IMPORT_PHASES.length, 13);
});

test('legacy all phase requires explicit execute confirmation', () => {
  assert.throws(() => resolveLegacyImportPhases('all', false), /requires --execute/);
});

test('individual legacy phases remain available in dry-run mode', () => {
  assert.deepEqual(resolveLegacyImportPhases('ticket-history', false), [
    'ticket-history',
  ]);
});

test('unknown legacy phases show supported usage', () => {
  assert.throws(() => resolveLegacyImportPhases('unknown', true), /phase=all\|regions/);
});

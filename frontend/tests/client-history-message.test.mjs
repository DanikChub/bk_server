import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadModel } from './helpers/load-model.mjs';

const {
  LEGACY_HISTORY_COLLAPSE_LENGTH,
  legacyPortalHistoryKind,
  needsHistoryMessageExpansion,
} = loadModel(
  fileURLToPath(
    new URL('../src/entities/client-portal/model/history-message.ts', import.meta.url),
  ),
);

test('history message expansion matches the legacy 500-character boundary', () => {
  assert.equal(LEGACY_HISTORY_COLLAPSE_LENGTH, 500);
  assert.equal(needsHistoryMessageExpansion('a'.repeat(499)), false);
  assert.equal(needsHistoryMessageExpansion('a'.repeat(500)), true);
  assert.equal(needsHistoryMessageExpansion('a'.repeat(501)), true);
});

test('portal history types keep legacy status messages separate from system events', () => {
  assert.equal(legacyPortalHistoryKind(0), 'client');
  assert.equal(legacyPortalHistoryKind(1), 'reply');
  assert.equal(legacyPortalHistoryKind(2), 'event');
  assert.equal(legacyPortalHistoryKind(3), 'event');
  assert.equal(legacyPortalHistoryKind(4), 'event');
  assert.equal(legacyPortalHistoryKind(6), 'reply');
});

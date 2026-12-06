import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadModel } from './helpers/load-model.mjs';

const { legacyContractStatusIcon } = loadModel(
  fileURLToPath(new URL('../src/views/customers/model/contract-status-icon.ts', import.meta.url)),
);

test('customer contract status icons preserve the legacy status-code mapping', () => {
  assert.equal(legacyContractStatusIcon('complete'), '/design/contract-status/status-ok.png');
  assert.equal(legacyContractStatusIcon('in progress'), '/design/contract-status/status-lightning.png');
  assert.equal(legacyContractStatusIcon('cancel'), '/design/contract-status/status-cross.svg');
  assert.equal(legacyContractStatusIcon('draft'), '/design/contract-status/status-warning.png');
  assert.equal(legacyContractStatusIcon(null), '/design/contract-status/status-warning.png');
});

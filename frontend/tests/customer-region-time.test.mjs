import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadModel } from './helpers/load-model.mjs';

const { regionTime } = loadModel(
  fileURLToPath(new URL('../src/views/customers/model/region-time.ts', import.meta.url)),
);

test('selected region takes precedence over address', () => {
  assert.equal(regionTime('Астраханская область', 'Калужская область'), 'МСК+1');
  assert.equal(regionTime('Калининградская область', ''), 'МСК-1');
  assert.equal(regionTime('Республика Саха (Якутия)', ''), 'МСК+6…+8');
});

test('legacy address fallback requires a recognizable region', () => {
  assert.equal(regionTime('', '249610, Калужская область, г. Спас-Деменск'), 'МСК');
  assert.equal(regionTime('', 'ул. Московская'), '—');
});

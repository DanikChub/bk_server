import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeBucketName } from '../src/storage/s3';

test('S3 bucket normalization follows the legacy naming normalizer', () => {
  assert.equal(normalizeBucketName('UPPER_CASE'), 'uppercase');
  assert.equal(normalizeBucketName('-A..B-.C-.D'), 'a.bcd');
  assert.equal(normalizeBucketName('192.168.5.4'), '000');
  assert.equal(normalizeBucketName('a'), 'a00');
  assert.equal(normalizeBucketName('A'.repeat(70)), 'a'.repeat(63));
});

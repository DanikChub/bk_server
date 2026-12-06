import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateLegacyDeadline } from '../src/tickets/ticket-deadline';

test('ticket deadline applies the legacy weekend extension over the inspected duration days', () => {
  const previous = process.env.BUSINESS_TIMEZONE;
  process.env.BUSINESS_TIMEZONE = 'UTC';
  try {
    assert.equal(
      calculateLegacyDeadline(
        new Date('2026-03-06T10:00:00.000Z'),
        48 * 60 * 60,
        [],
      ).toISOString(),
      '2026-03-09T10:00:00.000Z',
    );
    assert.equal(
      calculateLegacyDeadline(
        new Date('2026-03-07T10:00:00.000Z'),
        48 * 60 * 60,
        [],
      ).toISOString(),
      '2026-03-11T10:00:00.000Z',
    );
  } finally {
    if (previous === undefined) delete process.env.BUSINESS_TIMEZONE;
    else process.env.BUSINESS_TIMEZONE = previous;
  }
});

test('ticket deadline compares holidays with each legacy duration day, not the final deadline day', () => {
  const previous = process.env.BUSINESS_TIMEZONE;
  process.env.BUSINESS_TIMEZONE = 'UTC';
  try {
    assert.equal(
      calculateLegacyDeadline(new Date('2026-03-02T10:00:00.000Z'), 4 * 24 * 60 * 60, [
        '2026-03-05',
      ]).toISOString(),
      '2026-03-07T10:00:00.000Z',
    );
    assert.equal(
      calculateLegacyDeadline(new Date('2026-03-02T10:00:00.000Z'), 4 * 24 * 60 * 60, [
        '2026-03-06',
      ]).toISOString(),
      '2026-03-06T10:00:00.000Z',
    );
  } finally {
    if (previous === undefined) delete process.env.BUSINESS_TIMEZONE;
    else process.env.BUSINESS_TIMEZONE = previous;
  }
});

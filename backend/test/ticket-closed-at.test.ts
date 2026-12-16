import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ticketClosedAt, ticketClosureHistory } from '../src/tickets/ticket-closed-at';

test('closure date uses the most recent closing transition for closed tickets', () => {
  const latest = new Date('2026-09-14T10:00:00Z');
  const history = [{ creationTime: latest }, { creationTime: new Date('2026-09-13') }];

  assert.equal(ticketClosedAt('Answered', history), latest);
  assert.equal(ticketClosedAt('Renewed', history), null);
  assert.equal(ticketClosedAt('Answered', []), null);
  assert.deepEqual(ticketClosureHistory.orderBy, { creationTime: 'desc' });
  assert.equal(ticketClosureHistory.where.type, 6);
  assert.equal(ticketClosureHistory.where.isDeleted, false);
});

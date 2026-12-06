import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadModel } from './helpers/load-model.mjs';

const { legacyTicketQueryFromSearchParams, matchesLegacyTicketStatus } = loadModel(
  fileURLToPath(
    new URL('../src/entities/client-portal/model/legacy-ticket-query.ts', import.meta.url),
  ),
);

test('legacy client ticket links restore filters, search and zero-based pages', () => {
  assert.deepEqual(
    legacyTicketQueryFromSearchParams(
      new URLSearchParams(
        'TicketStatusId=InFavorite&servicepackageid=pkg-1&Subject=дог&skipPage=2',
      ),
    ),
    {
      tab: 'favorites',
      search: 'дог',
      packageId: 'pkg-1',
      page: 3,
      ticketStatusId: '',
      ticketStatusName: '',
    },
  );
});

test('legacy status identifiers map to the matching status or special list', () => {
  const statusId = 'c0c6d6a5-564e-45b0-a6eb-5ef07d80761a';
  const byId = legacyTicketQueryFromSearchParams(
    new URLSearchParams(`ticketStatusId=${statusId}`),
  );
  assert.equal(byId.ticketStatusId, statusId);
  assert.equal(
    matchesLegacyTicketStatus(
      { ticketStatusId: statusId, status: 'В работе' },
      byId,
    ),
    true,
  );
  assert.equal(
    matchesLegacyTicketStatus(
      { ticketStatusId: 'other', status: 'В работе' },
      byId,
    ),
    false,
  );

  const statusName = legacyTicketQueryFromSearchParams(
    new URLSearchParams('TicketStatusId=MoreDetails'),
  );
  assert.equal(statusName.ticketStatusName, 'Требует уточнения');
  assert.equal(
    matchesLegacyTicketStatus({ status: 'Требует уточнения' }, statusName),
    true,
  );

  assert.equal(
    legacyTicketQueryFromSearchParams(
      new URLSearchParams('TicketStatusId=Draft'),
    ).tab,
    'drafts',
  );
  assert.equal(
    legacyTicketQueryFromSearchParams(
      new URLSearchParams('TicketStatusId=InProgressNew'),
    ).tab,
    'all',
  );
});

test('invalid legacy page values fall back to the first page', () => {
  assert.equal(
    legacyTicketQueryFromSearchParams(
      new URLSearchParams('skipPage=-3'),
    ).page,
    1,
  );
  assert.equal(
    legacyTicketQueryFromSearchParams(
      new URLSearchParams('skipPage=abc'),
    ).page,
    1,
  );
});

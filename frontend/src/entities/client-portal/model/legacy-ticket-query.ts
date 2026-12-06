import type { PortalTicket } from './types';

export type LegacyTicketQuery = {
  tab: string;
  search: string;
  packageId: string;
  page: number;
  ticketStatusId: string;
  ticketStatusName: string;
};

const statusNames: Record<string, string> = {
  new: 'Новая',
  inprogress: 'В работе',
  moredetails: 'Требует уточнения',
  answered: 'Закрыта',
  renewed: 'Возобновленная',
  waitingforspecialistresponse: 'Ожидание ответа',
};

function firstParam(params: URLSearchParams, ...names: string[]) {
  for (const name of names) {
    const value = params.get(name);
    if (value !== null) return value;
  }
  return '';
}

export function legacyTicketQueryFromSearchParams(
  params: URLSearchParams,
): LegacyTicketQuery {
  const rawStatus = firstParam(params, 'TicketStatusId', 'ticketStatusId');
  const normalizedStatus = rawStatus.trim().toLocaleLowerCase('en');
  const tab = firstParam(params, 'tab');
  const statusTab = normalizedStatus === 'infavorite'
    ? 'favorites'
    : normalizedStatus === 'draft'
      ? 'drafts'
      : '';
  const skipPage = Number.parseInt(firstParam(params, 'skipPage'), 10);

  return {
    tab: tab || statusTab || 'all',
    search: firstParam(params, 'subject', 'Subject', 'searchSubject').trim(),
    packageId: firstParam(params, 'servicepackageid', 'ServicePackageId'),
    page: Number.isSafeInteger(skipPage) && skipPage >= 0 ? skipPage + 1 : 1,
    ticketStatusId: /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(rawStatus)
      ? rawStatus
      : '',
    ticketStatusName: statusNames[normalizedStatus] ?? '',
  };
}

export function matchesLegacyTicketStatus(
  ticket: Pick<PortalTicket, 'ticketStatusId' | 'status'>,
  query: Pick<LegacyTicketQuery, 'ticketStatusId' | 'ticketStatusName'>,
) {
  if (query.ticketStatusId) return ticket.ticketStatusId === query.ticketStatusId;
  if (query.ticketStatusName) return ticket.status === query.ticketStatusName;
  return true;
}

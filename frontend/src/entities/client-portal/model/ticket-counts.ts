export type TicketCountSource = {
  status: string;
  favorite?: boolean;
};

export type PortalTicketCounts = {
  all: number;
  new: number;
  work: number;
  clarification: number;
  favorites: number;
  drafts: number;
  closed: number;
};

export function portalTicketCounts(tickets: TicketCountSource[]): PortalTicketCounts {
  return tickets.reduce<PortalTicketCounts>(
    (counts, ticket) => {
      if (ticket.status !== 'Черновик') counts.all += 1;
      if (ticket.status === 'Новая') counts.new += 1;
      if (ticket.status === 'В работе') counts.work += 1;
      if (ticket.status === 'Требует уточнения') counts.clarification += 1;
      if (ticket.favorite) counts.favorites += 1;
      if (ticket.status === 'Черновик') counts.drafts += 1;
      if (ticket.status === 'Закрыта') counts.closed += 1;
      return counts;
    },
    { all: 0, new: 0, work: 0, clarification: 0, favorites: 0, drafts: 0, closed: 0 },
  );
}

export type PortalTicketNavigationCounts = NonNullable<
  import('./types').PortalSnapshot['ticketNavigationCounts']
>;

export function portalTicketBadgeCounts(
  tickets: TicketCountSource[],
  legacyCounts?: PortalTicketNavigationCounts,
): PortalTicketCounts {
  const visible = portalTicketCounts(tickets);
  const byStatus = legacyCounts?.byStatus ?? {};
  return {
    ...visible,
    all: legacyCounts?.my ?? visible.all,
    work: byStatus.InProgress ?? visible.work,
    clarification: byStatus.MoreDetails ?? visible.clarification,
    favorites: legacyCounts?.favorites ?? visible.favorites,
    drafts: byStatus.Draft ?? visible.drafts,
    closed: byStatus.Answered ?? visible.closed,
  };
}

export function portalGlobalNavigationCounts(
  tickets: TicketCountSource[],
  eventCount: number,
  legacyCounts?: PortalTicketNavigationCounts,
) {
  const visible = portalTicketCounts(tickets);
  const byStatus = legacyCounts?.byStatus ?? {};
  return {
    tickets:
      (byStatus.New ?? visible.new) +
      (byStatus.MoreDetails ?? visible.clarification),
    calendar: eventCount,
  };
}

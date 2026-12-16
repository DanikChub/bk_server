import { Prisma } from '../generated/prisma/client';

export const ticketClosureHistory = {
  where: {
    type: 6,
    isDeleted: false,
    ticketStatuses: { name: { equals: 'Answered', mode: 'insensitive' } },
  },
  orderBy: { creationTime: 'desc' },
  take: 1,
  select: { creationTime: true },
} satisfies Prisma.Tickets$ticketHistoryArgs;

export function ticketClosedAt(
  status: string,
  history: readonly { creationTime: Date }[],
): Date | null {
  return status.toLowerCase() === 'answered' ? history[0]?.creationTime ?? null : null;
}

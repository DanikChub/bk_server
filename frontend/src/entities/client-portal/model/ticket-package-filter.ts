import type { PortalTicket } from "./types";

export const matchesTicketServicePackage = (
  ticket: PortalTicket,
  servicePackageId: string,
): boolean =>
  !servicePackageId || (ticket.packageIds ?? []).includes(servicePackageId);

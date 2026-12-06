export function ticketFilesZipHref(ticketId: string) {
  return `/api/nest/tickets/${encodeURIComponent(ticketId)}/files/zip`;
}

export function ticketHistoryFilesZipHref(ticketId: string, historyId: string) {
  return `${ticketFilesZipHref(ticketId)}?scope=history&historyId=${encodeURIComponent(historyId)}`;
}

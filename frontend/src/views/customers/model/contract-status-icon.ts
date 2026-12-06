const icons = {
  complete: 'status-ok.png',
  'in progress': 'status-lightning.png',
  cancel: 'status-cross.svg',
  fallback: 'status-warning.png',
} as const;

export function legacyContractStatusIcon(statusCode: unknown): string {
  const code = String(statusCode ?? '').toLowerCase();
  const icon = code === 'complete' || code === 'in progress' || code === 'cancel'
    ? icons[code]
    : icons.fallback;
  return `/design/contract-status/${icon}`;
}

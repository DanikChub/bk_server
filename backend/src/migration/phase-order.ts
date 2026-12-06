export const LEGACY_IMPORT_PHASES = [
  'regions',
  'tenants',
  'customer-profiles',
  'ticket-statuses',
  'ticket-type',
  'tickets',
  'contract-statuses',
  'service-packages',
  'contracts',
  'files',
  'ticket-attachments',
  'ticket-history',
  'ticket-history-attachments',
] as const;

export type LegacyImportPhase = (typeof LEGACY_IMPORT_PHASES)[number];

export function resolveLegacyImportPhases(
  requestedPhase: string | undefined,
  execute: boolean,
): readonly LegacyImportPhase[] {
  if (requestedPhase === 'all') {
    if (!execute)
      throw new Error(
        'The all phase requires --execute because later phases depend on rows created by earlier phases. Preview individual phases without --execute first.',
      );
    return LEGACY_IMPORT_PHASES;
  }

  const phase = LEGACY_IMPORT_PHASES.find((item) => item === requestedPhase);
  if (phase) return [phase];

  throw new Error(
    `Usage: cli.ts import-legacy --phase=all|${LEGACY_IMPORT_PHASES.join('|')} [--batch-size=10000] [--execute]`,
  );
}

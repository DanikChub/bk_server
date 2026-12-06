export const LEGACY_HISTORY_COLLAPSE_LENGTH = 500;

export function needsHistoryMessageExpansion(text: string): boolean {
  return text.length >= LEGACY_HISTORY_COLLAPSE_LENGTH;
}

export function legacyPortalHistoryKind(
  type: number,
): 'event' | 'client' | 'reply' {
  if ([2, 3, 4].includes(type)) return 'event';
  return type === 0 ? 'client' : 'reply';
}

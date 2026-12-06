export type CustomerNameCandidate = {
  shortName?: unknown;
  longName?: unknown;
};

export function exactCustomerNameMatches<T extends CustomerNameCandidate>(
  query: string,
  candidates: T[],
): T[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) return [];

  return candidates.filter((candidate) =>
    [candidate.shortName, candidate.longName].some(
      (name) =>
        typeof name === 'string' &&
        name.trim().toLocaleLowerCase() === normalizedQuery,
    ),
  );
}

export function customerSubordinateSearchPath(query: string): string | null {
  const normalizedQuery = query.trim();
  if (normalizedQuery.length < 2) return null;

  return `customers?skipCount=0&maxResultCount=1000&searchStr=${encodeURIComponent(normalizedQuery)}`;
}

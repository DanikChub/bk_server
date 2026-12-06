export function legacyFirstHundredReportHref(
  path: string,
  source: URLSearchParams,
): string {
  const query = new URLSearchParams(source);
  query.delete("skip");
  query.delete("take");
  query.set("skipCount", "0");
  query.set("maxResultCount", "100");
  return `${path}?${query.toString()}`;
}

export function reportHref(path: string, source: URLSearchParams): string {
  return `${path}?${new URLSearchParams(source).toString()}`;
}

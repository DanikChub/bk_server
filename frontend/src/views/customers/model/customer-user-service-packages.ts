export function customerUserServicePackages(
  value: unknown,
  hasActiveContract: boolean,
): Array<{ name: string; style: string }> {
  if (!hasActiveContract || typeof value !== "string" || !value.trim()) return [];
  try {
    const packages: unknown = JSON.parse(value);
    if (!Array.isArray(packages)) return [];
    return packages
      .flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const row = item as Record<string, unknown>;
        const name = String(row.name ?? row.Name ?? "").trim();
        return name ? [{ name, style: String(row.style ?? row.Style ?? "") }] : [];
      })
      .filter(
        (item, index, list) =>
          list.findIndex((other) => other.name === item.name) === index,
      );
  } catch {
    return [];
  }
}

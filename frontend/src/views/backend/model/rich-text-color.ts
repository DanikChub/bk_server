const safeColorPattern =
  /^(#[\da-f]{3,8}|(?:rgb|hsl)a?\([\d\s.,%+-]+\)|[a-z]{1,24})$/i;

export function normalizeRichTextColor(value: string) {
  const color = value.trim();
  return safeColorPattern.test(color) ? color : null;
}

export function inlineRichTextColor(style: string) {
  const declaration = style
    .split(";")
    .map((item) => item.trim())
    .find((item) => /^color\s*:/i.test(item));
  if (!declaration) return null;
  const color = normalizeRichTextColor(
    declaration.replace(/^color\s*:\s*/i, ""),
  );
  return color ? `color: ${color}` : null;
}

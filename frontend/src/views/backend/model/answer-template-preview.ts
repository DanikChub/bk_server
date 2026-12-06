function fromCodePoint(value: number) {
  return Number.isInteger(value) && value >= 0 && value <= 0x10ffff
    ? String.fromCodePoint(value)
    : "\uFFFD";
}

export function answerTemplatePreview(value: string | null | undefined) {
  return (value ?? "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\s*br\b[^>]*>|<\/(?:p|div|li|tr|h[1-6])\s*>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#160;|&#x0*a0;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, decimal: string) =>
      fromCodePoint(Number(decimal)),
    )
    .replace(/&#x([\da-f]+);/gi, (_match, hexadecimal: string) =>
      fromCodePoint(Number.parseInt(hexadecimal, 16)),
    )
    .replace(/\s+/g, " ")
    .trim();
}

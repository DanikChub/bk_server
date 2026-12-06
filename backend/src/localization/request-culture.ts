import type { Request } from 'express';

export type RequestCulture = 'en' | 'ru';

function supportedCulture(value: unknown): RequestCulture | undefined {
  if (typeof value !== 'string') return undefined;
  const language = value.trim().replace(/^"|"$/g, '').split(/[-_]/, 1)[0]?.toLowerCase();
  return language === 'en' || language === 'ru' ? language : undefined;
}

function queryValues(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function queryCulture(request: Request): RequestCulture | undefined {
  for (const key of ['ui-culture', 'culture']) {
    for (const value of queryValues(request.query[key])) {
      const culture = supportedCulture(value);
      if (culture) return culture;
    }
  }
  return undefined;
}

function cookieCulture(cookieHeader: string | undefined): RequestCulture | undefined {
  for (const cookie of (cookieHeader ?? '').split(';')) {
    const separator = cookie.indexOf('=');
    if (separator < 0) continue;
    const name = cookie.slice(0, separator).trim();
    if (name !== '.AspNetCore.Culture' && name !== 'Abp.Localization.CultureName') {
      continue;
    }

    let value = cookie.slice(separator + 1).trim();
    try {
      value = decodeURIComponent(value);
    } catch {
      continue;
    }
    const culture = value
      .split('|')
      .map((part) => part.trim())
      .find((part) => part.startsWith('uic='))
      ?.slice(4);
    const selected = supportedCulture(culture ?? value);
    if (selected) return selected;

    const fallbackCulture = value
      .split('|')
      .map((part) => part.trim())
      .find((part) => part.startsWith('c='))
      ?.slice(2);
    const fallback = supportedCulture(fallbackCulture ?? value);
    if (fallback) return fallback;
  }
  return undefined;
}

function acceptLanguageCulture(header: string | undefined): RequestCulture | undefined {
  const accepted = (header ?? '')
    .split(',')
    .map((value, index) => {
      const [tag, ...parameters] = value.trim().split(';');
      const quality = parameters
        .map((parameter) => parameter.trim())
        .find((parameter) => parameter.startsWith('q='));
      const weight = quality ? Number(quality.slice(2)) : 1;
      return { tag, index, weight };
    })
    .filter((entry) => entry.tag && Number.isFinite(entry.weight) && entry.weight > 0)
    .sort((left, right) => right.weight - left.weight || left.index - right.index);

  for (const entry of accepted) {
    const culture = supportedCulture(entry.tag);
    if (culture) return culture;
  }
  return undefined;
}

export function requestCulture(request: Request): RequestCulture {
  return (
    queryCulture(request) ??
    cookieCulture(request.headers.cookie) ??
    acceptLanguageCulture(request.headers['accept-language']) ??
    'ru'
  );
}

export function contractStatusTitles(culture: RequestCulture) {
  if (culture === 'en') {
    return [
      { code: 'draft', title: 'Draft' },
      { code: 'cancel', title: 'Cancel' },
      { code: 'complete', title: 'Complete' },
      { code: 'in progress', title: 'In Progress' },
    ] as const;
  }
  return [
    { code: 'draft', title: 'Черновик' },
    { code: 'cancel', title: 'Отменен' },
    { code: 'complete', title: 'Завершен' },
    { code: 'in progress', title: 'В ходе выполнения' },
  ] as const;
}

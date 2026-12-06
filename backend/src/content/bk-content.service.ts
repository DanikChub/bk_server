import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';

type BkKind = 'articles' | 'news';
type BkRecord = Record<string, unknown>;

@Injectable()
export class BkContentService {
  async list(
    kind: string,
    query: Record<string, string | undefined>,
    fetcher: typeof fetch = fetch,
  ) {
    if (kind !== 'articles' && kind !== 'news') {
      throw new BadRequestException('Раздел библиотеки не найден.');
    }
    const resource = kind as BkKind;
    const skip = this.integer(query.skipCount ?? query.skip, 0, 0, 2_147_483_647);
    const requestedTake = this.integer(
      query.maxResultCount ?? query.take,
      query.maxResultCount === undefined && query.take === undefined ? 10 : 30,
      1,
      1000,
    );
    const take = Math.min(requestedTake, 50);
    const page = Math.trunc(skip / take) + 1;
    const apiUrl = process.env.BK_API_URL ?? 'https://bk.kv34.ru/api/v1/';
    const apiKey =
      process.env[resource === 'articles' ? 'BK_ARTICLE_KEY' : 'BK_NEWS_KEY'];
    if (!apiKey) {
      throw new ServiceUnavailableException('API библиотеки не настроено.');
    }

    const url = new URL(
      resource === 'articles' ? 'apostrophe-blog' : 'news',
      apiUrl.endsWith('/') ? apiUrl : `${apiUrl}/`,
    );
    url.searchParams.set('apikey', apiKey);
    url.searchParams.set(
      'includeFields',
      resource === 'articles'
        ? 'title,postType,publishedAt'
        : 'title,thumbnail,searchSummary,_purpose,publishedAt',
    );
    url.searchParams.set('published', 'true');
    url.searchParams.set('perPage', String(take));
    url.searchParams.set('page', String(page));

    let response: Response;
    try {
      response = await fetcher(url, {
        cache: 'no-store',
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new ServiceUnavailableException('Библиотека временно недоступна.');
    }

    let payload: BkRecord;
    try {
      payload = (await response.json()) as BkRecord;
    } catch (error) {
      if (error instanceof SyntaxError) return { totalCount: 0, items: [] };
      throw error;
    }
    if (
      !response.ok ||
      !Array.isArray(payload.results) ||
      typeof payload.total !== 'number'
    ) {
      throw new BadGatewayException('Некорректный ответ библиотеки.');
    }

    const items = payload.results.map((item) =>
      resource === 'articles'
        ? this.article(item as BkRecord)
        : this.news(item as BkRecord),
    );
    return { totalCount: payload.total, items };
  }

  private article(item: BkRecord) {
    return {
      Name: item.title,
      Url: item._url,
      Type: item.postType,
      PublishedAt: this.legacyDate(item.publishedAt),
    };
  }

  private news(item: BkRecord) {
    const thumbnail = item.thumbnail as BkRecord | null | undefined;
    const thumbnailItems = thumbnail?.items;
    if (!Array.isArray(thumbnailItems) || thumbnailItems.length === 0) {
      throw new BadGatewayException('Некорректный ответ библиотеки.');
    }
    const firstItem = thumbnailItems[0] as BkRecord | null | undefined;
    const pieces = firstItem?._pieces;
    if (!Array.isArray(pieces) || pieces.length === 0) {
      throw new BadGatewayException('Некорректный ответ библиотеки.');
    }
    const firstPiece = pieces[0] as BkRecord | null | undefined;
    const pieceItem = firstPiece?.item as BkRecord | undefined;
    const attachment = pieceItem?.attachment as BkRecord | undefined;
    const urls = attachment?._urls;
    if (!urls || typeof urls !== 'object' || Array.isArray(urls)) {
      throw new BadGatewayException('Некорректный ответ библиотеки.');
    }
    const imageUrls = urls as BkRecord;
    const purposes = item._purpose as BkRecord[] | undefined;
    if (!purposes || !Array.isArray(purposes)) {
      throw new BadGatewayException('Некорректный ответ библиотеки.');
    }
    return {
      Name: item.title,
      Url: item._url,
      ShortContent: item.searchSummary,
      CoverUrls: imageUrls.full ?? null,
      Purpose: purposes.map((purpose) => purpose.title),
      PublishedAt: this.legacyDate(item.publishedAt),
    };
  }

  private legacyDate(value: unknown) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return '0001-01-01T00:00:00';
    }
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
      ? '0001-01-01T00:00:00'
      : `${value}T00:00:00`;
  }

  private integer(
    value: string | undefined,
    fallback: number,
    minimum: number,
    maximum: number,
  ) {
    if (value === undefined) return fallback;
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
      throw new BadRequestException('Некорректные параметры страницы библиотеки.');
    }
    return parsed;
  }
}

import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';

type ContentKind = 'articles' | 'news';

@Injectable()
export class ContentService {
  async list(
    kind: string,
    query: Record<string, string | undefined>,
    fetcher: typeof fetch = fetch,
  ) {
    if (kind !== 'articles' && kind !== 'news') {
      throw new BadRequestException('Раздел библиотеки не найден.');
    }
    // ASP.NET binds an omitted required Int32 page parameter to 0; only take
    // has a declared default in PostsAppService. Keep both values in Int32
    // range, but do not add a page-size cap that the legacy service did not have.
    const page = this.numberParameter(query.page, 0);
    const take = this.numberParameter(query.take, 5);
    const endpoint = process.env.CONTENT_API_URL;
    const authorization = process.env.CONTENT_API_AUTHORIZATION;
    if (!endpoint || !authorization) {
      throw new ServiceUnavailableException('API библиотеки не настроено.');
    }

    const url = new URL(kind, endpoint.endsWith('/') ? endpoint : `${endpoint}/`);
    url.searchParams.set(
      'sort[0]',
      kind === 'articles' ? 'createdAt:desc' : 'publishedAt:asc',
    );
    url.searchParams.set('pagination[page]', String(page));
    url.searchParams.set('pagination[pageSize]', String(take));
    const populate =
      kind === 'articles'
        ? ['categories', 'type_material', 'seo']
        : ['regions', 'directions', 'image', 'seo'];
    populate.forEach((field, index) => url.searchParams.set(`populate[${index}]`, field));

    let response: Response;
    try {
      response = await fetcher(url, {
        headers: { Authorization: authorization },
        signal: AbortSignal.timeout(30_000),
        cache: 'no-store',
      });
    } catch {
      throw new ServiceUnavailableException('Библиотека временно недоступна.');
    }
    let result: Record<string, unknown>;
    try {
      result = (await response.json()) as Record<string, unknown>;
    } catch (error) {
      // PostsAppService catches JsonSerializationException and returns an
      // empty PagedResultDto for an unparsable provider body.
      if (error instanceof SyntaxError) return { totalCount: 0, items: [] };
      throw error;
    }
    if (!Array.isArray(result.data)) {
      throw new BadGatewayException('Некорректный ответ библиотеки.');
    }

    const items =
      kind === 'articles'
        ? result.data.map((item) => {
            const record = item as Record<string, unknown>;
            const attributes = (record.attributes ?? record) as Record<string, unknown>;
            return {
              Id: record.id,
              Title: attributes.title,
              Text: attributes.text,
              Slug: attributes.slug,
              // These DTO fields are not mapped by the legacy AutoMapper profile.
              CategoryName: null,
              TypeMaterial: null,
              Seo: attributes.seo,
              StartDate: attributes.startDate,
              CreationTime: attributes.createdAt,
              LastModificationTime: attributes.updatedAt,
              PublishedAt: attributes.publishedAt,
            };
          })
        : result.data;
    // PostsAppService constructs PagedResultDto with response.Data.Count, so
    // TotalCount is the number on this page (not Strapi's global total).
    return { totalCount: items.length, items };
  }

  private numberParameter(value: string | undefined, fallback: number) {
    if (value === undefined) return fallback;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < -2_147_483_648 || parsed > 2_147_483_647) {
      throw new BadRequestException('Некорректные параметры страницы библиотеки.');
    }
    return parsed;
  }
}

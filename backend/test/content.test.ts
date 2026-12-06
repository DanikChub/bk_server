import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { ContentService } from '../src/content/content.service';

test('content adapter preserves legacy request params and Strapi article projection', async () => {
  const service = new ContentService();
  const previous = {
    url: process.env.CONTENT_API_URL,
    authorization: process.env.CONTENT_API_AUTHORIZATION,
  };
  process.env.CONTENT_API_URL = 'https://content.test/api';
  process.env.CONTENT_API_AUTHORIZATION = 'Bearer test-token';
  let requested: URL | undefined;
  let authorization = '';
  try {
    const result = await service.list(
      'articles',
      { page: '2', take: '20' },
      async (input, init) => {
        requested = new URL(String(input));
        authorization = new Headers(init?.headers).get('Authorization') ?? '';
        return Response.json({
          data: [
            {
              id: 42,
              attributes: {
                title: 'Статья',
                text: 'Текст',
                slug: 'article',
                createdAt: '2026-01-01T00:00:00Z',
                updatedAt: '2026-01-02T00:00:00Z',
                publishedAt: '2026-01-03T00:00:00Z',
              },
            },
          ],
          meta: { pagination: { total: 17 } },
        });
      },
    );

    assert.equal(requested?.origin, 'https://content.test');
    assert.equal(requested?.pathname, '/api/articles');
    assert.equal(requested?.searchParams.get('sort[0]'), 'createdAt:desc');
    assert.equal(requested?.searchParams.get('pagination[page]'), '2');
    assert.equal(requested?.searchParams.get('pagination[pageSize]'), '20');
    assert.equal(requested?.searchParams.get('populate[0]'), 'categories');
    assert.equal(requested?.searchParams.get('populate[2]'), 'seo');
    assert.equal(authorization, 'Bearer test-token');
    assert.equal(result.totalCount, 1);
    assert.deepEqual(Object.keys(result).sort(), ['items', 'totalCount']);
    assert.deepEqual(result.items[0], {
      Id: 42,
      Title: 'Статья',
      Text: 'Текст',
      Slug: 'article',
      CategoryName: null,
      TypeMaterial: null,
      Seo: undefined,
      StartDate: undefined,
      CreationTime: '2026-01-01T00:00:00Z',
      LastModificationTime: '2026-01-02T00:00:00Z',
      PublishedAt: '2026-01-03T00:00:00Z',
    });
  } finally {
    if (previous.url === undefined) delete process.env.CONTENT_API_URL;
    else process.env.CONTENT_API_URL = previous.url;
    if (previous.authorization === undefined)
      delete process.env.CONTENT_API_AUTHORIZATION;
    else process.env.CONTENT_API_AUTHORIZATION = previous.authorization;
  }
});

test('news PagedResultDto totalCount is the page count, independent of provider total', async () => {
  const service = new ContentService();
  const previous = {
    url: process.env.CONTENT_API_URL,
    authorization: process.env.CONTENT_API_AUTHORIZATION,
  };
  process.env.CONTENT_API_URL = 'https://content.test/api';
  process.env.CONTENT_API_AUTHORIZATION = 'Bearer test-token';
  try {
    const result = await service.list('news', { page: '3', take: '2' }, async () =>
      Response.json({
        data: [
          { id: 8, attributes: { title: 'Новость 1' } },
          { id: 9, attributes: { title: 'Новость 2' } },
        ],
        meta: { pagination: { total: 45 } },
      }),
    );
    assert.equal(result.totalCount, 2);
    assert.deepEqual(result.items, [
      { id: 8, attributes: { title: 'Новость 1' } },
      { id: 9, attributes: { title: 'Новость 2' } },
    ]);
  } finally {
    if (previous.url === undefined) delete process.env.CONTENT_API_URL;
    else process.env.CONTENT_API_URL = previous.url;
    if (previous.authorization === undefined)
      delete process.env.CONTENT_API_AUTHORIZATION;
    else process.env.CONTENT_API_AUTHORIZATION = previous.authorization;
  }
});

test('content adapter rejects unknown sections, invalid paging and malformed providers', async () => {
  const service = new ContentService();
  await assert.rejects(() => service.list('secret', {}), BadRequestException);
  await assert.rejects(
    () => service.list('news', { take: '2147483648' }),
    BadRequestException,
  );

  const previous = {
    url: process.env.CONTENT_API_URL,
    authorization: process.env.CONTENT_API_AUTHORIZATION,
  };
  process.env.CONTENT_API_URL = 'https://content.test/api/';
  process.env.CONTENT_API_AUTHORIZATION = 'Bearer test-token';
  try {
    const unparsable = await service.list(
      'news',
      {},
      async () => new Response('not json'),
    );
    assert.deepEqual(unparsable, { totalCount: 0, items: [] });
    await assert.rejects(
      () => service.list('news', {}, async () => Response.json({ data: null })),
      BadGatewayException,
    );
  } finally {
    if (previous.url === undefined) delete process.env.CONTENT_API_URL;
    else process.env.CONTENT_API_URL = previous.url;
    if (previous.authorization === undefined)
      delete process.env.CONTENT_API_AUTHORIZATION;
    else process.env.CONTENT_API_AUTHORIZATION = previous.authorization;
  }
});

test('Posts paging defaults and provider status preserve the legacy adapter behavior', async () => {
  const service = new ContentService();
  const previous = {
    url: process.env.CONTENT_API_URL,
    authorization: process.env.CONTENT_API_AUTHORIZATION,
  };
  process.env.CONTENT_API_URL = 'https://content.test/api/';
  process.env.CONTENT_API_AUTHORIZATION = 'Bearer test-token';
  let requested: URL | undefined;
  try {
    const result = await service.list('articles', { take: '80' }, async (input) => {
      requested = new URL(String(input));
      return Response.json(
        { data: [{ id: 1, attributes: { title: 'Статья' } }] },
        { status: 503 },
      );
    });
    assert.equal(requested?.searchParams.get('pagination[page]'), '0');
    assert.equal(requested?.searchParams.get('pagination[pageSize]'), '80');
    assert.equal(result.totalCount, 1);
  } finally {
    if (previous.url === undefined) delete process.env.CONTENT_API_URL;
    else process.env.CONTENT_API_URL = previous.url;
    if (previous.authorization === undefined)
      delete process.env.CONTENT_API_AUTHORIZATION;
    else process.env.CONTENT_API_AUTHORIZATION = previous.authorization;
  }
});

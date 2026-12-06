import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BadGatewayException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { BkContentService } from '../src/content/bk-content.service';

test('BK articles preserve the legacy provider query, paging clamp, total and DTO', async () => {
  const service = new BkContentService();
  const previous = {
    url: process.env.BK_API_URL,
    key: process.env.BK_ARTICLE_KEY,
  };
  process.env.BK_API_URL = 'https://bk.test/api/v1';
  process.env.BK_ARTICLE_KEY = 'article-test-key';
  let requested: URL | undefined;
  try {
    const result = await service.list(
      'articles',
      { skipCount: '100', maxResultCount: '100' },
      async (input) => {
        requested = new URL(String(input));
        return Response.json({
          total: 317,
          results: [
            {
              title: 'Публикация',
              _url: '/articles/publication',
              postType: 'Статья',
              publishedAt: '2026-03-04',
            },
          ],
        });
      },
    );

    assert.equal(requested?.pathname, '/api/v1/apostrophe-blog');
    assert.equal(requested?.searchParams.get('apikey'), 'article-test-key');
    assert.equal(
      requested?.searchParams.get('includeFields'),
      'title,postType,publishedAt',
    );
    assert.equal(requested?.searchParams.get('published'), 'true');
    assert.equal(requested?.searchParams.get('perPage'), '50');
    assert.equal(requested?.searchParams.get('page'), '3');
    assert.deepEqual(result, {
      totalCount: 317,
      items: [
        {
          Name: 'Публикация',
          Url: '/articles/publication',
          Type: 'Статья',
          PublishedAt: '2026-03-04T00:00:00',
        },
      ],
    });
  } finally {
    if (previous.url === undefined) delete process.env.BK_API_URL;
    else process.env.BK_API_URL = previous.url;
    if (previous.key === undefined) delete process.env.BK_ARTICLE_KEY;
    else process.env.BK_ARTICLE_KEY = previous.key;
  }
});

test('BK news projects image, purposes and date into the legacy NewsDto', async () => {
  const service = new BkContentService();
  const previous = {
    url: process.env.BK_API_URL,
    key: process.env.BK_NEWS_KEY,
  };
  process.env.BK_API_URL = 'https://bk.test/api/v1/';
  process.env.BK_NEWS_KEY = 'news-test-key';
  let requested: URL | undefined;
  try {
    const result = await service.list('news', { skip: '5', take: '5' }, async (input) => {
      requested = new URL(String(input));
      return Response.json({
        total: 19,
        results: [
          {
            title: 'Новость',
            _url: '/news/item',
            searchSummary: 'Краткое описание',
            publishedAt: '2026-12-01',
            thumbnail: {
              items: [
                {
                  _pieces: [
                    {
                      item: {
                        attachment: { _urls: { full: 'https://img.test/cover.jpg' } },
                      },
                    },
                  ],
                },
              ],
            },
            _purpose: [{ title: 'Бухгалтерия' }, { title: 'Налоги' }],
          },
        ],
      });
    });

    assert.equal(requested?.pathname, '/api/v1/news');
    assert.equal(requested?.searchParams.get('apikey'), 'news-test-key');
    assert.equal(
      requested?.searchParams.get('includeFields'),
      'title,thumbnail,searchSummary,_purpose,publishedAt',
    );
    assert.equal(requested?.searchParams.get('page'), '2');
    assert.deepEqual(result, {
      totalCount: 19,
      items: [
        {
          Name: 'Новость',
          Url: '/news/item',
          ShortContent: 'Краткое описание',
          CoverUrls: 'https://img.test/cover.jpg',
          Purpose: ['Бухгалтерия', 'Налоги'],
          PublishedAt: '2026-12-01T00:00:00',
        },
      ],
    });
  } finally {
    if (previous.url === undefined) delete process.env.BK_API_URL;
    else process.env.BK_API_URL = previous.url;
    if (previous.key === undefined) delete process.env.BK_NEWS_KEY;
    else process.env.BK_NEWS_KEY = previous.key;
  }
});

test('BK content validates paging and credentials and matches deserialization failure behavior', async () => {
  const service = new BkContentService();
  await assert.rejects(() => service.list('unknown', {}), BadRequestException);
  await assert.rejects(
    () => service.list('articles', { maxResultCount: '0' }),
    BadRequestException,
  );
  await assert.rejects(
    () => service.list('articles', { skipCount: '-1' }),
    BadRequestException,
  );
  await assert.rejects(
    () => service.list('articles', { maxResultCount: '1001' }),
    BadRequestException,
  );
  await assert.rejects(
    () => service.list('articles', { skipCount: '2147483648' }),
    BadRequestException,
  );

  const previous = {
    url: process.env.BK_API_URL,
    key: process.env.BK_ARTICLE_KEY,
    newsKey: process.env.BK_NEWS_KEY,
  };
  process.env.BK_API_URL = 'https://bk.test/api/v1/';
  delete process.env.BK_ARTICLE_KEY;
  try {
    await assert.rejects(() => service.list('articles', {}), ServiceUnavailableException);
    process.env.BK_ARTICLE_KEY = 'article-test-key';
    const invalidJson = await service.list(
      'articles',
      {},
      async () => new Response('not json'),
    );
    assert.deepEqual(invalidJson, { totalCount: 0, items: [] });
    await assert.rejects(
      () =>
        service.list('articles', {}, async () =>
          Response.json({ total: 1, results: null }),
        ),
      BadGatewayException,
    );

    process.env.BK_NEWS_KEY = 'news-test-key';
    await assert.rejects(
      () =>
        service.list('news', {}, async () =>
          Response.json({
            total: 1,
            results: [
              {
                title: 'Новость без изображения',
                _purpose: [],
                thumbnail: { items: [] },
              },
            ],
          }),
        ),
      BadGatewayException,
    );
  } finally {
    if (previous.url === undefined) delete process.env.BK_API_URL;
    else process.env.BK_API_URL = previous.url;
    if (previous.key === undefined) delete process.env.BK_ARTICLE_KEY;
    else process.env.BK_ARTICLE_KEY = previous.key;
    if (previous.newsKey === undefined) delete process.env.BK_NEWS_KEY;
    else process.env.BK_NEWS_KEY = previous.newsKey;
  }
});

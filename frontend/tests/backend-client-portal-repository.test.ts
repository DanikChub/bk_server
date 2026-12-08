import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpPortalRepository } from '../src/entities/client-portal/api/http-repository';
import { filterPortalContracts } from '../src/entities/client-portal/model/contracts';

const profile = {
  id: 'client-user',
  name: 'Клиент Тестовый',
  position: '',
  phone: '',
  email: '',
  birthDate: '',
  organization: { name: 'Компания', address: '', inn: '', kpp: '', active: true },
  colleagues: [],
};

function portalSnapshot() {
  const ticket = (id: string) => ({
    id,
    subject: 'Тестовая заявка',
    description: 'Описание',
    status: 'Новая' as const,
    section: 'Консультация',
    createdAt: '2026-12-01T10:00:00Z',
    specialist: 'Не назначен',
    favorite: false,
    rating: null,
    attachments: [],
    messages: [],
  });
  return {
    profile,
    tickets: [ticket('42'), ticket('43')],
    contracts: [],
    ticketTypes: [{ id: 'written-type', name: 'Письменная' }],
    ticketSections: [{ id: 'section', name: 'Консультация' }],
    ticketContracts: [{ id: 'active-contract', number: '2026/1', startsAt: '2026-01-01', endsAt: '2026-12-31' }],
    events: [],
    content: { news: [], articles: [] },
  };
}

test('client profile contract search follows the legacy contract-name-only filter', () => {
  const contracts = [
    { id: '1', number: ' 2026/17 ', statusTitle: 'Active', package: 'Закупки', startsAt: '', endsAt: '', progress: 0, active: false, months: [] },
    { id: '2', number: '2025/03', statusTitle: 'Closed', package: '2026/17 consulting', startsAt: '', endsAt: '', progress: 0, active: false, months: [] },
  ];
  assert.deepEqual(filterPortalContracts(contracts, ' 2026/17 ').map((item) => item.id), ['1']);
});

test('client ticket reply, creation and renewal use Nest endpoints and multipart uploads', async (t) => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body?: BodyInit | null }> = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({ url, method, body: init?.body });
    if (url === '/api/nest/catalogs/ticket-types') {
      return Response.json({ items: [{ Id: 'written-type', Name: 'Письменная' }] });
    }
    if (url === '/api/nest/ticket-sections') {
      return Response.json({ items: [{ Id: 'section', Name: 'Консультация' }] });
    }
    if (url === '/api/nest/tickets/42/reply') return Response.json({ Id: 'history-id' });
    if (url === '/api/nest/tickets/42/rating') return Response.json({});
    if (url === '/api/nest/tickets/42/draft') return Response.json({ Id: '42' }, { status: 201 });
    if (url === '/api/nest/tickets') return Response.json({ Id: '43' }, { status: 201 });
    if (url === '/api/nest/portal/renewals') return Response.json({ Id: '44' }, { status: 201 });
    if (url === '/api/nest/portal/avatar') return Response.json({ id: 'avatar-id' }, { status: 201 });
    if (url === '/api/nest/portal') return Response.json(portalSnapshot());
    if (url.startsWith('/api/nest/events?start=')) {
      return Response.json([{
        Id: 'calendar-event',
        Title: 'Событие календаря',
        EventDate: '2026-12-10T12:00:00.000Z',
        EventType: 1,
        ExtraProperties: JSON.stringify({ completed: true }),
      }]);
    }
    if (url.startsWith('/api/nest/calendars/count-days?')) {
      return Response.json({ countDays: 31, countWorkdays: 22, countWeekends: 8, countHolidays: 1 });
    }
    if (url.startsWith('/api/nest/content/articles')) {
      return Response.json({
        totalCount: 1,
        items: [{ Id: 42, Title: 'Article title', Text: 'Article body', Slug: 'consultation/article' }],
      });
    }
    if (url.startsWith('/api/nest/content/news')) {
      return Response.json({
        totalCount: 1,
        items: [{ id: 8, attributes: { title: 'News title', body: 'News body', slug: 'news-story' } }],
      });
    }
    throw new Error(`Unexpected request: ${method} ${url}`);
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const withContent = await httpPortalRepository.load(undefined, { includeContent: true });
  assert.deepEqual(withContent.content.articles, [
    { id: 'article-42', title: 'Article title', body: 'Article body', icon: 'a9517.png', url: 'https://bk.kv34.ru/posts/consultation/article' },
  ]);
  assert.deepEqual(withContent.content.news, [
    { id: 'news-8', title: 'News title', body: 'News body', icon: 'a9517.png', url: 'https://bk.kv34.ru/news/news-story' },
  ]);
  assert.ok(calls.some((call) => call.url === '/api/nest/content/articles?page=0&take=5'));
  assert.ok(calls.some((call) => call.url === '/api/nest/content/news?page=0&take=5'));
  const calendar = await httpPortalRepository.loadCalendar('2026-12');
  assert.deepEqual(calendar.events, [{
    id: 'calendar-event',
    title: 'Событие календаря',
    date: '2026-12-10',
    completed: true,
    important: true,
  }]);
  assert.deepEqual(calendar.summary, {
    countDays: 31,
    countWorkdays: 22,
    countWeekends: 8,
    countHolidays: 1,
  });
  const calendarCall = calls.find((call) => call.url.startsWith('/api/nest/events?start='));
  assert.ok(calendarCall);
  const eventRange = new URL(calendarCall.url, 'http://localhost').searchParams;
  assert.equal(eventRange.get('start'), new Date(new Date(2026, 11, 1).getTime() - 1).toISOString());
  assert.equal(eventRange.get('end'), new Date(2027, 0, 1).toISOString());
  assert.ok(calls.some((call) => call.url.startsWith('/api/nest/calendars/count-days?')));

  await httpPortalRepository.reply('42', 'Клиентское уточнение', []);
  assert.ok(calls.some((call) => call.url === '/api/nest/tickets/42/reply'));
  assert.ok(!calls.some((call) => call.url === '/api/v1/tickets/42/reply'));
  assert.ok(calls.some((call) => call.url === '/api/nest/portal'));
  assert.ok(!calls.some((call) => call.url === '/api/v1/portal'));

  const created = await httpPortalRepository.saveQuestion({
    subject: 'Новая заявка',
    description: 'Нужна консультация',
    ticketTypeId: 'written-type',
    ticketSectionId: 'section',
    contractId: 'active-contract',
    draft: false,
    files: [],
    existingAttachments: [],
  });
  assert.equal(created.id, '43');
  const createCall = calls.find((call) => call.url === '/api/nest/tickets' && call.method === 'POST');
  assert.ok(createCall);
  assert.deepEqual(JSON.parse(String(createCall.body)), {
    subject: 'Новая заявка',
    description: 'Нужна консультация',
    ticketTypeId: 'written-type',
    ticketSectionId: 'section',
    contractId: 'active-contract',
    draft: false,
  });
  assert.equal(calls.some((call) => call.url === '/api/nest/ticket-sections'), false);
  assert.equal(calls.some((call) => call.url === '/api/v1/catalogs/ticket-types'), false);

  await httpPortalRepository.saveQuestion({
    id: '42',
    subject: 'Черновик без выбранного договора',
    description: 'При публикации Nest выбирает договор с максимальной датой окончания.',
    ticketTypeId: 'written-type',
    ticketSectionId: null,
    contractId: null,
    draft: false,
    files: [],
    existingAttachments: [],
  });
  const publishCall = calls.find((call) => call.url === '/api/nest/tickets/42/draft');
  assert.ok(publishCall);
  assert.deepEqual(JSON.parse(String(publishCall.body)), {
    subject: 'Черновик без выбранного договора',
    description: 'При публикации Nest выбирает договор с максимальной датой окончания.',
    ticketTypeId: 'written-type',
    ticketSectionId: null,
    contractId: null,
    draft: false,
  });

  const file = new File(['документ'], 'request.txt', { type: 'text/plain' });
  await httpPortalRepository.requestRenewal('expired-contract', 'Просим продлить', [file]);
  const renewalCall = calls.find((call) => call.url === '/api/nest/portal/renewals');
  assert.ok(renewalCall?.body instanceof FormData);
  const form = renewalCall.body as FormData;
  assert.deepEqual(JSON.parse(String(form.get('data'))), {
    contractId: 'expired-contract',
    description: 'Просим продлить',
  });
  assert.equal((form.get('files') as File).name, 'request.txt');
  assert.equal(calls.some((call) => call.url === '/api/v1/portal/renewals'), false);

  const avatar = new File(['avatar'], 'avatar.png', { type: 'image/png' });
  const updatedProfile = await httpPortalRepository.updateAvatar(avatar);
  assert.equal(updatedProfile.id, profile.id);
  const avatarCall = calls.find((call) => call.url === '/api/nest/portal/avatar');
  assert.ok(avatarCall?.body instanceof FormData);
  assert.equal(((avatarCall.body as FormData).get('file') as File).name, 'avatar.png');
  assert.equal(calls.some((call) => call.url === '/api/v1/profile/avatar'), false);
  assert.ok(calls.some((call) => call.url.startsWith('/api/nest/content/articles?')));
  assert.ok(calls.some((call) => call.url.startsWith('/api/nest/content/news?')));
  assert.ok(calls.some((call) => call.url === '/api/nest/content/articles?page=0&take=5'));
  assert.ok(calls.some((call) => call.url === '/api/nest/content/news?page=0&take=5'));
  assert.equal(calls.some((call) => call.url.startsWith('/api/v1/content/')), false);

  await httpPortalRepository.rate('42', 4.5, 'Комментарий клиента');
  const ratingCall = calls.find((call) => call.url === '/api/nest/tickets/42/rating');
  assert.ok(ratingCall);
  assert.equal(ratingCall.method, 'POST');
  assert.deepEqual(JSON.parse(String(ratingCall.body)), {
    rating: 4.5,
    comment: 'Комментарий клиента',
  });
});

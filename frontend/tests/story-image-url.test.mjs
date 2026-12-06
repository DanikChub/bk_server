import assert from 'node:assert/strict';
import test from 'node:test';
import { storyImageUrl } from '../src/views/client-portal/model/story-image-url.ts';

test('story blob IDs and compatibility URLs use the authenticated Nest asset route', () => {
  const id = '650e8400-e29b-41d4-a716-446655440000';
  assert.equal(storyImageUrl(id), `/api/nest/assets/stories/${id}`);
  assert.equal(storyImageUrl(`/api/content/stories/${id}`), `/api/nest/assets/stories/${id}`);
  assert.equal(storyImageUrl('https://cdn.example/story.png'), 'https://cdn.example/story.png');
});

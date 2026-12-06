export function storyImageUrl(value: string) {
  if (value.startsWith('/api/content/stories/'))
    return value.replace('/api/content/stories/', '/api/nest/assets/stories/');
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(value))
    return `/api/nest/assets/stories/${value}`;
  return value;
}

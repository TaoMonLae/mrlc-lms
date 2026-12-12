import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

test('shared devices always reauthorize library files and video media and retire old copies', async () => {
  const handlers = new Map<string, (event: object) => void>();
  const retired: string[] = [];
  const location = new URL('https://school.example');
  runInNewContext(readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'), {
    URL,
    location,
    self: { addEventListener: handlers.set.bind(handlers), clients: { claim: () => {} } },
    caches: {
      keys: async () => ['mrlc-learning-resources-v1', 'static-mrlc-v4-brand'],
      delete: async (key: string) => retired.push(key),
    },
  });
  let activation: Promise<unknown> | undefined;
  handlers.get('activate')!({
    waitUntil: (work: Promise<unknown>) => {
      activation = work;
    },
  });
  await activation;
  assert.deepEqual(retired, ['mrlc-learning-resources-v1', 'static-mrlc-v4-brand']);
  for (const path of ['/uploads/library/lesson.pdf', '/uploads/videos/cover.png', '/api/ebooks/abc/content']) {
    handlers.get('fetch')!({
      request: { method: 'GET', url: new URL(path, location).href, mode: 'navigate' },
      respondWith: () => assert.fail('Protected media must use the authenticated network response'),
    });
  }
});

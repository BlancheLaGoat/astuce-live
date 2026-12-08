import { vi } from 'vitest';
import { fetchFirst } from '../../worker/feeds.js';

afterEach(() => vi.restoreAllMocks());

test('fetchFirst gives up on a hanging upstream and uses the fallback URL', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    if (url === 'https://hang') return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
    return Promise.resolve(new Response('ok'));
  });
  const buf = await fetchFirst(['https://hang', 'https://good'], { timeoutMs: 50 });
  expect(new TextDecoder().decode(buf)).toBe('ok');
});

test('fetchFirst treats 204 / empty body as failure', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
  await expect(fetchFirst(['https://a'], { timeoutMs: 50 })).rejects.toThrow(/204/);
});

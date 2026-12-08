import { createCache } from '../../worker/cache.js';

const clock = () => { const c = { t: 0 }; c.now = () => c.t; return c; };

test('cached calls loader once within ttl', async () => {
  const c = clock(); const { cached } = createCache(); let n = 0;
  const load = async () => ++n;
  await cached('k', 20000, load, c.now); c.t = 19000;
  const r = await cached('k', 20000, load, c.now);
  expect(n).toBe(1); expect(r).toEqual({ value: 1, fetchedAt: 0, stale: false });
});

test('cached reloads after ttl', async () => {
  const c = clock(); const { cached } = createCache(); let n = 0;
  const load = async () => ++n;
  await cached('k', 20000, load, c.now); c.t = 21000;
  const r = await cached('k', 20000, load, c.now);
  expect(n).toBe(2); expect(r).toEqual({ value: 2, fetchedAt: 21000, stale: false });
});

test('cached returns stale on loader error', async () => {
  const c = clock(); const { cached } = createCache();
  await cached('k', 20000, async () => 'old', c.now); c.t = 25000;
  const r = await cached('k', 20000, async () => { throw new Error('down'); }, c.now);
  expect(r).toEqual({ value: 'old', fetchedAt: 0, stale: true });
});

test('cached rethrows when no previous value', async () => {
  const { cached } = createCache();
  await expect(cached('k', 20000, async () => { throw new Error('down'); })).rejects.toThrow('down');
});

test('concurrent calls share one in-flight loader', async () => {
  const { cached } = createCache(); let n = 0;
  const load = () => new Promise((r) => setTimeout(() => r(++n), 10));
  const [a, b] = await Promise.all([cached('k', 20000, load), cached('k', 20000, load)]);
  expect(n).toBe(1); expect(a.value).toBe(1); expect(b.value).toBe(1);
});

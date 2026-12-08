import { vi } from 'vitest';
import worker, { resetState } from '../../worker/index.js';

const stops = [{ id: 'TCAR:ST:A', name: 'A', lat: 49, lon: 1, quays: ['TCAR:A1'] }];
const env = { ASSETS: { fetch: vi.fn(async (req) => {
  const u = new URL(req.url ?? req);
  if (u.pathname === '/data/stops.json') return Response.json(stops);
  if (u.pathname === '/data/trips.json') return Response.json({});
  return new Response('asset:' + u.pathname);
}) } };

beforeEach(() => { resetState(); vi.restoreAllMocks(); });
const get = (p) => worker.fetch(new Request('https://x.dev' + p), env);

test('GET /api/departures without stop → 400', async () => {
  expect((await get('/api/departures')).status).toBe(400);
});

test('GET /api/departures?stop=unknown → 404', async () => {
  expect((await get('/api/departures?stop=nope')).status).toBe(404);
});

test('GET /api/vehicles upstream 500 and no cache → 502 json', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('err', { status: 500 }));
  const r = await get('/api/vehicles');
  expect(r.status).toBe(502);
  expect(await r.json()).toEqual({ error: 'upstream' });
});

test('GET /api/vehicles returns normalized vehicles', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ entity: [{ id: 'a', vehicle: { position: { latitude: 49, longitude: 1 } } }] }));
  const r = await get('/api/vehicles');
  const body = await r.json();
  expect(r.headers.get('cache-control')).toBe('public, max-age=20');
  expect(body.stale).toBe(false);
  expect(body.vehicles[0]).toMatchObject({ id: 'a', lat: 49, lon: 1 });
});

test('non-/api path is delegated to env.ASSETS', async () => {
  expect(await (await get('/index.html')).text()).toBe('asset:/index.html');
});

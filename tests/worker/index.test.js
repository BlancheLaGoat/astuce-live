import { vi } from 'vitest';
import worker, { resetState } from '../../worker/index.js';

const stops = [{ id: 'TCAR:ST:A', name: 'A', lat: 49, lon: 1, quays: ['TCAR:A1'] }];
const env = { ASSETS: { fetch: vi.fn(async (req) => {
  const u = new URL(req.url ?? req);
  if (u.pathname === '/data/stops.json') return Response.json(stops);
  if (u.pathname === '/data/trips.json') return Response.json({});
  return new Response('asset:' + u.pathname);
}) } };

beforeEach(() => { resetState(); vi.restoreAllMocks(); env.ASSETS.fetch.mockClear(); });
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

test('GET /api/vehicles exposes the feed header timestamp as feedTs', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ header: { timestamp: '1796751726' }, entity: [] }));
  expect((await (await get('/api/vehicles')).json()).feedTs).toBe(1796751726);
});

test('GET /api/vehicles: good value then upstream down → stale:true with last value', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ entity: [{ id: 'a', vehicle: { position: { latitude: 49, longitude: 1 } } }] }));
    await get('/api/vehicles');
    vi.setSystemTime(Date.now() + 25_000);
    globalThis.fetch.mockResolvedValue(new Response(null, { status: 204 }));
    const body = await (await get('/api/vehicles')).json();
    expect(body.stale).toBe(true);
    expect(body.vehicles).toHaveLength(1);
  } finally { vi.useRealTimers(); }
});

test('GET /api/departures does not load trips.json (CPU budget)', async () => {
  const GtfsRealtimeBindings = (await import('gtfs-realtime-bindings')).default;
  const T = GtfsRealtimeBindings.transit_realtime;
  const pb = T.FeedMessage.encode(T.FeedMessage.fromObject({ header: { gtfsRealtimeVersion: '2.0', timestamp: 5 }, entity: [] })).finish();
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(pb));
  const r = await get('/api/departures?stop=TCAR:ST:A');
  expect(r.status).toBe(200);
  expect(env.ASSETS.fetch.mock.calls.map((c) => new URL(c[0].url).pathname)).not.toContain('/data/trips.json');
});

test('non-/api path is delegated to env.ASSETS', async () => {
  expect(await (await get('/index.html')).text()).toBe('asset:/index.html');
});

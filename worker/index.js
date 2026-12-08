import { createCache } from './cache.js';
import { fetchVehiclesJson, fetchTripUpdates, fetchAlertsFeed } from './feeds.js';
import { normalizeVehicles, indexTripUpdates, departuresForStation, normalizeAlerts } from './normalize.js';

const TTL = 20_000;
let cache = createCache();
let staticData = null; // Promise<Map<stationId, station>>

export function resetState() {
  cache = createCache();
  staticData = null;
}

function loadStatic(env, base) {
  if (!staticData) {
    staticData = (async () => {
      const get = async (p) => {
        const r = await env.ASSETS.fetch(new Request(new URL(p, base)));
        if (!r.ok) throw new Error(`asset ${p}: ${r.status}`);
        return r.json();
      };
      const stops = await get('/data/stops.json');
      return new Map(stops.map((s) => [s.id, s]));
    })().catch((e) => { staticData = null; throw e; });
  }
  return staticData;
}

/** Feed header timestamp (s) as a number, or null. */
const feedTs = (ts) => (ts == null || Number(ts) <= 0 ? null : Number(ts));

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': status === 200 ? 'public, max-age=20' : 'no-store' },
  });

async function api(url, env) {
  const nowS = () => Math.floor(Date.now() / 1000);
  switch (url.pathname) {
    case '/api/vehicles': {
      const r = await cache.cached('vehicles', TTL, async () => {
        const raw = await fetchVehiclesJson();
        return { feedTs: feedTs(raw.header?.timestamp), vehicles: normalizeVehicles(raw) };
      });
      return json({ fetchedAt: r.fetchedAt, feedTs: r.value.feedTs, stale: r.stale, vehicles: r.value.vehicles });
    }
    case '/api/departures': {
      const stop = url.searchParams.get('stop');
      if (!stop) return json({ error: 'missing stop' }, 400);
      const stations = await loadStatic(env, url);
      const station = stations.get(stop);
      if (!station) return json({ error: 'unknown stop' }, 404);
      const r = await cache.cached('tu', TTL, async () => {
        const feed = await fetchTripUpdates();
        return { feedTs: feedTs(feed.header?.timestamp), tus: indexTripUpdates(feed) };
      });
      return json({ fetchedAt: r.fetchedAt, feedTs: r.value.feedTs, stale: r.stale, stop, departures: departuresForStation(r.value.tus, station.quays, nowS()) });
    }
    case '/api/alerts': {
      const r = await cache.cached('alerts', TTL, async () => fetchAlertsFeed());
      return json({ fetchedAt: r.fetchedAt, feedTs: feedTs(r.value.header?.timestamp), stale: r.stale, alerts: normalizeAlerts(r.value, nowS()) });
    }
    default:
      return json({ error: 'not found' }, 404);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await api(url, env);
    } catch (e) {
      console.error(e);
      return json({ error: 'upstream' }, 502);
    }
  },
};

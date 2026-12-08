async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

export async function getStatic() {
  const [routes, stops, shapes, trips] = await Promise.all(
    ['routes', 'stops', 'shapes', 'trips'].map((n) => getJson(`/data/${n}.json`)));
  return { routes, stops, shapes, trips };
}

export const getVehicles = () => getJson('/api/vehicles');
export const getDepartures = (stationId) => getJson(`/api/departures?stop=${encodeURIComponent(stationId)}`);
export const getAlerts = () => getJson('/api/alerts');

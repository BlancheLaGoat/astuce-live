import GtfsRealtimeBindings from 'gtfs-realtime-bindings';

const { transit_realtime: T } = GtfsRealtimeBindings;

export const URLS = {
  vehicles: ['https://gtfs.bus-tracker.fr/gtfs-rt/tcar/vehicle-positions.json'],
  tripUpdates: ['https://api.mrn.cityway.fr/dataflow/horaire-tc-tr/download?provider=TCAR&dataFormat=gtfs-rt'],
  alerts: [
    'https://hexatransit.fr/datasets/services_rt/astuce/service_alerts.pb',
    'https://gtfs.bus-tracker.fr/gtfs-rt/tcar/service-alerts',
  ],
};

/** First URL answering 200 with a non-empty body within timeoutMs; otherwise throws the last error. */
export async function fetchFirst(urls, { timeoutMs = 8000 } = {}) {
  let lastErr;
  for (const url of urls) {
    try {
      const signal = AbortSignal.timeout(timeoutMs);
      const res = await fetch(url, { headers: { 'user-agent': 'astuce-live (personal PWA)' }, signal });
      const buf = new Uint8Array(await res.arrayBuffer());
      if (res.status === 200 && buf.length > 0) return buf;
      lastErr = new Error(`${url}: status ${res.status}, ${buf.length} bytes`);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

export async function fetchVehiclesJson() {
  return JSON.parse(new TextDecoder().decode(await fetchFirst(URLS.vehicles)));
}
export async function fetchTripUpdates() {
  return T.FeedMessage.decode(await fetchFirst(URLS.tripUpdates));
}
export async function fetchAlertsFeed() {
  return T.FeedMessage.decode(await fetchFirst(URLS.alerts));
}

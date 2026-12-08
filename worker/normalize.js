import GtfsRealtimeBindings from 'gtfs-realtime-bindings';

const { transit_realtime: T } = GtfsRealtimeBindings;
const plain = (type, msg) => type.toObject(msg, { enums: String, longs: Number });
const num = (v) => (v === undefined || v === null || v === '' ? null : Number(v));

/** GTFS-RT JSON (bus-tracker) → compact vehicles. */
export function normalizeVehicles(json) {
  const out = [];
  for (const e of json?.entity ?? []) {
    const v = e.vehicle;
    const p = v?.position;
    if (!p || p.latitude == null || p.longitude == null) continue;
    out.push({
      id: v.vehicle?.id ?? e.id,
      tripId: v.trip?.tripId ?? null,
      routeId: v.trip?.routeId ?? null,
      lat: p.latitude,
      lon: p.longitude,
      bearing: num(p.bearing),
      ts: num(v.timestamp),
      occupancy: v.occupancyStatus ?? null,
      stopId: v.stopId ?? null,
      status: v.currentStatus ?? null,
    });
  }
  return out;
}

/** Decoded TripUpdates FeedMessage → TU[] */
export function indexTripUpdates(feed) {
  const out = [];
  for (const ent of feed.entity ?? []) {
    if (!ent.tripUpdate) continue;
    const tu = plain(T.TripUpdate, ent.tripUpdate);
    if (tu.trip?.scheduleRelationship === 'CANCELED') continue;
    const list = tu.stopTimeUpdate ?? [];
    const stops = [];
    list.forEach((s, i) => {
      if (s.scheduleRelationship === 'SKIPPED') return;
      const time = s.arrival?.time ?? s.departure?.time;
      if (time == null || !s.stopId) return;
      stops.push({ stopId: s.stopId, time, last: i === list.length - 1, hasDeparture: s.departure?.time != null });
    });
    out.push({ tripId: tu.trip?.tripId ?? null, routeId: tu.trip?.routeId ?? null, stops });
  }
  return out;
}

/** Departures (not terminus arrivals) at the given quays; headsign is resolved by the client from trips.json. */
export function departuresForStation(tus, quays, nowS, { windowS = 3600, max = 20 } = {}) {
  const set = new Set(quays);
  const out = [];
  for (const tu of tus) {
    for (const s of tu.stops) {
      if (!set.has(s.stopId) || s.last) continue; // last stop of the trip = arrival at terminus
      if (s.time < nowS - 30 || s.time > nowS + windowS) continue;
      out.push({ tripId: tu.tripId, routeId: tu.routeId, time: s.time, stopId: s.stopId });
    }
  }
  return out.sort((a, b) => a.time - b.time).slice(0, max);
}

const pick = (ts) => {
  const list = ts?.translation ?? [];
  return (list.find((t) => t.language === 'fr') ?? list[0])?.text ?? '';
};

export function normalizeAlerts(feed, nowS) {
  const out = [];
  for (const ent of feed.entity ?? []) {
    if (!ent.alert) continue;
    const a = plain(T.Alert, ent.alert);
    const periods = a.activePeriod ?? [];
    const active = !periods.length || periods.some((p) => (p.start ?? 0) <= nowS && (p.end == null || p.end === 0 || nowS <= p.end));
    if (!active) continue;
    const ie = a.informedEntity ?? [];
    out.push({
      id: ent.id,
      routes: [...new Set(ie.map((i) => i.routeId).filter(Boolean))],
      stops: [...new Set(ie.map((i) => i.stopId).filter(Boolean))],
      cause: a.cause ?? null,
      effect: a.effect ?? null,
      title: pick(a.headerText),
      text: stripHtml(pick(a.descriptionText)),
      url: pick(a.url) || null,
    });
  }
  return out;
}

const ENTITIES = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë', Eacute: 'É', Egrave: 'È', Ecirc: 'Ê',
  agrave: 'à', acirc: 'â', Agrave: 'À', ccedil: 'ç', Ccedil: 'Ç', icirc: 'î', iuml: 'ï',
  ocirc: 'ô', ouml: 'ö', ugrave: 'ù', ucirc: 'û', uuml: 'ü', oelig: 'œ', OElig: 'Œ',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', laquo: '«', raquo: '»', hellip: '…',
  ndash: '–', mdash: '—', euro: '€', deg: '°', middot: '·', bull: '•',
};
const codePoint = (cp) => (Number.isInteger(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '');

export function stripHtml(html) {
  return String(html ?? '')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<br\s*\/?>|<\/(p|li|div|h\d|ul|ol)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => codePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => codePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n] ?? ENTITIES[n.toLowerCase()] ?? m)
    .replace(/[ \t ]+/g, ' ')
    .split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
}

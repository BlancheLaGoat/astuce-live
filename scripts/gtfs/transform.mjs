import { parse } from 'csv-parse/sync';
import { simplify } from './simplify.mjs';

const isTcar = (id) => typeof id === 'string' && id.startsWith('TCAR:');
const hex = (c, d) => '#' + ((c || '').trim() || d).toUpperCase();
const r5 = (n) => Math.round(n * 1e5) / 1e5;

export function parseCsv(text) {
  return parse(text, { columns: true, bom: true, skip_empty_lines: true, relax_column_count: true });
}

export function buildRoutes(rows) {
  const out = {};
  for (const r of rows) {
    if (!isTcar(r.route_id)) continue;
    const sort = parseInt(r.route_sort_order, 10);
    out[r.route_id] = {
      short: r.route_short_name || '',
      long: r.route_long_name || '',
      color: hex(r.route_color, '666666'),
      text: hex(r.route_text_color, 'FFFFFF'),
      type: Number(r.route_type),
      sort: Number.isFinite(sort) ? sort : 9999,
    };
  }
  return out;
}

export function buildStops(rows) {
  const stations = new Map();
  const quays = [];
  for (const r of rows) {
    if (!isTcar(r.stop_id)) continue;
    if (r.location_type === '1') stations.set(r.stop_id, { id: r.stop_id, name: r.stop_name, lat: Number(r.stop_lat), lon: Number(r.stop_lon), quays: [] });
    else if (!r.location_type || r.location_type === '0') quays.push(r);
  }
  const solo = [];
  for (const q of quays) {
    const parent = q.parent_station && stations.get(q.parent_station);
    if (parent) parent.quays.push(q.stop_id);
    else solo.push({ id: q.stop_id, name: q.stop_name, lat: Number(q.stop_lat), lon: Number(q.stop_lon), quays: [q.stop_id] });
  }
  return [...[...stations.values()].filter((s) => s.quays.length), ...solo];
}

export function buildShapes(rows, toleranceM = 3) {
  const byId = new Map();
  for (const r of rows) {
    let a = byId.get(r.shape_id);
    if (!a) byId.set(r.shape_id, (a = []));
    a.push([Number(r.shape_pt_sequence), Number(r.shape_pt_lon), Number(r.shape_pt_lat)]);
  }
  const out = {};
  for (const [id, pts] of byId) {
    pts.sort((x, y) => x[0] - y[0]);
    const coords = pts.map(([, lon, lat]) => [lon, lat]);
    out[id] = (toleranceM > 0 ? simplify(coords, toleranceM) : coords).map(([lon, lat]) => [r5(lon), r5(lat)]);
  }
  return out;
}

export function buildTrips(rows) {
  const out = {};
  for (const r of rows) if (isTcar(r.trip_id)) out[r.trip_id] = [r.route_id, r.trip_headsign || '', r.shape_id || ''];
  return out;
}

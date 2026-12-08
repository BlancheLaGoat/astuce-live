// Downloads the Astuce GTFS and writes compact JSON files to web/public/data/.
import { unzipSync, strFromU8 } from 'fflate';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseCsv, buildRoutes, buildStops, buildShapes, buildTrips } from './gtfs/transform.mjs';

const SOURCES = [
  'https://gtfs.bus-tracker.fr/astuce-global.zip',
  'https://api.mrn.cityway.fr/dataflow/offre-tc/download?provider=ASTUCE&dataFormat=gtfs&dataProfil=ASTUCE',
];
const WANTED = new Set(['routes.txt', 'stops.txt', 'shapes.txt', 'trips.txt']);
const OUT = new URL('../web/public/data/', import.meta.url);

async function download() {
  for (const url of SOURCES) {
    try {
      const res = await fetch(url);
      const buf = new Uint8Array(await res.arrayBuffer());
      if (res.status === 200 && buf.length > 1_000_000) return { url, buf };
      console.warn(`skip ${url}: status ${res.status}, ${buf.length} bytes`);
    } catch (e) {
      console.warn(`skip ${url}: ${e.message}`);
    }
  }
  throw new Error('no GTFS source available');
}

const { url, buf } = await download();
const files = unzipSync(buf, { filter: (f) => WANTED.has(f.name) });
const csv = (name) => {
  if (!files[name]) throw new Error(`${name} missing from GTFS`);
  return parseCsv(strFromU8(files[name]));
};

const routes = buildRoutes(csv('routes.txt'));
const stops = buildStops(csv('stops.txt'));
const trips = buildTrips(csv('trips.txt'));
const usedShapes = new Set(Object.values(trips).map((t) => t[2]));
const shapes = buildShapes(csv('shapes.txt').filter((r) => usedShapes.has(r.shape_id)));

mkdirSync(OUT, { recursive: true });
const write = (name, data) => {
  const s = JSON.stringify(data);
  writeFileSync(new URL(name, OUT), s);
  console.log(`${name.padEnd(12)} ${(s.length / 1024).toFixed(0).padStart(6)} Ko`);
};
write('routes.json', routes);
write('stops.json', stops);
write('shapes.json', shapes);
write('trips.json', trips);
write('meta.json', { generatedAt: new Date().toISOString(), source: url });
console.log(`routes ${Object.keys(routes).length} · stations ${stops.length} · trips ${Object.keys(trips).length} · shapes ${Object.keys(shapes).length}`);

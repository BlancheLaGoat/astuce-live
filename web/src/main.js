import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import { getStatic, getVehicles, getDepartures, getAlerts } from './api.js';
import { createAlertsBanner } from './alerts.js';
import { showApkUpdateBanner } from './apkUpdate.js';
import { createStopPanel } from './stopPanel.js';
import { createMap } from './map.js';
import { prepareLine } from './geometry.js';
import { Animator } from './animator.js';
import { occupancyLabel, ageLabel, isStale, dataTimeMs } from './format.js';
import { el, badge } from './dom.js';

const POLL_MS = 20_000;
const data = await getStatic();
const lines = new Map();
const lineFor = (shapeId) => {
  if (!shapeId || !data.shapes[shapeId]) return null;
  if (!lines.has(shapeId)) lines.set(shapeId, prepareLine(data.shapes[shapeId]));
  return lines.get(shapeId);
};

const animator = new Animator({ durationMs: POLL_MS });
let selected = null;
let vehiclesFetchedAt = null;
let vehiclesFailed = false;

const ui = await createMap(document.getElementById('map'), data, {
  onStopClick: (id) => panel.open(id),
  onVehicleClick: (id) => { selected = id; renderPopup(); },
});
const panel = createStopPanel(document.getElementById('panel'), {
  stops: data.stops, routes: data.routes, trips: data.trips, getDepartures, onSelect: (lngLat) => ui.flyTo(lngLat),
});
createAlertsBanner(document.getElementById('alerts'), { getAlerts, routes: data.routes });
showApkUpdateBanner();
window.astuce = { data, ui }; // debug handle

function toItem(v) {
  const trip = data.trips[v.tripId];
  const routeId = v.routeId ?? trip?.[0];
  const route = data.routes[routeId];
  return { id: v.id, lat: v.lat, lon: v.lon, bearing: v.bearing, line: trip ? lineFor(trip[2]) : null,
    color: route?.color ?? '#888888', label: route?.short ?? '?', route, headsign: trip?.[1] ?? '', raw: v };
}

function renderPopup() {
  const s = selected && animator.get(selected);
  if (!s) { ui.closePopup(); selected = null; return; }
  const { item } = s;
  const occ = occupancyLabel(item.raw.occupancy);
  ui.showPopup(s.pt, el('div', { class: 'vpop' },
    el('div', { class: 'vpop-head' }, badge(item.route), item.headsign ? ` → ${item.headsign}` : ' Hors service / inconnu'),
    occ && el('div', { class: 'vpop-occ' }, `Affluence : ${occ}`),
    item.raw.ts && el('div', { class: 'muted' }, `Position ${ageLabel(item.raw.ts, Date.now())}`)));
}

function renderStatus() {
  const node = document.getElementById('status');
  const stale = vehiclesFetchedAt != null && isStale(vehiclesFetchedAt, Date.now());
  node.hidden = !(vehiclesFailed || stale);
  if (!node.hidden) node.textContent = vehiclesFetchedAt
    ? `Positions ${ageLabel(vehiclesFetchedAt / 1000, Date.now()).replace('il y a', "d'il y a")}`
    : 'Positions indisponibles';
}

async function refreshVehicles() {
  try {
    const r = await getVehicles();
    vehiclesFetchedAt = dataTimeMs(r);
    vehiclesFailed = r.stale;
    animator.update(r.vehicles.map(toItem), performance.now());
    if (selected && ui.popupOpen()) renderPopup();
  } catch (e) {
    console.warn(e);
    vehiclesFailed = true;
  }
  renderStatus();
}

let timer = null;
function schedule() {
  clearInterval(timer);
  timer = document.hidden ? null : setInterval(refreshVehicles, POLL_MS);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshVehicles(); schedule(); });

function loop() {
  const now = performance.now();
  ui.setVehicles(animator.frame(now));
  if (selected) { const s = animator.get(selected); if (s) ui.movePopup(s.pt); }
  requestAnimationFrame(loop);
}

await refreshVehicles();
schedule();
requestAnimationFrame(loop);

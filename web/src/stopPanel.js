import { el, badge } from './dom.js';
import { loadFavs, toggleFav, isFav } from './favorites.js';
import { minutesUntil, isStale, ageLabel, dataTimeMs } from './format.js';

const REFRESH_MS = 20_000;
const fill = (node, ...kids) => node.replaceChildren(...kids.flat().filter((k) => k != null && k !== false && k !== ''));
const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function searchStops(stops, query, limit = 10) {
  const q = norm(query.trim());
  if (!q) return [];
  const scored = [];
  for (const s of stops) {
    const n = norm(s.name);
    const i = n.indexOf(q);
    if (i === -1) continue;
    const wordStart = i === 0 || /[\s\-'’(]/.test(n[i - 1]);
    scored.push([wordStart ? 0 : 1, n.length, s]);
  }
  return scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, limit).map((x) => x[2]);
}

export function groupDepartures(deps, routes, trips = {}) {
  const groups = new Map();
  for (const raw of deps) {
    const d = { ...raw, headsign: raw.headsign ?? trips[raw.tripId]?.[1] ?? '' };
    const key = `${d.routeId}|${d.headsign}`;
    let g = groups.get(key);
    if (!g) {
      const r = routes[d.routeId];
      g = { routeId: d.routeId, short: r?.short ?? '?', color: r?.color ?? '#888888', text: r?.text ?? '#FFFFFF', headsign: d.headsign, times: [] };
      groups.set(key, g);
    }
    if (g.times.length < 3) g.times.push(d.time);
  }
  return [...groups.values()];
}

export function createStopPanel(root, { stops, routes, trips, getDepartures, onSelect }) {
  const byId = new Map(stops.map((s) => [s.id, s]));
  let current = null; // station id
  let timer = null;
  let lastDeps = null;
  let token = 0;

  const input = el('input', { type: 'search', placeholder: 'Rechercher un arrêt…', 'aria-label': 'Rechercher un arrêt', autocomplete: 'off' });
  const body = el('div', { class: 'panel-body' });
  root.append(el('div', { class: 'panel-handle' }), input, body);
  input.addEventListener('input', () => { if (current) close(); else renderHome(); });
  input.addEventListener('focus', () => root.classList.add('expanded'));

  const stopRow = (s) => el('button', { class: 'row', onclick: () => open(s.id) },
    el('span', { class: 'star' }, isFav(s.id) ? '★' : ''), el('span', {}, s.name));

  function renderHome() {
    const q = input.value;
    const list = q.trim() ? searchStops(stops, q) : loadFavs().map((id) => byId.get(id)).filter(Boolean);
    fill(body,
      !q.trim() && (list.length ? el('div', { class: 'section' }, 'Favoris') : el('div', { class: 'muted pad' }, 'Touchez un arrêt sur la carte ou recherchez-le. ★ pour l’ajouter aux favoris.')),
      q.trim() && !list.length && el('div', { class: 'muted pad' }, 'Aucun arrêt trouvé'),
      ...list.map(stopRow));
  }

  function renderStation() {
    const s = byId.get(current);
    const fav = isFav(current);
    const head = el('div', { class: 'station-head' },
      el('button', { class: 'icon', 'aria-label': 'Retour', onclick: close }, '←'),
      el('h2', {}, s.name),
      el('button', { class: 'icon star-btn' + (fav ? ' on' : ''), 'aria-label': fav ? 'Retirer des favoris' : 'Ajouter aux favoris',
        onclick: () => { toggleFav(current); renderStation(); } }, fav ? '★' : '☆'));
    const now = Date.now();
    let content;
    if (!lastDeps) content = el('div', { class: 'muted pad' }, 'Chargement…');
    else if (lastDeps.error) content = el('div', { class: 'muted pad' }, 'Impossible de charger les passages.');
    else {
      const groups = groupDepartures(lastDeps.departures, routes, trips);
      content = groups.length
        ? el('ul', { class: 'deps' }, groups.map((g) => el('li', {},
            badge({ short: g.short, color: g.color, text: g.text }),
            el('span', { class: 'dest' }, `→ ${g.headsign || '—'}`),
            el('span', { class: 'times' }, g.times.map((t) => minutesUntil(t, now)).join(', ')))))
        : el('div', { class: 'muted pad' }, 'Pas d’info temps réel pour cet arrêt dans l’heure.');
    }
    const dataMs = lastDeps?.fetchedAt && dataTimeMs(lastDeps);
    const stale = dataMs && (lastDeps.stale || isStale(dataMs, now));
    fill(body, head, content,
      stale && el('div', { class: 'warn' }, `Données ${ageLabel(dataMs / 1000, now).replace('il y a', "d'il y a")}`));
  }

  async function refresh() {
    const id = current, my = ++token;
    try {
      const r = await getDepartures(id);
      if (my === token && id === current) lastDeps = r;
    } catch {
      if (my === token && id === current && !lastDeps?.departures) lastDeps = { error: true };
    }
    if (id === current) renderStation();
  }

  function open(id) {
    const s = byId.get(id);
    if (!s) return;
    current = id;
    lastDeps = null;
    input.value = '';
    input.blur();
    root.classList.add('expanded');
    renderStation();
    onSelect?.([s.lon, s.lat]);
    refresh();
    clearInterval(timer);
    timer = setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MS);
  }

  function close() {
    current = null;
    clearInterval(timer);
    root.classList.toggle('expanded', !!input.value.trim());
    renderHome();
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden && current) refresh(); });
  renderHome();
  return { open, close };
}

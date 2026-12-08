import { el, badge } from './dom.js';

const REFRESH_MS = 60_000;

export function summarizeAlerts(alerts, routes) {
  const out = alerts.map((a) => {
    const known = a.routes.map((id) => routes[id]).filter(Boolean).sort((x, y) => x.sort - y.sort);
    return { id: a.id, title: a.title, text: a.text, url: a.url, lines: known.map(({ short, color, text }) => ({ short, color, text })), _sort: known[0]?.sort ?? Infinity };
  });
  out.sort((a, b) => a._sort - b._sort);
  return out.map(({ _sort, ...rest }) => rest);
}

export const filterAlerts = (items, short) => (short ? items.filter((a) => a.lines.some((l) => l.short === short)) : items);

export function createAlertsBanner(root, { getAlerts, routes }) {
  let items = [];
  const overlay = el('div', { class: 'alerts-overlay', hidden: true });
  document.body.append(overlay);

  const safeUrl = (u) => { try { return ['https:', 'http:'].includes(new URL(u).protocol) ? u : null; } catch { return null; } };

  let filter = null;
  const allLines = () => [...new Map(items.flatMap((a) => a.lines).map((l) => [l.short, l])).values()];

  function openList() {
    const chip = (line) => el('button', { class: 'chip' + (filter === (line?.short ?? null) ? ' on' : ''),
      onclick: () => { filter = line?.short ?? null; openList(); } }, line ? badge(line) : 'Toutes');
    overlay.replaceChildren(el('div', { class: 'alerts-sheet' },
      el('div', { class: 'alerts-head' }, el('h2', {}, 'Perturbations'), el('button', { class: 'icon', 'aria-label': 'Fermer', onclick: () => { overlay.hidden = true; } }, '✕')),
      el('div', { class: 'chips' }, chip(null), allLines().map(chip)),
      el('ul', { class: 'alerts-list' }, filterAlerts(items, filter).map((a) => el('li', {},
        el('div', { class: 'alert-lines' }, a.lines.map(badge)),
        el('h3', {}, a.title || 'Information'),
        a.text && el('p', {}, a.text),
        safeUrl(a.url) && el('a', { href: safeUrl(a.url), target: '_blank', rel: 'noopener' }, 'Détails'))))));
    overlay.hidden = false;
  }
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.hidden = true; });

  function render() {
    root.hidden = items.length === 0;
    const lines = allLines().slice(0, 8);
    root.replaceChildren(el('button', { class: 'alerts-btn', onclick: openList },
      el('span', {}, `⚠ ${items.length} perturbation${items.length > 1 ? 's' : ''}`),
      el('span', { class: 'alert-lines' }, lines.map(badge))));
  }

  async function refresh() {
    try {
      const r = await getAlerts();
      items = summarizeAlerts(r.alerts, routes);
      render();
    } catch (e) {
      console.warn(e);
    }
  }

  setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MS);
  refresh();
  return { refresh };
}

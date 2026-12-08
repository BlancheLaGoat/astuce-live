import { summarizeAlerts } from '../../web/src/alerts.js';

const routes = {
  T2: { short: 'T2', color: '#0f0', text: '#fff', sort: 40 },
  L15: { short: '15', color: '#00f', text: '#fff', sort: 150 },
  M: { short: 'Métro', color: '#134395', text: '#fff', sort: 10 },
};

test('summarizeAlerts sorts lines and alerts, ignores unknown lines, puts line-less alerts last', () => {
  const out = summarizeAlerts([
    { id: 'none', routes: [], title: 'Général', text: 't0', url: null },
    { id: 'a15', routes: ['L15', 'GHOST'], title: 'Ligne 15', text: 't1', url: 'https://x' },
    { id: 'mix', routes: ['L15', 'T2', 'M'], title: 'Centre', text: 't2', url: null },
    { id: 'ghost', routes: ['GHOST'], title: 'Inconnue', text: 't3', url: null }], routes);
  expect(out.map((a) => a.id)).toEqual(['mix', 'a15', 'none', 'ghost']);
  expect(out[0].lines.map((l) => l.short)).toEqual(['Métro', 'T2', '15']);
  expect(out[1]).toEqual({ id: 'a15', title: 'Ligne 15', text: 't1', url: 'https://x', lines: [{ short: '15', color: '#00f', text: '#fff' }] });
});

import { filterAlerts } from '../../web/src/alerts.js';

test('filterAlerts keeps alerts mentioning the line; null → all', () => {
  const items = [{ id: 'a', lines: [{ short: 'T2' }] }, { id: 'b', lines: [{ short: '15' }, { short: 'T2' }] }, { id: 'c', lines: [] }];
  expect(filterAlerts(items, 'T2').map((a) => a.id)).toEqual(['a', 'b']);
  expect(filterAlerts(items, null).map((a) => a.id)).toEqual(['a', 'b', 'c']);
});

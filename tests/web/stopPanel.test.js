import { searchStops, groupDepartures } from '../../web/src/stopPanel.js';

const stops = [
  { id: '1', name: 'Les Remparts', lat: 0, lon: 0, quays: [] },
  { id: '2', name: 'Théâtre des Arts', lat: 0, lon: 0, quays: [] },
  { id: '3', name: 'Boulingrin', lat: 0, lon: 0, quays: [] },
];

test('searchStops ignores case and accents', () =>
  expect(searchStops(stops, 'theatre').map((s) => s.id)).toEqual(['2']));

test('searchStops ranks word-start before substring', () =>
  expect(searchStops(stops, 'arts').map((s) => s.id)).toEqual(['2', '1']));

test('searchStops empty query → []', () => expect(searchStops(stops, '  ')).toEqual([]));

test('groupDepartures groups by route+headsign, keeps order, 3 times max', () => {
  const routes = { R2: { short: 'T2', color: '#008F5B', text: '#FFFFFF' }, F1: { short: 'F1', color: '#E5007D', text: '#FFFFFF' } };
  const deps = [
    { routeId: 'R2', headsign: 'Tamarelle', time: 100 },
    { routeId: 'F1', headsign: 'Stade', time: 150 },
    { routeId: 'R2', headsign: 'Tamarelle', time: 200 },
    { routeId: 'R2', headsign: 'Tamarelle', time: 300 },
    { routeId: 'R2', headsign: 'Tamarelle', time: 400 }];
  expect(groupDepartures(deps, routes)).toEqual([
    { routeId: 'R2', short: 'T2', color: '#008F5B', text: '#FFFFFF', headsign: 'Tamarelle', times: [100, 200, 300] },
    { routeId: 'F1', short: 'F1', color: '#E5007D', text: '#FFFFFF', headsign: 'Stade', times: [150] }]);
});

test('groupDepartures resolves headsign from trips when missing', () => {
  const routes = { R2: { short: 'T2', color: '#0f0', text: '#fff' } };
  expect(groupDepartures([{ tripId: 't1', routeId: 'R2', time: 100 }], routes, { t1: ['R2', 'Tamarelle', 's'] })[0].headsign).toBe('Tamarelle');
});

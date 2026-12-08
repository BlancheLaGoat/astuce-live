import { loadFavs, toggleFav, isFav } from '../../web/src/favorites.js';

const mem = (init = {}) => { const d = { ...init }; return { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = String(v); }, d }; };

test('toggleFav adds then removes', () => {
  const s = mem();
  expect(toggleFav('A', s)).toEqual(['A']);
  expect(isFav('A', s)).toBe(true);
  expect(JSON.parse(s.d['astuce.favs'])).toEqual(['A']);
  expect(toggleFav('A', s)).toEqual([]);
  expect(isFav('A', s)).toBe(false);
});

test('loadFavs on invalid content → []', () => {
  expect(loadFavs(mem({ 'astuce.favs': 'oops' }))).toEqual([]);
  expect(loadFavs(mem({ 'astuce.favs': '{"a":1}' }))).toEqual([]);
  expect(loadFavs(mem())).toEqual([]);
});

const KEY = 'astuce.favs';

export function loadFavs(storage = localStorage) {
  try {
    const v = JSON.parse(storage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleFav(id, storage = localStorage) {
  const favs = loadFavs(storage);
  const next = favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id];
  storage.setItem(KEY, JSON.stringify(next));
  return next;
}

export const isFav = (id, storage = localStorage) => loadFavs(storage).includes(id);

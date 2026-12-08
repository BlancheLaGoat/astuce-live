// Per-isolate memory cache with single-flight loading and stale fallback.
export function createCache() {
  const entries = new Map(); // key -> { value, fetchedAt }
  const inflight = new Map(); // key -> Promise

  async function cached(key, ttlMs, loader, now = Date.now) {
    const hit = entries.get(key);
    if (hit && now() - hit.fetchedAt < ttlMs) return { ...hit, stale: false };
    if (!inflight.has(key)) {
      const p = (async () => {
        const value = await loader();
        const entry = { value, fetchedAt: now() };
        entries.set(key, entry);
        return entry;
      })().finally(() => inflight.delete(key));
      inflight.set(key, p);
    }
    try {
      return { ...(await inflight.get(key)), stale: false };
    } catch (err) {
      const prev = entries.get(key);
      if (prev) return { ...prev, stale: true };
      throw err;
    }
  }
  return { cached, clear: () => { entries.clear(); inflight.clear(); } };
}

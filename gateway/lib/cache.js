export function createTtlCache({ ttlMs = 5 * 60 * 1000, maxEntries = 300 } = {}) {
  const map = new Map();
  return {
    get(key) {
      const hit = map.get(key);
      if (!hit) return null;
      if (hit.expires <= Date.now()) { map.delete(key); return null; }
      map.delete(key);
      map.set(key, hit);
      return hit.value;
    },
    set(key, value) {
      if (ttlMs <= 0 || maxEntries <= 0) return;
      if (map.has(key)) map.delete(key);
      map.set(key, { value, expires: Date.now() + ttlMs });
      while (map.size > maxEntries) map.delete(map.keys().next().value);
    },
    get size() { return map.size; },
  };
}

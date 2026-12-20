function createFetcher({ load, cache, now = Date.now, staleAfter = Infinity }) {
  const inflight = new Map(); // key -> promise of the current load
  const generation = new Map(); // key -> bumped by every invalidate
  const gen = (key) => generation.get(key) || 0;

  function start(key) {
    const g = gen(key);
    const p = Promise.resolve()
      .then(() => load(key))
      .then((value) => {
        // an invalidate while loading means this result may be out of date
        if (gen(key) === g) cache.set(key, { value, at: now() });
        return value;
      })
      .finally(() => {
        if (inflight.get(key) === p) inflight.delete(key);
      });
    inflight.set(key, p);
    return p;
  }

  function invalidate(key) {
    generation.set(key, gen(key) + 1);
    cache.delete(key);
    inflight.delete(key); // existing waiters keep their promise; new callers load again
  }

  return {
    async get(key) {
      const hit = cache.get(key);
      if (hit) {
        if (now() - hit.at >= staleAfter && !inflight.has(key)) {
          start(key).catch(() => {}); // background refresh; a failure keeps the stale value
        }
        return hit.value;
      }
      return inflight.get(key) || start(key);
    },
    invalidate,
    invalidatePrefix(prefix) {
      const keys = new Set([...cache.keys(), ...inflight.keys()]);
      for (const k of keys) if (String(k).startsWith(prefix)) invalidate(k);
    },
  };
}

module.exports = { createFetcher };

// Stage 2 and 3: a loading layer on top of the cache.
//
//   const f = createFetcher({ load, cache, now });
//   f.get(key)  -> Promise of the value
//
// `load(key)` returns a Promise. Rules are in README.md.
function createFetcher({ load, cache, now = Date.now, staleAfter = Infinity }) {
  return {
    get(key) {
      throw new Error("not implemented");
    },
    invalidate(key) {
      throw new Error("not implemented");
    },
    invalidatePrefix(prefix) {
      throw new Error("not implemented");
    },
  };
}

module.exports = { createFetcher };

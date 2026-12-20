// A small cache with a capacity (max) and a time to live (ttl, in ms).
// `now` is injected so tests can control the clock.
// Wanted behaviour:
//   - at most `max` live entries; when full, drop the least recently used one
//   - get() and set() both count as "use"
//   - an entry is expired once now() >= storedAt + ttl (so exactly at the ttl)
//   - expired entries are never returned and never counted
//   - set(key, value, ttl) may override the ttl for one entry
class TtlCache {
  constructor({ max, ttl, now = Date.now }) {
    this.max = max;
    this.ttl = ttl;
    this.now = now;
    this.map = new Map();
  }

  get(key) {
    const e = this.map.get(key);
    if (!e) return undefined;
    if (this.now() > e.expires) {
      this.map.delete(key);
      return undefined;
    }
    return e.value;
  }

  has(key) {
    return this.get(key) !== undefined;
  }

  set(key, value, ttl = this.ttl) {
    this.map.set(key, { value, expires: this.now() + ttl });
    if (this.map.size >= this.max) {
      this.map.delete(this.map.keys().next().value);
    }
  }

  delete(key) {
    return this.map.delete(key);
  }

  get size() {
    return this.map.size;
  }

  // live keys, least recently used first
  keys() {
    return [...this.map.keys()];
  }
}

module.exports = { TtlCache };

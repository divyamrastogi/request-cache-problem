class TtlCache {
  constructor({ max, ttl, now = Date.now }) {
    this.max = max;
    this.ttl = ttl;
    this.now = now;
    this.map = new Map(); // insertion order = recency, oldest first
  }

  _live(key) {
    const e = this.map.get(key);
    if (!e) return undefined;
    if (this.now() >= e.expires) {
      this.map.delete(key);
      return undefined;
    }
    return e;
  }

  _purge() {
    const t = this.now();
    for (const [k, e] of this.map) if (t >= e.expires) this.map.delete(k);
  }

  get(key) {
    const e = this._live(key);
    if (!e) return undefined;
    this.map.delete(key); // move to the newest position
    this.map.set(key, e);
    return e.value;
  }

  // does not count as a use
  has(key) {
    return this._live(key) !== undefined;
  }

  set(key, value, ttl = this.ttl) {
    this.map.delete(key);
    this.map.set(key, { value, expires: this.now() + ttl });
    if (this.map.size > this.max) this._purge();
    while (this.map.size > this.max) {
      this.map.delete(this.map.keys().next().value);
    }
  }

  delete(key) {
    return this.map.delete(key);
  }

  get size() {
    this._purge();
    return this.map.size;
  }

  keys() {
    this._purge();
    return [...this.map.keys()];
  }
}

module.exports = { TtlCache };

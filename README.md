# Request cache

A small data-fetching layer in plain JavaScript (Node, no dependencies): an LRU cache with a
time to live, and a fetcher on top that avoids loading the same thing twice.

```
starter/    cache.js, fetcher.js, test.js   <- start here
solution/   reference implementation (same tests, all passing)
```

Run: `cd starter && node test.js 1` (then 2, 3, 4). Stage 1 starts with 6 of 7 tests failing.

## Stage 1: fix `cache.js`
`TtlCache({ max, ttl, now })` should hold at most `max` live entries and drop the least recently used
one when full. `get` and `set` count as a use, `has` does not. An entry is expired once
`now() >= storedAt + ttl`. Expired entries are never returned or counted, and are dropped before a
live entry is evicted. `set(key, value, ttl)` can override the ttl for one entry.

## Stage 2: implement `fetcher.js` `get(key)`
- A fresh cached value is returned without calling `load`.
- Concurrent calls for the same key share one `load`.
- Different keys load independently.
- A failed load rejects every waiter, is not cached, and the next `get` tries again.
- A `load` that throws synchronously becomes a rejected promise.

## Stage 3: `invalidate(key)` and `invalidatePrefix(prefix)`
Drop the cached value. If a load for that key is in flight, its caller still gets the result, but the
result must not be written to the cache, and the next `get` starts a new load. The slow, outdated
reply can arrive before or after the new one.

## Stage 4 (stretch): stale while revalidate
With `staleAfter`, a value older than that (but not yet expired) is returned at once and refreshed in
the background, once. If the refresh fails the stale value stays and nothing crashes.

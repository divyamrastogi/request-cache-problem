const assert = require("assert");
const stage = Number(process.argv[2] || 1);

function clock(t = 0) {
  const c = () => t;
  c.advance = (ms) => { t += ms; };
  return c;
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
// a load() whose calls the test resolves by hand
function manualLoad() {
  const calls = [];
  const load = (key) => {
    const d = deferred();
    calls.push({ key, ...d });
    return d.promise;
  };
  load.calls = calls;
  return load;
}
const tick = () => new Promise((r) => setImmediate(r));

const tests = {
  1: {
    "set then get": () => {
      const { TtlCache } = require("./cache");
      const c = new TtlCache({ max: 2, ttl: 100, now: clock() });
      c.set("a", 1);
      assert.strictEqual(c.get("a"), 1);
    },
    "holds exactly max entries": () => {
      const { TtlCache } = require("./cache");
      const c = new TtlCache({ max: 2, ttl: 100, now: clock() });
      c.set("a", 1); c.set("b", 2);
      assert.deepStrictEqual(c.keys(), ["a", "b"]);
      c.set("c", 3);
      assert.deepStrictEqual(c.keys(), ["b", "c"]);
    },
    "get keeps an entry alive": () => {
      const { TtlCache } = require("./cache");
      const c = new TtlCache({ max: 2, ttl: 100, now: clock() });
      c.set("a", 1); c.set("b", 2);
      c.get("a");
      c.set("c", 3);
      assert.deepStrictEqual(c.keys(), ["a", "c"]);
    },
    "overwriting a key makes it newest": () => {
      const { TtlCache } = require("./cache");
      const c = new TtlCache({ max: 2, ttl: 100, now: clock() });
      c.set("a", 1); c.set("b", 2);
      c.set("a", 10);
      c.set("c", 3);
      assert.deepStrictEqual(c.keys(), ["a", "c"]);
      assert.strictEqual(c.get("a"), 10);
    },
    "expired exactly at the ttl": () => {
      const { TtlCache } = require("./cache");
      const now = clock();
      const c = new TtlCache({ max: 2, ttl: 100, now });
      c.set("a", 1);
      now.advance(99);
      assert.strictEqual(c.get("a"), 1);
      now.advance(1);
      assert.strictEqual(c.get("a"), undefined);
    },
    "expired entries are not counted": () => {
      const { TtlCache } = require("./cache");
      const now = clock();
      const c = new TtlCache({ max: 3, ttl: 100, now });
      c.set("a", 1); c.set("b", 2, 10);
      now.advance(50);
      assert.strictEqual(c.size, 1);
      assert.deepStrictEqual(c.keys(), ["a"]);
    },
    "a full cache drops expired entries before live ones": () => {
      const { TtlCache } = require("./cache");
      const now = clock();
      const c = new TtlCache({ max: 2, ttl: 100, now });
      c.set("old", 1, 10); c.set("b", 2);
      c.get("old"); // old is now newest, but about to expire
      now.advance(20);
      c.set("c", 3);
      assert.deepStrictEqual(c.keys(), ["b", "c"]);
    },
  },
  2: {
    "loads once and then serves from cache": async () => {
      const { TtlCache } = require("./cache");
      const { createFetcher } = require("./fetcher");
      const load = manualLoad();
      const f = createFetcher({ load, cache: new TtlCache({ max: 5, ttl: 100, now: clock() }), now: clock() });
      const p = f.get("a");
      await tick();
      load.calls[0].resolve("A");
      assert.strictEqual(await p, "A");
      assert.strictEqual(await f.get("a"), "A");
      assert.strictEqual(load.calls.length, 1);
    },
    "concurrent gets share one load": async () => {
      const { TtlCache } = require("./cache");
      const { createFetcher } = require("./fetcher");
      const load = manualLoad();
      const f = createFetcher({ load, cache: new TtlCache({ max: 5, ttl: 100, now: clock() }), now: clock() });
      const p1 = f.get("a"), p2 = f.get("a");
      await tick();
      assert.strictEqual(load.calls.length, 1);
      load.calls[0].resolve("A");
      assert.deepStrictEqual(await Promise.all([p1, p2]), ["A", "A"]);
    },
    "different keys load independently": async () => {
      const { TtlCache } = require("./cache");
      const { createFetcher } = require("./fetcher");
      const load = manualLoad();
      const f = createFetcher({ load, cache: new TtlCache({ max: 5, ttl: 100, now: clock() }), now: clock() });
      const p1 = f.get("a"), p2 = f.get("b");
      await tick();
      assert.strictEqual(load.calls.length, 2);
      load.calls[1].resolve("B"); load.calls[0].resolve("A");
      assert.deepStrictEqual(await Promise.all([p1, p2]), ["A", "B"]);
    },
    "a failure reaches every waiter and is not cached": async () => {
      const { TtlCache } = require("./cache");
      const { createFetcher } = require("./fetcher");
      const load = manualLoad();
      const f = createFetcher({ load, cache: new TtlCache({ max: 5, ttl: 100, now: clock() }), now: clock() });
      const p1 = f.get("a"), p2 = f.get("a");
      await tick();
      load.calls[0].reject(new Error("boom"));
      await assert.rejects(p1, /boom/);
      await assert.rejects(p2, /boom/);
      const p3 = f.get("a"); // retries
      await tick();
      assert.strictEqual(load.calls.length, 2);
      load.calls[1].resolve("A");
      assert.strictEqual(await p3, "A");
    },
    "reloads after the ttl": async () => {
      const { TtlCache } = require("./cache");
      const { createFetcher } = require("./fetcher");
      const now = clock();
      const load = manualLoad();
      const f = createFetcher({ load, cache: new TtlCache({ max: 5, ttl: 100, now }), now });
      const p = f.get("a");
      await tick(); load.calls[0].resolve("A1"); await p;
      now.advance(100);
      const p2 = f.get("a");
      await tick();
      assert.strictEqual(load.calls.length, 2);
      load.calls[1].resolve("A2");
      assert.strictEqual(await p2, "A2");
    },
    "a load that throws synchronously rejects the promise": async () => {
      const { TtlCache } = require("./cache");
      const { createFetcher } = require("./fetcher");
      const f = createFetcher({
        load: () => { throw new Error("sync"); },
        cache: new TtlCache({ max: 5, ttl: 100, now: clock() }),
        now: clock(),
      });
      await assert.rejects(f.get("a"), /sync/);
    },
  },
  3: {
    "invalidate forces a reload": async () => {
      const { TtlCache } = require("./cache");
      const { createFetcher } = require("./fetcher");
      const load = manualLoad();
      const f = createFetcher({ load, cache: new TtlCache({ max: 5, ttl: 100, now: clock() }), now: clock() });
      const p = f.get("a");
      await tick(); load.calls[0].resolve("A1"); await p;
      f.invalidate("a");
      const p2 = f.get("a");
      await tick();
      load.calls[1].resolve("A2");
      assert.strictEqual(await p2, "A2");
    },
    "a load that was in flight during invalidate is not cached": async () => {
      const { TtlCache } = require("./cache");
      const { createFetcher } = require("./fetcher");
      const load = manualLoad();
      const f = createFetcher({ load, cache: new TtlCache({ max: 5, ttl: 100, now: clock() }), now: clock() });
      const old = f.get("a");
      await tick();
      f.invalidate("a");
      const fresh = f.get("a");
      await tick();
      assert.strictEqual(load.calls.length, 2);
      load.calls[1].resolve("NEW");
      assert.strictEqual(await fresh, "NEW");
      load.calls[0].resolve("OLD"); // the slow, outdated reply arrives last
      assert.strictEqual(await old, "OLD"); // its own caller still gets it
      assert.strictEqual(await f.get("a"), "NEW"); // but the cache keeps the new one
      assert.strictEqual(load.calls.length, 2);
    },
    "an invalidated in-flight load that finishes first is not cached either": async () => {
      const { TtlCache } = require("./cache");
      const { createFetcher } = require("./fetcher");
      const load = manualLoad();
      const f = createFetcher({ load, cache: new TtlCache({ max: 5, ttl: 100, now: clock() }), now: clock() });
      const old = f.get("a");
      await tick();
      f.invalidate("a");
      load.calls[0].resolve("OLD");
      await old;
      const p = f.get("a");
      await tick();
      assert.strictEqual(load.calls.length, 2);
      load.calls[1].resolve("NEW");
      assert.strictEqual(await p, "NEW");
    },
    "invalidatePrefix hits cached and in-flight keys only under the prefix": async () => {
      const { TtlCache } = require("./cache");
      const { createFetcher } = require("./fetcher");
      const load = manualLoad();
      const f = createFetcher({ load, cache: new TtlCache({ max: 5, ttl: 100, now: clock() }), now: clock() });
      const a = f.get("user:1"); const b = f.get("post:1"); const c = f.get("user:2");
      await tick();
      load.calls[0].resolve("u1"); load.calls[1].resolve("p1");
      await a; await b;
      f.invalidatePrefix("user:");
      const a2 = f.get("user:1"); const b2 = f.get("post:1");
      await tick();
      assert.strictEqual(load.calls.length, 4); // user:1 again; post:1 still cached
      assert.strictEqual(await b2, "p1");
      load.calls[3].resolve("u1b");
      assert.strictEqual(await a2, "u1b");
      load.calls[2].resolve("u2");
      await c;
    },
  },
  4: {
    "stale value is returned at once and refreshed once": async () => {
      const { TtlCache } = require("./cache");
      const { createFetcher } = require("./fetcher");
      const now = clock();
      const load = manualLoad();
      const f = createFetcher({ load, cache: new TtlCache({ max: 5, ttl: 1000, now }), now, staleAfter: 100 });
      const p = f.get("a"); await tick(); load.calls[0].resolve("V1"); await p;
      now.advance(150);
      assert.strictEqual(await f.get("a"), "V1");
      assert.strictEqual(await f.get("a"), "V1");
      await tick();
      assert.strictEqual(load.calls.length, 2); // one refresh, not two
      load.calls[1].resolve("V2");
      await tick();
      assert.strictEqual(await f.get("a"), "V2");
      assert.strictEqual(load.calls.length, 2);
    },
    "a failed refresh keeps the stale value and does not crash": async () => {
      const { TtlCache } = require("./cache");
      const { createFetcher } = require("./fetcher");
      const now = clock();
      const load = manualLoad();
      const f = createFetcher({ load, cache: new TtlCache({ max: 5, ttl: 1000, now }), now, staleAfter: 100 });
      const p = f.get("a"); await tick(); load.calls[0].resolve("V1"); await p;
      now.advance(150);
      assert.strictEqual(await f.get("a"), "V1");
      await tick();
      load.calls[1].reject(new Error("down"));
      await tick();
      assert.strictEqual(await f.get("a"), "V1");
    },
  },
};

(async () => {
  let failed = 0;
  for (const [name, fn] of Object.entries(tests[stage] || {})) {
    try {
      await fn();
      console.log("PASS", name);
    } catch (e) {
      failed++;
      console.log("FAIL", name, "-", String(e.message).split("\n")[0]);
    }
  }
  process.exitCode = failed ? 1 : 0;
})();

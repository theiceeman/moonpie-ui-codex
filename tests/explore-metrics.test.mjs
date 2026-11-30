import assert from "node:assert/strict";
import { test } from "node:test";
import { ASSET_TOKEN_FIXTURES } from "../constants/index.ts";
import { tokenDemoMetrics } from "../features/explore/token-metrics-demo.ts";

test("original Asset Chain preview metrics are fixed illustrations without fabricated launch dates", () => {
  for (const token of ASSET_TOKEN_FIXTURES) {
    const metrics = tokenDemoMetrics(token, 0);
    assert.strictEqual(tokenDemoMetrics(token, 9_000_000_000_000), metrics);
    assert.ok(Object.isFrozen(metrics));
    assert.ok(metrics.athMarketCap >= token.marketCap);
    assert.ok(Number.isSafeInteger(metrics.ageSeconds));
    assert.ok(metrics.ageSeconds > 0);
    assert.ok(Number.isSafeInteger(metrics.transactions));
    assert.ok(metrics.transactions >= 0);
    assert.ok(Number.isFinite(metrics.volume24h));
    assert.ok(metrics.volume24h >= 0);
    assert.equal("createdAt" in metrics, false);
    assert.equal("price" in metrics, false);
  }
});

test("identical IDs on other chains never inherit Asset fixture metrics", () => {
  for (const token of ASSET_TOKEN_FIXTURES) {
    assert.deepEqual(tokenDemoMetrics({ ...token, chain: "bnb" }), {});
    assert.deepEqual(tokenDemoMetrics({ ...token, chain: "ethereum" }), {});
  }
  for (const id of ["13", "01", "", "unknown"])
    assert.deepEqual(tokenDemoMetrics({ id, chain: "assetchain" }), {});
});

test("local launches expose only elapsed age from their recorded completion time", () => {
  const now = Date.parse("2026-10-20T12:00:00.000Z");
  const token = {
    id: "demo-launch-123-1",
    chain: "assetchain",
    createdAt: "2026-10-20T11:58:29.125Z",
  };
  const before = structuredClone(token);
  assert.deepEqual(tokenDemoMetrics(token, now), { ageSeconds: 90 });
  assert.deepEqual(tokenDemoMetrics(token, now + 1000), { ageSeconds: 91 });
  assert.deepEqual(
    tokenDemoMetrics({ ...token, createdAt: new Date(now).toISOString() }, now),
    { ageSeconds: 0 },
  );
  assert.deepEqual(token, before);
  for (const field of ["athMarketCap", "transactions", "volume24h"])
    assert.equal(tokenDemoMetrics(token, now)[field], undefined);
});

test("unknown, unscoped, invalid and future local timestamps remain unavailable", () => {
  const now = Date.parse("2026-10-20T12:00:00.000Z");
  const token = { id: "demo-launch-123-1", chain: "assetchain" };
  for (const createdAt of [
    undefined,
    "",
    "not-a-date",
    "2026-10-20",
    "2026-10-21T12:00:00.000Z",
  ])
    assert.deepEqual(tokenDemoMetrics({ ...token, createdAt }, now), {});
  const createdAt = "2026-10-20T11:59:00.000Z";
  assert.deepEqual(tokenDemoMetrics({ ...token, createdAt }, Number.NaN), {});
  assert.deepEqual(tokenDemoMetrics({ id: token.id, createdAt }, now), {});
  assert.deepEqual(
    tokenDemoMetrics({ ...token, chain: "bnb", createdAt }, now),
    {},
  );
  assert.deepEqual(
    tokenDemoMetrics({ id: "unknown", chain: "assetchain", createdAt }, now),
    {},
  );
});

test("market projection metrics override only Asset preview statistics", () => {
  const marketPreview = {
    movement: [{ step: 300, movement: 100 }],
    athMarketCap: 400_000_000,
    ageSeconds: 9000,
    transactions: 123,
    volume24h: 50_000,
  };
  for (const id of ["1", "demo-market-1"]) {
    const token = { id, chain: "assetchain", marketPreview };
    const before = structuredClone(token);
    assert.deepEqual(tokenDemoMetrics(token), {
      athMarketCap: marketPreview.athMarketCap,
      ageSeconds: marketPreview.ageSeconds,
      transactions: marketPreview.transactions,
      volume24h: marketPreview.volume24h,
    });
    assert.deepEqual(token, before);
    assert.deepEqual(tokenDemoMetrics({ ...token, chain: "bnb" }), {});
    assert.ok(Object.isFrozen(tokenDemoMetrics(token)));
  }
  assert.deepEqual(
    tokenDemoMetrics({
      id: "1",
      marketPreview: {
        ...marketPreview,
        athMarketCap: Number.NaN,
        ageSeconds: -1,
        transactions: 1.5,
        volume24h: Number.POSITIVE_INFINITY,
      },
    }),
    {},
  );
  assert.deepEqual(
    tokenDemoMetrics({
      id: "demo-market-1",
      chain: "assetchain",
      marketPreview: {
        ...marketPreview,
        athMarketCap: 0,
        ageSeconds: 0,
        transactions: 0,
        volume24h: 0,
      },
    }),
    { athMarketCap: 0, ageSeconds: 0, transactions: 0, volume24h: 0 },
  );
});

test("local launch age cannot acquire historical metrics from a market projection", () => {
  const now = Date.parse("2026-10-20T12:00:00.000Z");
  const token = {
    id: "demo-launch-1",
    chain: "assetchain",
    createdAt: "2026-10-20T11:59:00.000Z",
    marketPreview: {
      movement: [{ step: 0, movement: 100 }],
      athMarketCap: 100,
      ageSeconds: 9000,
      transactions: 123,
      volume24h: 100,
    },
  };
  assert.deepEqual(tokenDemoMetrics(token, now), { ageSeconds: 60 });
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import {
  addMarketToken,
  createMarketSnapshot,
  MARKET_INTERVAL_MS,
  MARKET_MAX_ACTIVITY,
  MARKET_MAX_ARRIVALS,
  MARKET_TRADES_PER_TICK,
  resetMarket,
  tickMarket,
} from "../features/demo/market-demo.ts";
import {
  createMarketPool,
  MARKET_BONDING_GOAL_CENTS,
  MARKET_SUPPLY_UNITS,
  marketBaselineCap,
  marketPoolBonded,
  marketPoolCap,
} from "../features/demo/market-economics-demo.ts";
import { MARKET_TOKEN_CATALOG } from "../features/demo/market-token-catalog.ts";
import { rankHotTokens } from "../features/explore/hot-token-ranking.ts";
import {
  sampleTokenChange,
  sampleTokenMovement,
} from "../features/explore/token-history-demo.ts";
import { tokenDemoMetrics } from "../features/explore/token-metrics-demo.ts";
import { bridgeAmountToUnits } from "../lib/bridge-amount.ts";
import { poolRaisedUnits, poolUsdUnits } from "../lib/demo-pool-swap.ts";
import { getTokenChain, tokenChainKey } from "../lib/token-chains.ts";

const now = Date.parse("2026-10-20T12:00:00.000Z");
const keyOfEvent = (event) =>
  tokenChainKey({ id: event.tokenId, chain: event.chain });
const newTrades = (state, time) =>
  state.activity.filter(
    (event) => event.kind === "trade" && event.createdAt === time,
  );
const cents = (value) => BigInt(Math.round(value * 100));

test("paused/reset market preserves the original catalog and publishes no fake trades", () => {
  const initial = createMarketSnapshot();
  assert.deepEqual(initial.tokens, Tokens);
  assert.notStrictEqual(initial.tokens, Tokens);
  assert.deepEqual(initial.activity, []);
  assert.equal(initial.tick, 0);
  assert.equal(initial.sequence, 0);
  assert.equal(initial.revision, 0);
  assert.ok(initial.tokens.every((token) => token.marketPreview === undefined));
  assert.deepEqual(MARKET_INTERVAL_MS, {
    calm: 6000,
    normal: 3000,
    fast: 1500,
  });
  assert.equal(MARKET_TRADES_PER_TICK, 4);
  assert.ok(Object.isFrozen(initial.pools));
});

test("all sample chains use a $50K funding target and preserve seeded bonding percentages", () => {
  assert.equal(MARKET_BONDING_GOAL_CENTS, 5_000_000n);
  const initial = createMarketSnapshot();
  for (const token of initial.tokens) {
    const pool = initial.pools[tokenChainKey(token)];
    assert.equal(pool.goalCents, "5000000");
    assert.equal(marketPoolBonded(pool), token.bonded);
  }
  for (const [bonded, raisedCents] of [
    [0, "0"],
    [40, "2000000"],
    [50, "2500000"],
    [82, "4100000"],
    [100, "5000000"],
  ]) {
    const pool = createMarketPool(5_325, bonded);
    assert.equal(pool.raisedCents, raisedCents);
    assert.equal(pool.goalCents, "5000000");
  }
  for (const chain of ["assetchain", "bnb"]) {
    const state = addMarketToken(initial, now, chain);
    const token = state.tokens[0];
    const pool = state.pools[tokenChainKey(token)];
    assert.equal(pool.goalCents, "5000000");
    assert.equal(pool.raisedCents, "0");
    assert.equal(BigInt(pool.tokenReserveUnits), MARKET_SUPPLY_UNITS);
    assert.equal(marketPoolCap(pool), token.marketCap);
  }
});

test("first tick normalizes only projected finances, preserving identities and flags", () => {
  const initial = createMarketSnapshot();
  const before = structuredClone(initial);
  const next = tickMarket(initial, now);
  assert.deepEqual(next, tickMarket(initial, now));
  assert.deepEqual(initial, before);
  assert.deepEqual(Tokens, before.tokens);
  const trades = newTrades(next, now);
  assert.equal(trades.length, 4);
  assert.equal(new Set(trades.map(keyOfEvent)).size, 4);
  for (const token of next.tokens) {
    const original = initial.tokens.find(
      (record) => tokenChainKey(record) === tokenChainKey(token),
    );
    const preview = token.marketPreview;
    for (const field of [
      "id",
      "chain",
      "name",
      "symbol",
      "image",
      "owner",
      "verified",
      "featured",
      "description",
    ])
      assert.equal(token[field], original[field]);
    assert.equal(preview.movement.length, 25);
    assert.ok(Object.isFrozen(preview.movement));
    assert.equal(preview.movement.at(-1).movement, token.marketCap);
    assert.equal(preview.movement.at(-1).step, 25);
    assert.equal(
      preview.ageSeconds,
      tokenDemoMetrics(original).ageSeconds + 3600,
    );
    assert.equal(
      preview.transactions,
      tokenDemoMetrics(original).transactions +
        (trades.some((event) => keyOfEvent(event) === tokenChainKey(token))
          ? 1
          : 0),
    );
    assert.ok(preview.athMarketCap >= token.marketCap);
    assert.ok(
      preview.athMarketCap >=
        Math.max(...preview.movement.map((point) => point.movement)),
    );
    if (!trades.some((event) => keyOfEvent(event) === tokenChainKey(token)))
      assert.equal(token.marketCap, marketBaselineCap(original.marketCap));
    const otherChain = getTokenChain(token) === "bnb" ? "assetchain" : "bnb";
    assert.equal(
      sampleTokenMovement({ ...token, chain: otherChain }),
      undefined,
    );
    assert.deepEqual(tokenDemoMetrics({ ...token, chain: otherChain }), {});
  }
});

test("trades reconcile exact quantities, pair conversion, USD volume and price-derived market cap", () => {
  let state = createMarketSnapshot();
  const sides = new Set();
  const chains = new Set();
  for (let tick = 1; tick <= 80; tick++) {
    const before = state;
    state = tickMarket(state, now + tick);
    const events = newTrades(state, now + tick);
    assert.equal(events.length, MARKET_TRADES_PER_TICK);
    for (const event of events) {
      const key = keyOfEvent(event);
      const oldPool = before.pools[key];
      const pool = state.pools[key];
      const direction = event.side === "buy" ? 1n : -1n;
      const notional =
        bridgeAmountToUnits(event.paymentAmount, 18) /
        (event.chain === "assetchain" ? 4n : 1n);
      const raised = poolRaisedUnits(oldPool) + notional * direction;
      assert.equal(pool.goalCents, "5000000");
      assert.equal(poolRaisedUnits(pool), raised > 0n ? raised : 0n);
      assert.equal(
        poolUsdUnits(pool) - poolUsdUnits(oldPool),
        notional * direction,
      );
      assert.equal(
        BigInt(pool.tokenReserveUnits) - BigInt(oldPool.tokenReserveUnits),
        -bridgeAmountToUnits(event.amount, 18) * direction,
      );
      assert.equal(
        Math.round(Number(event.paymentAmount) * 100),
        Math.round(
          event.volumeUsd * 100 * (event.chain === "assetchain" ? 4 : 1),
        ),
      );
      assert.equal(
        event.paymentSymbol,
        event.chain === "assetchain" ? "xRWA" : "USDT",
      );
      assert.ok(Number(event.amount) > 0 && Number(event.paymentAmount) > 0);
      assert.match(event.actorAddress, /^0x[0-9a-f]{40}$/);
      assert.notEqual(
        event.actorAddress,
        state.tokens.find((token) => tokenChainKey(token) === key).owner,
      );
      assert.ok(
        poolUsdUnits(pool) * BigInt(pool.tokenReserveUnits) >=
          poolUsdUnits(oldPool) * BigInt(oldPool.tokenReserveUnits),
      );
      assert.ok(
        BigInt(pool.tokenReserveUnits) > 0n &&
          BigInt(pool.tokenReserveUnits) <= MARKET_SUPPLY_UNITS,
      );
      assert.equal(
        state.tokens.find((token) => tokenChainKey(token) === key).marketCap,
        marketPoolCap(pool),
      );
      assert.equal(pool.trades, oldPool.trades + 1);
      sides.add(event.side);
      chains.add(event.chain);
    }
  }
  assert.deepEqual(sides, new Set(["buy", "sell"]));
  assert.deepEqual(chains, new Set(["assetchain", "bnb"]));
});

test("rolling volume uses exact cents and expires seed/trade observations after 24 hours", () => {
  let state = createMarketSnapshot();
  const ledger = new Map();
  for (let tick = 1; tick <= 70; tick++) {
    state = tickMarket(state, now + tick);
    for (const event of newTrades(state, now + tick)) {
      const key = keyOfEvent(event);
      ledger.set(key, [
        ...(ledger.get(key) ?? []),
        { tick, cents: cents(event.volumeUsd) },
      ]);
    }
    for (const token of state.tokens) {
      const key = tokenChainKey(token);
      const volumes = state.volumeHistory[key];
      if (!volumes) continue;
      assert.ok(volumes.length <= 24);
      assert.ok(volumes.every((volume) => volume.step > tick));
      assert.equal(
        cents(token.marketPreview.volume24h),
        volumes.reduce((total, volume) => total + BigInt(volume.cents), 0n),
      );
      if (tick >= 24)
        assert.equal(
          cents(token.marketPreview.volume24h),
          (ledger.get(key) ?? [])
            .filter((event) => event.tick > tick - 24)
            .reduce((total, event) => total + event.cents, 0n),
        );
    }
  }
});

test("new arrivals have observed counts/history only and need a full day for 24h change", () => {
  let state = addMarketToken(createMarketSnapshot(), now);
  const arrival = state.tokens[0];
  assert.equal(arrival.id, "demo-market-1");
  assert.equal(arrival.createdAt, new Date(now).toISOString());
  assert.ok(
    MARKET_TOKEN_CATALOG.some((token) => token.image === arrival.image),
  );
  assert.equal(arrival.marketPreview.movement.length, 1);
  assert.equal(arrival.marketPreview.ageSeconds, 0);
  assert.equal(arrival.marketPreview.transactions, 0);
  assert.equal(arrival.marketPreview.volume24h, 0);
  assert.equal(sampleTokenChange(arrival, "1h"), undefined);
  assert.equal(sampleTokenChange(arrival, "24h"), undefined);
  assert.equal(state.activity[0].kind, "launch");
  assert.equal(Object.hasOwn(state.activity[0], "paymentAmount"), false);
  let observed = 0;
  for (let tick = 1; tick <= 24; tick++) {
    state = tickMarket(state, now + tick);
    observed += newTrades(state, now + tick).filter(
      (event) => event.tokenId === arrival.id,
    ).length;
    const token = state.tokens.find((record) => record.id === arrival.id);
    assert.equal(token.marketPreview.transactions, observed);
    assert.ok(Number.isFinite(sampleTokenChange(token, "1h")));
    assert.equal(Number.isFinite(sampleTokenChange(token, "24h")), tick === 24);
  }
});

test("bonding reaches 40/50/100 before eviction and completed markets keep trading without reopening", () => {
  for (const chain of ["assetchain", "bnb"]) {
    let state = addMarketToken(createMarketSnapshot(), now, chain);
    const key = tokenChainKey(state.tokens[0]);
    const reached = new Set();
    let completed = false;
    let postBuy = false;
    let postSell = false;
    const caps = [];
    for (let tick = 1; tick <= 70; tick++) {
      state = tickMarket(state, now + tick);
      const token = state.tokens.find(
        (record) => tokenChainKey(record) === key,
      );
      assert.ok(token);
      for (const threshold of [40, 50, 100])
        if (token.bonded >= threshold) reached.add(threshold);
      if (completed) {
        assert.equal(token.bonded, 100);
        for (const event of newTrades(state, now + tick).filter(
          (event) => keyOfEvent(event) === key,
        )) {
          postBuy ||= event.side === "buy";
          postSell ||= event.side === "sell";
          caps.push(token.marketCap);
        }
      }
      if (!completed && token.bonded === 100)
        assert.equal(
          BigInt(state.pools[key].raisedCents),
          MARKET_BONDING_GOAL_CENTS,
        );
      completed ||= token.bonded === 100;
      if (!completed)
        assert.equal(
          token.bonded,
          Number(
            (poolRaisedUnits(state.pools[key]) * 1000000n) /
              (5000000n * 10n ** 16n),
          ) / 10000,
        );
    }
    assert.deepEqual(reached, new Set([40, 50, 100]));
    assert.ok(postBuy && postSell);
    assert.ok(Math.max(...caps) > Math.min(...caps));
  }
});

test("1,000 ticks keep arrays, reserves, chart windows, identities and lifetime counters coherent", () => {
  let state = createMarketSnapshot();
  const seen = new Set();
  const totals = new Map(
    Tokens.map((token) => [
      tokenChainKey(token),
      tokenDemoMetrics(token).transactions,
    ]),
  );
  let observedDecline = false;
  for (let tick = 1; tick <= 1_000; tick++) {
    const before = state;
    state = tickMarket(state, now + tick);
    for (const event of newTrades(state, now + tick)) {
      const key = keyOfEvent(event);
      assert.equal(seen.has(event.id), false);
      seen.add(event.id);
      totals.set(key, (totals.get(key) ?? 0) + 1);
      const oldToken = before.tokens.find(
        (token) => tokenChainKey(token) === key,
      );
      const token = state.tokens.find(
        (record) => tokenChainKey(record) === key,
      );
      observedDecline ||=
        token.marketCap < oldToken.marketCap && event.side === "sell";
    }
    assert.equal(state.revision, tick);
    assert.ok(state.tokens.length <= Tokens.length + MARKET_MAX_ARRIVALS);
    assert.ok(state.activity.length <= MARKET_MAX_ACTIVITY);
    assert.ok(
      Object.keys(state.pools).length <= Tokens.length + MARKET_MAX_ARRIVALS,
    );
    assert.deepEqual(
      Object.keys(state.holderLedgers).sort(),
      Object.keys(state.pools).sort(),
    );
    assert.ok(
      Object.keys(state.volumeHistory).length <=
        Tokens.length + MARKET_MAX_ARRIVALS,
    );
    for (const token of state.tokens) {
      const key = tokenChainKey(token);
      const ledger = state.holderLedgers[key];
      assert.equal(ledger.tokenKey, key);
      assert.equal(ledger.revision, state.pools[key].trades);
      assert.ok(ledger.nodes.length <= 84 && ledger.transfers.length <= 339);
      assert.equal(ledger.coverage.complete, true);
      const points = sampleTokenMovement(token);
      assert.ok(points && points.length <= 25);
      assert.equal(points.at(-1).step, 24 + tick);
      assert.equal(points.at(-1).movement, token.marketCap);
      assert.ok(
        Number.isFinite(token.marketCap) &&
          token.marketCap > 0 &&
          token.marketCap < 1e12,
      );
      assert.ok(token.bonded >= 0 && token.bonded <= 100);
      assert.equal(token.marketPreview.transactions, totals.get(key) ?? 0);
      points.slice(1).forEach((point, index) => {
        assert.equal(point.step, points[index].step + 1);
      });
      assert.ok(
        points.every(
          (point) => Number.isFinite(point.movement) && point.movement > 0,
        ),
      );
    }
  }
  assert.ok(observedDecline, "sample markets include declining paths");
  assert.equal(state.tokens.length, Tokens.length + MARKET_MAX_ARRIVALS);
  for (const original of Tokens)
    assert.ok(
      state.tokens.some(
        (token) => tokenChainKey(token) === tokenChainKey(original),
      ),
    );
  assert.ok(
    state.activity.every((event) =>
      state.tokens.some((token) => tokenChainKey(token) === keyOfEvent(event)),
    ),
  );
});

test("manual arrivals/reset are pruned, isolated and never user launches", () => {
  const initial = createMarketSnapshot();
  let state = initial;
  for (let index = 0; index < 20; index++)
    state = addMarketToken(state, now + index);
  assert.equal(state.tokens.length, Tokens.length + MARKET_MAX_ARRIVALS);
  assert.equal(state.tokens[0].id, "demo-market-20");
  assert.equal(state.tick, 0);
  assert.ok(state.activity.every((event) => event.kind === "launch"));
  assert.equal(state.activity.length, MARKET_MAX_ARRIVALS);
  assert.ok(
    state.tokens.every((token) => !token.id.startsWith("demo-launch-")),
  );
  assert.strictEqual(state.tokens.at(-1), initial.tokens.at(-1));
  const restored = resetMarket(state);
  assert.deepEqual(restored.tokens, Tokens);
  assert.equal(restored.sequence, 0);
  assert.equal(restored.tick, 0);
  assert.equal(restored.revision, state.revision + 1);
  assert.deepEqual(restored.volumeHistory, {});
  assert.equal(addMarketToken(restored, now).tokens[0].id, "demo-market-1");
});

test("four-trade rotation reaches all base tokens despite arrival priority", () => {
  let state = addMarketToken(createMarketSnapshot(), now);
  const traded = new Set();
  for (let tick = 1; tick <= Tokens.length * 2; tick++) {
    state = tickMarket(state, now + tick);
    for (const event of newTrades(state, now + tick))
      traded.add(keyOfEvent(event));
  }
  for (const token of Tokens) assert.ok(traded.has(tokenChainKey(token)));
});

test("invalid clocks cannot publish malformed arrival or trade dates", () => {
  const initial = createMarketSnapshot();
  for (const invalid of [
    Number.NaN,
    Infinity,
    -1,
    1.5,
    8_640_000_000_000_001,
  ]) {
    assert.throws(() => tickMarket(initial, invalid), RangeError);
    assert.throws(() => addMarketToken(initial, invalid), RangeError);
  }
  assert.equal(initial.tick, 0);
});

test("Hot order follows observed rolling USD volume without forcing newborns into the ranking", () => {
  let state = addMarketToken(createMarketSnapshot(), now);
  const key = tokenChainKey(state.tokens[0]);
  assert.ok(
    !rankHotTokens(state.tokens).some((token) => tokenChainKey(token) === key),
  );
  for (let tick = 1; tick <= 30; tick++) {
    state = tickMarket(state, now + tick);
    const ranked = rankHotTokens(state.tokens);
    assert.equal(ranked.length, 10);
    const volumes = ranked.map((token) => tokenDemoMetrics(token).volume24h);
    assert.ok(
      volumes.every(
        (volume, index) => index === 0 || volume <= volumes[index - 1],
      ),
    );
    for (const token of ranked)
      assert.strictEqual(
        token,
        state.tokens.find(
          (record) => tokenChainKey(record) === tokenChainKey(token),
        ),
      );
  }
  assert.ok(
    tokenDemoMetrics(state.tokens.find((token) => tokenChainKey(token) === key))
      .volume24h > 0,
  );
});

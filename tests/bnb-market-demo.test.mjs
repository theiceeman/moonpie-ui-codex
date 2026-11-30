import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { BNB_TOKEN_FIXTURES } from "../constants/bnb-token-fixtures.ts";
import { ASSET_TOKEN_FIXTURES, Tokens } from "../constants/index.ts";
import {
  addMarketToken,
  createMarketSnapshot,
  resetMarket,
  tickMarket,
} from "../features/demo/market-demo.ts";
import {
  createMarketPool,
  marketPoolCap,
} from "../features/demo/market-economics-demo.ts";
import { rankHotTokens } from "../features/explore/hot-token-ranking.ts";
import {
  sampleTokenChange,
  sampleTokenMovement,
} from "../features/explore/token-history-demo.ts";
import { tokenDemoMetrics } from "../features/explore/token-metrics-demo.ts";
import { findCreator, findToken } from "../lib/record-identity.ts";
import { filterTokensByChain, tokenChainKey } from "../lib/token-chains.ts";
import { discoverTokens } from "../lib/token-discovery.ts";
import { createDemoHolderLedger } from "../lib/token-holder-ledger.ts";

const now = Date.parse("2026-10-20T12:00:00.000Z");

test("BNB examples have distinct public identities, existing local artwork and resolvable token/creator records", () => {
  assert.equal(BNB_TOKEN_FIXTURES.length, 12);
  assert.equal(ASSET_TOKEN_FIXTURES.length, 12);
  assert.deepEqual(Tokens.slice(0, 12), ASSET_TOKEN_FIXTURES);
  assert.equal(new Set(Tokens.map((token) => token.id)).size, Tokens.length);
  assert.equal(new Set(Tokens.map(tokenChainKey)).size, Tokens.length);
  for (const token of BNB_TOKEN_FIXTURES) {
    assert.equal(token.chain, "bnb");
    assert.match(token.id, /^bnb-/);
    assert.match(token.owner, /^0x[\da-f]{40}$/i);
    assert.ok(existsSync(new URL(`../public${token.image}`, import.meta.url)));
    assert.strictEqual(findToken(Tokens, token.id), token);
    assert.ok(findCreator(Tokens, token.owner).createdTokens.includes(token));
    assert.equal("contractAddress" in token, false);
    assert.equal("transactionHash" in token, false);
  }
});

test("BNB discovery, Hot and Search consume their own history/metadata without borrowing Asset fixtures", () => {
  const bnb = filterTokensByChain(Tokens, "bnb");
  assert.deepEqual(bnb, BNB_TOKEN_FIXTURES);
  assert.equal(rankHotTokens(bnb).length, 10);
  for (const token of bnb) {
    const history = sampleTokenMovement(token);
    const metrics = tokenDemoMetrics(token);
    assert.equal(history.length, 25);
    assert.ok(Number.isFinite(sampleTokenChange(token, "24h")));
    assert.ok(metrics.volume24h > 0);
    assert.ok(metrics.athMarketCap >= token.marketCap);
    assert.ok(metrics.transactions > 0);
    assert.ok(metrics.ageSeconds > 0);
    assert.deepEqual(discoverTokens(bnb, token.symbol, "all", "default"), [
      token,
    ]);
    assert.equal(
      sampleTokenMovement({ ...token, chain: "assetchain" }),
      undefined,
    );
    assert.deepEqual(tokenDemoMetrics({ ...token, chain: "assetchain" }), {});
  }
  assert.equal(sampleTokenMovement({ id: "1", chain: "bnb" }), undefined);
  assert.equal(sampleTokenMovement({ id: bnb[0].id }), undefined);
  assert.ok(discoverTokens(bnb, "", "verified", "default").length > 0);
  assert.ok(discoverTokens(bnb, "", "bonded", "default").length > 0);
});

test("public simulation promptly trades both chains with independent illustrative payment units", () => {
  let state = createMarketSnapshot();
  const original = structuredClone(state);
  const trades = [];
  for (let index = 1; index <= 12; index++) {
    state = tickMarket(state, now + index);
    trades.push(
      ...state.activity.filter(
        (event) => event.kind === "trade" && event.createdAt === now + index,
      ),
    );
  }
  for (const chain of ["assetchain", "bnb"]) {
    const events = trades.filter((event) => event.chain === chain);
    assert.ok(events.some((event) => event.side === "buy"));
    assert.ok(events.some((event) => event.side === "sell"));
    for (const event of events) {
      const token = state.tokens.find(
        (record) => tokenChainKey(record) === `${chain}:${event.tokenId}`,
      );
      assert.ok(token);
      assert.equal(event.paymentSymbol, chain === "bnb" ? "USDT" : "xRWA");
      assert.ok(Number(event.paymentAmount) > 0);
      assert.ok(event.volumeUsd > 0);
      assert.equal(token.marketPreview.chain, chain);
      assert.ok(token.marketPreview.transactions > 0);
    }
  }
  assert.deepEqual(createMarketSnapshot(), original);
  assert.deepEqual(resetMarket(state).tokens, Tokens);
});

test("BNB arrivals start without a fabricated past and receive observed chain-correct trades", () => {
  const baseline = createMarketSnapshot();
  let state = addMarketToken(baseline, now, "bnb");
  const arrival = state.tokens[0];
  assert.equal(arrival.chain, "bnb");
  assert.equal(arrival.marketPreview.chain, "bnb");
  assert.equal(arrival.marketPreview.movement.length, 1);
  assert.equal(tokenDemoMetrics(arrival).volume24h, 0);
  assert.equal(sampleTokenChange(arrival, "24h"), undefined);
  assert.equal(state.activity[0].chain, "bnb");
  assert.equal(state.activity[0].kind, "launch");
  assert.equal("paymentAmount" in state.activity[0], false);
  state = tickMarket(state, now + 1);
  const event = state.activity[0];
  const traded = state.tokens.find((token) => token.id === arrival.id);
  assert.equal(event.tokenId, arrival.id);
  assert.equal(event.chain, "bnb");
  assert.equal(event.paymentSymbol, "USDT");
  assert.ok(Number.isFinite(sampleTokenChange(traded, "1h")));
  assert.equal(sampleTokenChange(traded, "24h"), undefined);
  assert.equal(
    sampleTokenMovement({ ...traded, chain: "assetchain" }),
    undefined,
  );
  assert.deepEqual(tokenDemoMetrics({ ...traded, chain: "assetchain" }), {});
  assert.strictEqual(state.tokens[1].id, baseline.tokens[0].id);
  let automatic = baseline;
  for (let index = 1; index <= 12; index++)
    automatic = tickMarket(automatic, now + index);
  assert.deepEqual(
    new Set(
      automatic.activity
        .filter((activity) => activity.kind === "launch")
        .map((activity) => activity.chain),
    ),
    new Set(["assetchain", "bnb"]),
  );
});

test("same source ID on two chains keeps independent events, counters and reserves", () => {
  const initial = createMarketSnapshot();
  const samples = ["assetchain", "bnb"].map((chain) => {
    const pool = createMarketPool(100, 0);
    const cap = marketPoolCap(pool);
    const token = {
      ...BNB_TOKEN_FIXTURES[0],
      id: "demo-market-1",
      chain,
      bonded: 0,
      marketPreview: {
        chain,
        movement: [{ step: 24, movement: 100 }],
        athMarketCap: cap,
        ageSeconds: 0,
        transactions: 0,
        volume24h: 0,
      },
      marketCap: cap,
    };
    const ledger = createDemoHolderLedger(token, pool);
    assert.ok(ledger);
    return { token, pool, ledger, key: tokenChainKey(token) };
  });
  const before = {
    ...initial,
    tokens: samples.map((sample) => sample.token),
    pools: Object.fromEntries(samples.map(({ key, pool }) => [key, pool])),
    holderLedgers: Object.fromEntries(
      samples.map(({ key, ledger }) => [key, ledger]),
    ),
  };
  const first = tickMarket(before, now);
  assert.equal(first.tokens[0].marketPreview.transactions, 1);
  assert.equal(first.tokens[1].marketPreview.transactions, 1);
  assert.equal(first.activity.length, 2);
  assert.deepEqual(
    new Set(first.activity.map((event) => event.chain)),
    new Set(["assetchain", "bnb"]),
  );
  assert.notStrictEqual(
    first.pools["assetchain:demo-market-1"],
    first.pools["bnb:demo-market-1"],
  );
  assert.notStrictEqual(
    first.holderLedgers["assetchain:demo-market-1"],
    first.holderLedgers["bnb:demo-market-1"],
  );
  assert.equal(first.pools["assetchain:demo-market-1"].trades, 1);
  assert.equal(first.pools["bnb:demo-market-1"].trades, 1);
  for (const { key } of samples) {
    assert.equal(first.holderLedgers[key].tokenKey, key);
    assert.equal(first.holderLedgers[key].revision, 1);
  }
  const second = tickMarket(first, now + 1);
  assert.equal(second.tokens[0].marketPreview.transactions, 2);
  assert.equal(second.tokens[1].marketPreview.transactions, 2);
  assert.ok(second.volumeHistory["assetchain:demo-market-1"]);
  assert.ok(second.volumeHistory["bnb:demo-market-1"]);
  for (const { key } of samples) {
    assert.equal(second.pools[key].trades, 2);
    assert.equal(second.holderLedgers[key].revision, 2);
  }
});

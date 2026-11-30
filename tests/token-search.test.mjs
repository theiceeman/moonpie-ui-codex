import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_RECENT_TOKEN_SEARCHES,
  parseRecentTokenSearches,
  recentTokenSearchKey,
  rememberTokenSearch,
  resolveRecentTokenSearches,
  serializeRecentTokenSearches,
} from "../components/layout/token-search-data.ts";
import { Tokens } from "../constants/index.ts";
import { rankHotTokens } from "../features/explore/hot-token-ranking.ts";
import { sampleTokenChange } from "../features/explore/token-history-demo.ts";

test("recent token visits move to the front and remain bounded without merging chains", () => {
  let records = [];
  for (let index = 0; index < 14; index++)
    records = rememberTokenSearch(records, {
      id: `demo-market-${index}`,
      chain: "assetchain",
    });
  assert.equal(records.length, MAX_RECENT_TOKEN_SEARCHES);
  assert.equal(records[0].id, "demo-market-13");
  const previous = structuredClone(records);
  records = rememberTokenSearch(records, {
    id: "demo-market-8",
    chain: "assetchain",
  });
  assert.equal(records[0].id, "demo-market-8");
  assert.equal(
    records.filter((record) => record.id === "demo-market-8").length,
    1,
  );
  assert.deepEqual(
    previous.map((record) => record.id),
    [
      "demo-market-13",
      "demo-market-12",
      "demo-market-11",
      "demo-market-10",
      "demo-market-9",
      "demo-market-8",
      "demo-market-7",
      "demo-market-6",
      "demo-market-5",
      "demo-market-4",
    ],
  );
  records = rememberTokenSearch(records, { id: "demo-market-8", chain: "bnb" });
  assert.notEqual(
    recentTokenSearchKey(records[0]),
    recentTokenSearchKey(records[1]),
  );
  assert.deepEqual(
    records.slice(0, 2).map((record) => record.chain),
    ["bnb", "assetchain"],
  );
});

test("stored recent identities are versioned, deduplicated and omit token/account/query metadata", () => {
  const raw = JSON.stringify({
    version: 1,
    tokens: [
      {
        id: "1",
        chain: "assetchain",
        name: "Do not persist metadata",
        query: "do not save",
        account: "private",
      },
      { id: "1", chain: "assetchain" },
      { id: "1", chain: "bnb" },
      { id: "wrong", chain: "robinhood" },
      { id: " ", chain: "unknown" },
      null,
    ],
  });
  const parsed = parseRecentTokenSearches(raw);
  assert.deepEqual(parsed, [
    { id: "1", chain: "assetchain" },
    { id: "1", chain: "bnb" },
  ]);
  assert.deepEqual(JSON.parse(serializeRecentTokenSearches(parsed)), {
    version: 1,
    tokens: parsed,
  });
  for (const malformed of [
    null,
    "{",
    "[]",
    JSON.stringify({ version: 2, tokens: parsed }),
    "x".repeat(8193),
  ])
    assert.deepEqual(parseRecentTokenSearches(malformed), []);
});

test("recent resolution respects exact source/chain and does not invent missing local tokens", () => {
  const asset = { id: "same", chain: "assetchain", symbol: "SAME" };
  const bnb = { id: "same", chain: "bnb", symbol: "SAME" };
  const records = [
    { id: "demo-launch-expired", chain: "assetchain" },
    { id: "same", chain: "bnb" },
    { id: "same", chain: "assetchain" },
    { id: "missing", chain: "unknown" },
  ];
  assert.deepEqual(resolveRecentTokenSearches(records, [asset]), [asset]);
  assert.deepEqual(resolveRecentTokenSearches(records, [asset, bnb]), [
    bnb,
    asset,
  ]);
  assert.deepEqual(resolveRecentTokenSearches(records, []), []);
  assert.deepEqual(rememberTokenSearch([], { id: "1" }), [
    { id: "1", chain: "assetchain" },
  ]);
});

function rankedToken(id, volume, marketCap, change = 20) {
  return {
    ...Tokens[0],
    id,
    chain: "assetchain",
    marketCap,
    marketPreview: {
      movement: Array.from({ length: 25 }, (_, step) => ({
        step,
        movement: 100 + (change * step) / 24,
      })),
      athMarketCap: marketCap,
      ageSeconds: 86400,
      transactions: 0,
      volume24h: volume,
    },
  };
}

test("Hot ranks 24h volume with stable identity ties, independent from cap and percentage movement", () => {
  const lowerCap = rankedToken("demo-market-a", 100, 10);
  const higherCap = rankedToken("demo-market-b", 100, 200_000_000);
  const loss = rankedToken("demo-market-c", 300, 500, -10);
  const best = rankedToken("demo-market-d", 200, 100, 80);
  const records = [higherCap, best, lowerCap, loss];
  const before = structuredClone(records);
  assert.deepEqual(rankHotTokens(records), [loss, best, lowerCap, higherCap]);
  assert.equal(rankHotTokens(records)[0], loss);
  assert.deepEqual(rankHotTokens([...records].reverse()), [
    loss,
    best,
    lowerCap,
    higherCap,
  ]);
  assert.deepEqual(rankHotTokens(records, 2), [loss, best]);
  assert.deepEqual(records, before);
  assert.equal(rankHotTokens(Tokens).length, 10);
  for (const limit of [0, -1, Number.NaN, 1.5])
    assert.deepEqual(rankHotTokens(records, limit), []);
});

test("Hot admits observed newborn volume without inventing 24h change, excluding absent or nonpositive volume", () => {
  const known = rankedToken("demo-market-known", 100, 100);
  const newborn = rankedToken("demo-market-new", 0, 100);
  newborn.marketPreview.movement = [{ step: 24, movement: 100 }];
  const tradedNewborn = {
    ...newborn,
    id: "demo-market-traded",
    marketPreview: { ...newborn.marketPreview, volume24h: 50 },
  };
  const noHistory = {
    ...Tokens[0],
    id: "demo-launch-local",
    chain: "assetchain",
  };
  const otherChain = { ...Tokens[0], chain: "bnb" };
  const invalidVolume = [Number.NaN, Infinity, -5].map((volume, index) =>
    rankedToken(`demo-market-invalid-${index}`, volume, 100),
  );
  assert.equal(sampleTokenChange(tradedNewborn, "24h"), undefined);
  assert.deepEqual(
    rankHotTokens([
      newborn,
      noHistory,
      otherChain,
      tradedNewborn,
      ...invalidVolume,
      known,
    ]),
    [known, tradedNewborn],
  );
});

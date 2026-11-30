import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mergeTestnetTickerActivity,
  parseTestnetActivityPage,
  projectConfirmedTickerActivity,
  projectTestnetActivity,
  readTestnetActivityPage,
  testnetTickerFallbackTokens,
} from "../lib/testnet/activity.ts";
import {
  requireTestnetCreationProfile,
  TESTNET_API_ORIGIN,
  TESTNET_MARKETS,
} from "../lib/testnet/config.ts";

const id = "cb6ffcf4-d3b3-4d25-88ae-95f8d5405e4c";
const eventId = "0efd254f-491b-4b03-b8da-55d651856323";
const address = `0x${"1".repeat(40)}`,
  exchange = `0x${"2".repeat(40)}`,
  actor = `0x${"3".repeat(40)}`;
const hash = `0x${"a".repeat(64)}`;
const now = Date.parse("2026-11-06T12:00:00Z");
const row = (overrides = {}) => ({
  unique_id: eventId,
  transaction_hash: hash,
  type: "BUY",
  token_id: id,
  amount_in: "1234567",
  amount_out: "1000000000000000000",
  created_at: "2026-08-06T16:42:36.074Z",
  chain: "ASSETCHAIN",
  user: { wallet_address: actor },
  token: { unique_id: id, symbol: "GOLF", name: "Golf Club" },
  ...overrides,
});
const envelope = (data = [row()], meta = {}) => ({
  error: false,
  result: {
    data,
    meta: {
      total: data.length,
      current_page: 1,
      per_page: 20,
      last_page: 1,
      ...meta,
    },
    aggregates: { totalVolume: "999999" },
  },
});
const token = (chain = "assetchain") => ({
  id: `testnet-${id}`,
  chain,
  name: "Golf Club",
  symbol: "GOLF",
  contractAddress: address,
  testnet: {
    chainId: chain === "assetchain" ? 42421 : 97,
    backendId: id,
    exchangeAddress: exchange,
    paymentToken: TESTNET_MARKETS[chain].payment,
    decimals: 18,
    paymentSymbol: "PAY6",
    paymentDecimals: 6,
  },
});

test("recent canonical BSC receipts fill an empty activity feed without invented amounts", () => {
  const trade = {
    id: "receipt:97:abc",
    hash,
    side: "buy",
    tokenAmount: "123.45",
    paymentRaw: "1250000",
    actorAddress: actor,
    createdAt: now - 10_000,
  };
  const projected = projectConfirmedTickerActivity(
    token("bnb"),
    [
      trade,
      { ...trade, createdAt: now - 86_400_001 },
      { ...trade, createdAt: now + 1 },
    ],
    now,
  );
  assert.equal(projected.length, 1);
  assert.equal(projected[0].token.chain, "bnb");
  assert.equal(projected[0].amount, "123.45");
  assert.equal(projected[0].payment, "1.25");
  assert.equal(projected[0].paymentSymbol, "PAY6");
  assert.equal(projected[0].transactionHash, hash);
});

test("indexed activity for either factory still allows the other factory to recover canonical trades", () => {
  for (const chain of ["assetchain", "bnb"]) {
    const legacy = token(chain);
    const older = {
      ...legacy,
      createdAt: "2026-11-04T12:00:00Z",
      testnet: {
        ...legacy.testnet,
        factory: requireTestnetCreationProfile(chain).factory,
      },
    };
    const newest = { ...older, createdAt: "2026-11-05T12:00:00Z" };
    const [indexed] = projectConfirmedTickerActivity(
      legacy,
      [
        {
          id: "receipt",
          hash,
          side: "buy",
          tokenAmount: "1",
          paymentRaw: "1",
          actorAddress: actor,
          createdAt: now,
        },
      ],
      now,
    );
    assert.deepEqual(
      testnetTickerFallbackTokens([legacy, older, newest], [indexed]),
      [newest],
    );
    assert.deepEqual(
      testnetTickerFallbackTokens(
        [legacy, older, newest],
        [{ ...indexed, token: newest }],
      ),
      [legacy],
    );
  }
});

test("ticker prefers the confirmed receipt, deduplicates its indexed copy, and keeps chain keys distinct", () => {
  const input = {
    id: "receipt",
    hash,
    side: "sell",
    tokenAmount: "4",
    paymentRaw: "2100000",
    actorAddress: actor,
    createdAt: now - 5_000,
  };
  const [asset] = projectConfirmedTickerActivity(token(), [input], now);
  const [bnb] = projectConfirmedTickerActivity(token("bnb"), [input], now);
  const indexCopy = { ...asset, key: "indexed-id", payment: "1" };
  const [before] = mergeTestnetTickerActivity([indexCopy], []);
  const after = mergeTestnetTickerActivity([indexCopy], [asset, bnb]);
  assert.equal(after.length, 2);
  assert.equal(
    after.find((trade) => trade.token.chain === "assetchain").key,
    before.key,
  );
  assert.equal(
    after.find((trade) => trade.token.chain === "assetchain").payment,
    "2.1",
  );
});

test("ticker retains distinct fills in one transaction and replaces only the matching log", () => {
  const indexed = projectTestnetActivity(
    parseTestnetActivityPage(
      envelope([
        row({ log_index: 0, block_number: "141558874" }),
        row({
          unique_id: "85c2f3da-409a-4ef0-99a4-d1be12b3780a",
          log_index: 3,
          block_number: 141558874,
        }),
        row({
          unique_id: "3ffc73d3-3c67-4f31-8075-800d2dd2989c",
          log_index: null,
          block_number: null,
        }),
      ]),
      "assetchain",
      now,
    ).records,
    [token()],
  ).records;
  const [exactReceipt, hashOnlyReceipt] = projectConfirmedTickerActivity(
    token(),
    [{ logIndex: "3", blockNumber: "141558874" }, {}].map((identity) => ({
      ...identity,
      id: "receipt",
      hash,
      side: "buy",
      tokenAmount: "2",
      paymentRaw: "2500000",
      actorAddress: actor,
      createdAt: now - 5_000,
    })),
    now,
  );
  const merged = mergeTestnetTickerActivity(indexed, [
    exactReceipt,
    hashOnlyReceipt,
  ]);
  assert.equal(merged.length, 2);
  assert.deepEqual(
    merged.map(({ key, payment, blockNumber }) => [key, payment, blockNumber]),
    [
      [`assetchain:${hash}:3`, "2.5", "141558874"],
      [`assetchain:${hash}:0`, "1.234567", "141558874"],
    ],
  );
  assert.equal(
    mergeTestnetTickerActivity(indexed, [hashOnlyReceipt]).length,
    2,
  );
});

test("the only backend request is a bounded chain-explicit unauthenticated GET", async () => {
  for (const chain of ["assetchain", "bnb"]) {
    const fetcher = async (url, init) => {
      const target = new URL(url);
      assert.equal(target.origin, TESTNET_API_ORIGIN);
      assert.equal(target.pathname, "/api/launchpad/activity");
      assert.deepEqual(
        [...target.searchParams.entries()],
        [
          ["chain", TESTNET_MARKETS[chain].apiChain],
          ["perPage", "20"],
        ],
      );
      assert.equal(init.method, "GET");
      assert.equal(init.credentials, "omit");
      assert.equal(init.redirect, "error");
      assert.equal(init.cache, "no-store");
      assert.equal(new Headers(init.headers).get("authorization"), null);
      const config = TESTNET_MARKETS[chain];
      return Response.json({
        result: {
          index: { status: "ready" },
          data: [
            {
              backendId: id,
              hash,
              logIndex: 3,
              blockNumber: 11,
              time: 1790000000,
              chain: config.apiChain,
              chainId: config.chainId,
              factory: config.factory,
              tokenAddress: address,
              exchangeAddress: exchange,
              paymentToken: config.payment,
              decimals: 18,
              paymentDecimals: 6,
              amountIn: "1234567",
              amountOut: "1000000000000000000",
              side: "buy",
              account: actor,
              name: "Golf Club",
              symbol: "GOLF",
              paymentSymbol: "PAY6",
            },
          ],
        },
      });
    };
    const page = await readTestnetActivityPage(chain, undefined, fetcher);
    assert.equal(page.records.length, 1);
    assert.equal(page.records[0].actorAddress, actor);
    assert.equal(
      projectTestnetActivity(page.records, []).records[0].payment,
      "1.234567",
    );
    assert.equal("aggregates" in page, false);
  }
  await assert.rejects(
    readTestnetActivityPage("mainnet", undefined, () =>
      assert.fail("No arbitrary request target"),
    ),
  );
});

test("validated records retain actual hashes, UUIDs and old timestamps without inventing current activity", () => {
  const page = parseTestnetActivityPage(envelope(), "assetchain", now);
  assert.equal(page.records[0].id, eventId);
  assert.equal(page.records[0].backendTokenId, id);
  assert.equal(page.records[0].hash, hash);
  assert.equal(
    page.records[0].createdAt,
    Date.parse("2026-08-06T16:42:36.074Z"),
  );
  assert.equal(page.observedAt, "2026-11-06T12:00:00.000Z");
});

test("wrong chain, malformed wallet/hash/UUID, future time and out-of-range raw amounts are rejected", () => {
  for (const patch of [
    { chain: "BSC" },
    { user: { wallet_address: "Trader 1" } },
    { transaction_hash: "0x1234" },
    { unique_id: "event-1" },
    { token_id: "token-1" },
    { created_at: "2030-01-01T00:00:00Z" },
    { amount_in: "1.5" },
    { amount_out: String(2n ** 256n) },
    { amount_in: "0" },
  ])
    assert.throws(() =>
      parseTestnetActivityPage(envelope([row(patch)]), "assetchain", now),
    );
  const mixed = parseTestnetActivityPage(
    envelope([row(), row({ unique_id: "bad-id" })]),
    "assetchain",
    now,
  );
  assert.equal(mixed.records.length, 1);
  assert.equal(mixed.omitted, 1);
});

test("successful empty activity remains distinct from invalid or oversized resource responses", () => {
  assert.deepEqual(
    parseTestnetActivityPage(envelope([]), "bnb", now).records,
    [],
  );
  assert.throws(() =>
    parseTestnetActivityPage(
      envelope(Array.from({ length: 21 }, () => row())),
      "assetchain",
      now,
    ),
  );
  assert.throws(() =>
    parseTestnetActivityPage(
      envelope([row()], { per_page: 100 }),
      "assetchain",
      now,
    ),
  );
  assert.throws(() =>
    parseTestnetActivityPage({ error: true, result: [] }, "assetchain", now),
  );
});

test("joining uses verified UUID/chain and actual heterogeneous ERC20 decimals for buys and sells", () => {
  const buy = parseTestnetActivityPage(envelope(), "assetchain", now)
    .records[0];
  const sell = parseTestnetActivityPage(
    envelope([
      row({
        type: "SELL",
        amount_in: "2500000000000000000",
        amount_out: "7654321",
      }),
    ]),
    "assetchain",
    now,
  ).records[0];
  const observed = projectTestnetActivity(
    [buy, { ...sell, id: "85c2f3da-409a-4ef0-99a4-d1be12b3780a" }],
    [token()],
  );
  assert.equal(observed.omitted, 0);
  assert.equal(observed.records[0].amount, "1");
  assert.equal(observed.records[0].payment, "1.234567");
  assert.equal(observed.records[1].amount, "2.5");
  assert.equal(observed.records[1].payment, "7.654321");
  assert.equal(observed.records[1].paymentSymbol, "PAY6");
  assert.equal(observed.records[1].actorAddress, actor);
  assert.equal(observed.records[1].transactionHash, hash);
});

test("unknown, cross-chain, wrong-exchange or missing payment metadata cannot gain fabricated ticker amounts", () => {
  const record = parseTestnetActivityPage(envelope(), "assetchain", now)
    .records[0];
  for (const tokens of [
    [],
    [token("bnb")],
    [{ ...token(), testnet: undefined }],
    [
      {
        ...token(),
        testnet: { ...token().testnet, paymentDecimals: undefined },
      },
    ],
    [{ ...token(), testnet: { ...token().testnet, paymentSymbol: undefined } }],
  ]) {
    const joined = projectTestnetActivity([record], tokens);
    assert.deepEqual(joined.records, []);
    assert.equal(joined.omitted, 1);
  }
  const mismatch = projectTestnetActivity(
    [{ ...record, exchangeAddress: address }],
    [token()],
  );
  assert.deepEqual(mismatch.records, []);
});

test("HTTP errors and response caps remain unavailable rather than empty activity", async () => {
  await assert.rejects(
    readTestnetActivityPage("assetchain", undefined, async () =>
      Response.json({}, { status: 503 }),
    ),
  );
  await assert.rejects(
    readTestnetActivityPage(
      "assetchain",
      undefined,
      async () =>
        new Response("{}", { headers: { "content-length": "1048577" } }),
    ),
  );
});

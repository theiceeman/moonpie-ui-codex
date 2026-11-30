import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createMarketSnapshot,
  tickMarket,
} from "../features/demo/market-demo.ts";
import { tokenTradeHistory } from "../lib/token-trade-history.ts";

const now = Date.parse("2026-10-20T12:00:00.000Z");
const token = { id: "6", chain: "assetchain" };
const actor = "0x000000000000000000000000000000000000a001";
const event = Object.freeze({
  id: "observed-1",
  kind: "trade",
  tokenId: "6",
  chain: "assetchain",
  tokenName: "Moon Cat",
  symbol: "mCAT",
  image: "/sample.png",
  side: "buy",
  amount: "1319169.037170073155868252",
  paymentAmount: "99123.125",
  paymentSymbol: "xRWA",
  volumeUsd: 24780.78125,
  actorAddress: actor,
  createdAt: now,
});

test("token quantity compacts and payment groups/rounds without changing raw financial values", () => {
  const before = structuredClone(event);
  const rows = tokenTradeHistory(token, [event], now);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].quantityLabel, "1.32M");
  assert.equal(rows[0].paymentLabel, "99,123.13");
  assert.equal(rows[0].paymentSymbol, "xRWA");
  assert.equal(rows[0].actorAddress, actor);
  assert.equal(rows[0].createdAt, now);
  assert.deepEqual(event, before);
  assert.ok(Object.isFrozen(rows) && Object.isFrozen(rows[0]));
  const dust = tokenTradeHistory(
    token,
    [
      {
        ...event,
        amount: "0.000000000000000001",
        paymentAmount: "0.0000234567",
      },
    ],
    now,
  );
  assert.equal(dust[0].quantityLabel, "0.000000000000000001");
  assert.equal(dust[0].paymentLabel, "0.000023");
});

test("exact token/chain/pair identity excludes unrelated activity and creation events", () => {
  const candidates = [
    event,
    { ...event, id: "same-id-bnb", chain: "bnb", paymentSymbol: "USDT" },
    { ...event, id: "same-symbol-other-token", tokenId: "7" },
    { ...event, id: "wrong-pair", paymentSymbol: "USDT" },
    { ...event, id: "created", kind: "launch" },
    { ...event, id: "unsupported", chain: "ethereum" },
  ];
  assert.deepEqual(
    tokenTradeHistory(token, candidates, now).map((row) => row.id),
    [event.id],
  );
  const bnb = tokenTradeHistory({ id: "6", chain: "bnb" }, candidates, now);
  assert.deepEqual(
    bnb.map((row) => row.id),
    ["same-id-bnb"],
  );
  assert.equal(bnb[0].paymentSymbol, "USDT");
  assert.deepEqual(tokenTradeHistory({ id: "unknown" }, candidates, now), []);
  assert.deepEqual(
    tokenTradeHistory({ id: "6", chain: "ethereum" }, candidates, now),
    [],
  );
});

test("unknown, zero or malformed quantities/payments never become invented rows", () => {
  for (const value of [
    undefined,
    "",
    "0",
    "-1",
    "NaN",
    "Infinity",
    "1e6",
    "1,000",
    " 1",
    "0.0000000000000000001",
  ]) {
    assert.deepEqual(
      tokenTradeHistory(token, [{ ...event, amount: value }], now),
      [],
    );
    assert.deepEqual(
      tokenTradeHistory(token, [{ ...event, paymentAmount: value }], now),
      [],
    );
  }
  assert.deepEqual(
    tokenTradeHistory(token, [{ ...event, side: "UNKNOWN" }], now),
    [],
  );
  assert.deepEqual(tokenTradeHistory(token, [{ ...event, id: "" }], now), []);
});

test("unknown actor/time stay unavailable, rows dedupe newest-first and expose no fake transaction hash", () => {
  const old = { ...event, id: "old", createdAt: now - 1_000 };
  const unknown = {
    ...event,
    id: "unknown",
    createdAt: now + 1_000,
    actorAddress: "wrong",
    transactionHash: "not-a-real-transaction",
  };
  const input = Object.freeze([old, unknown, event, { ...event }]);
  const before = structuredClone(input);
  const rows = tokenTradeHistory(token, input, now);
  assert.deepEqual(
    rows.map((row) => row.id),
    [event.id, "old", "unknown"],
  );
  assert.equal(rows[2].actorAddress, undefined);
  assert.equal(rows[2].createdAt, undefined);
  assert.equal("transactionHash" in rows[2], false);
  assert.deepEqual(input, before);
  for (const createdAt of [NaN, Infinity, -1, 1.5, 8_640_000_000_000_001])
    assert.equal(
      tokenTradeHistory(token, [{ ...event, createdAt }], now)[0].createdAt,
      undefined,
    );
});

test("only actual emitted public observations populate history, never static/baseline fixtures", () => {
  const initial = createMarketSnapshot();
  const selected = initial.tokens[0];
  assert.deepEqual(tokenTradeHistory(selected, initial.activity, now), []);
  const stepped = tickMarket(initial, now);
  const rows = tokenTradeHistory(selected, stepped.activity, now);
  assert.equal(rows.length, 1);
  const observed = stepped.activity.find(
    (item) =>
      item.kind === "trade" &&
      item.tokenId === selected.id &&
      item.chain === "assetchain",
  );
  assert.equal(rows[0].id, observed.id);
  assert.equal(rows[0].side, observed.side);
  assert.equal(rows[0].actorAddress, observed.actorAddress);
});

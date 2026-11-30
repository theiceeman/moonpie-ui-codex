import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import {
  addMarketToken,
  createMarketSnapshot,
} from "../features/demo/market-demo.ts";
import { bridgeAmountToUnits } from "../lib/bridge-amount.ts";
import { getTokenChain, TOKEN_CHAINS } from "../lib/token-chains.ts";
import { demoTokenDetails } from "../lib/token-detail-data.ts";
import {
  demoTokenTrades,
  demoTradeTransaction,
} from "../lib/token-trade-demo.ts";

test("seeded trade rows are chain-correct, fixed-price examples with exact bounded quantity rounding", () => {
  for (const token of Tokens) {
    const rows = demoTokenTrades(token);
    assert.equal(rows.length, 6);
    const details = demoTokenDetails(token);
    const price = bridgeAmountToUnits(details.priceUsdExact, 18);
    const rate = bridgeAmountToUnits(details.paymentUsdExact, 18);
    for (const row of rows) {
      const payment = bridgeAmountToUnits(row.payment, 18);
      const quantity = bridgeAmountToUnits(row.quantity, 18);
      assert.ok(quantity > 0n && quantity <= 4_200_000n * 10n ** 18n);
      assert.equal(
        row.paymentSymbol,
        TOKEN_CHAINS[getTokenChain(token)].paymentSymbol,
      );
      assert.ok(payment * rate - quantity * price >= 0n);
      assert.ok(payment * rate - quantity * price < price);
      assert.equal(row.createdAt, undefined);
      assert.equal(row.transactionHash, undefined);
      assert.ok(row.sampleAgeSeconds > 0);
      assert.ok(Object.isFrozen(row));
    }
    assert.deepEqual(
      demoTokenTrades({ ...token, marketCap: token.marketCap * 2 }),
      rows,
    );
  }
});

test("newborn/local/unknown or wrong-chain records gain no invented prior trades", () => {
  const token = Tokens[0];
  assert.deepEqual(demoTokenTrades({ ...token, chain: "bnb" }), []);
  assert.deepEqual(demoTokenTrades({ ...token, id: "unknown" }), []);
  assert.deepEqual(demoTokenTrades({ ...token, id: "demo-launch-1" }), []);
  const snapshot = addMarketToken(
    createMarketSnapshot(),
    Date.now(),
    "assetchain",
  );
  const arrival = snapshot.tokens.find((candidate) =>
    candidate.id.startsWith("demo-market-"),
  );
  assert.deepEqual(demoTokenTrades(arrival), []);
});

test("fictional transaction review metadata is stable, chain-scoped and never supplied for live/public source", () => {
  const token = Tokens[0];
  const options = { token, eventId: "observed:1", source: "demo" };
  const transaction = demoTradeTransaction(options);
  assert.match(transaction.hash, /^0x[\da-f]{64}$/);
  assert.equal(
    transaction.href,
    `https://scan.assetchain.org/tx/${transaction.hash}`,
  );
  assert.deepEqual(demoTradeTransaction(options), transaction);
  const bnb = demoTradeTransaction({
    ...options,
    token: { ...token, chain: "bnb" },
  });
  assert.notEqual(bnb.hash, transaction.hash);
  assert.equal(bnb.href, `https://bscscan.com/tx/${bnb.hash}`);
  assert.notEqual(
    demoTradeTransaction({ ...options, eventId: "observed:2" }).hash,
    transaction.hash,
  );
  assert.equal(
    demoTradeTransaction({ ...options, source: "wallet" }),
    undefined,
  );
  assert.equal(
    demoTradeTransaction({ ...options, source: "public" }),
    undefined,
  );
  assert.equal(demoTradeTransaction({ ...options, eventId: "" }), undefined);
  assert.equal(
    demoTradeTransaction({ ...options, token: { id: "unknown" } }),
    undefined,
  );
});

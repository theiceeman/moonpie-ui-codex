import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import { DEMO_LAUNCHPAD_ACCOUNT } from "../lib/profile-portfolio-demo.ts";
import { demoTokenDetails } from "../lib/token-detail-data.ts";
import {
  createTokenPositionSession,
  settleTokenPositionTrade,
  tokenPositionDisplay,
} from "../lib/token-position-demo.ts";
import { createDemoTradeQuote } from "../lib/trade-demo.ts";

const token = Tokens.find((record) => record.id === "1");
const seed = (record = token, extra = {}) =>
  createTokenPositionSession({
    account: DEMO_LAUNCHPAD_ACCOUNT,
    source: "demo",
    token: record,
    tokens: Tokens,
    ...extra,
  });
const quote = (session, extra = {}, now = 1000) =>
  createDemoTradeQuote(
    {
      account: session.account,
      network: session.chain,
      tokenId: session.tokenId,
      symbol: session.symbol,
      direction: "buy",
      amount: "100",
      balances: session.balances,
      priceUsd: demoTokenDetails(token).priceUsdExact,
      ...extra,
    },
    now,
  );

test("private sample quantity matches Profile while token valuation uses the actual demo price", () => {
  const session = seed();
  assert.equal(session.balances.token, "500000");
  assert.equal(session.balances.payment, "1250.420000000000000001");
  assert.equal(session.initialPriceUsd, "0.2");
  assert.equal(tokenPositionDisplay(session, "0.2").total, "$100,000.00");
  assert.equal(tokenPositionDisplay(session, "0.2").pnl, "$0.00");
  assert.ok(Object.isFrozen(session));
  assert.ok(Object.isFrozen(session.balances));
  assert.ok(Object.isFrozen(session.settledKeys));
});

test("public, other-account and actual-wallet contexts never receive sample balances", () => {
  for (const extra of [
    { source: "wallet" },
    { source: "public" },
    { account: undefined },
    { account: "0x1111111111111111111111111111111111111111" },
    { tokens: Tokens.filter((record) => record.id !== "2") },
    { tokens: [...Tokens, token] },
  ])
    assert.equal(seed(token, extra), undefined);
  const bnb = seed(Tokens.find((record) => record.id === "bnb-honey-rover"));
  assert.equal(bnb.balances.token, "3500");
  assert.equal(bnb.balances.payment, "1250.420000000000000001");
  const unheld = seed(Tokens.find((record) => record.id === "6"));
  assert.equal(unheld.balances.token, "0");
});

test("a confirmed buy updates exact inventory and cash flows without presenting the deposit as profit", () => {
  const session = seed();
  const buy = quote(session);
  const next = settleTokenPositionTrade(session, buy);
  assert.equal(next.balances.token, "500123.75");
  assert.equal(next.balances.payment, "1150.420000000000000001");
  assert.equal(next.cashSpentUsd, "25");
  assert.equal(next.cashReceivedUsd, "0");
  assert.equal(tokenPositionDisplay(next, "0.2").pnl, "−$0.25");
  assert.equal(
    tokenPositionDisplay(next, "0.22").pnlUnits,
    "10002225000000000000000",
  );
  assert.equal(session.balances.token, "500000");
  assert.equal(session.settledKeys.length, 0);
  assert.throws(() => settleTokenPositionTrade(next, buy), /position session/);
  assert.throws(
    () => settleTokenPositionTrade(next, { ...buy }),
    /position session/,
  );
});

test("confirmed sells retain proceeds and fees, including a fully closed position", () => {
  const session = seed();
  const sell = quote(session, { direction: "sell", amount: "500000" });
  const next = settleTokenPositionTrade(session, sell);
  assert.equal(next.balances.token, "0");
  assert.equal(next.cashReceivedUsd, "99000");
  const display = tokenPositionDisplay(next, "0.2");
  assert.equal(display.total, "$0.00");
  assert.equal(display.pnl, "−$1,000.00");
  assert.equal(display.percentage, "−1.00%");
  assert.equal(display.direction, "negative");
});

test("session P&L on a new position reconciles a same-price round trip exactly", () => {
  const session = seed(Tokens.find((record) => record.id === "6"));
  const buy = quote(session);
  const bought = settleTokenPositionTrade(session, buy);
  const sold = settleTokenPositionTrade(
    bought,
    quote(bought, { direction: "sell", amount: buy.receiveAmount }, 2000),
  );
  assert.equal(sold.balances.token, "0");
  assert.equal(sold.cashSpentUsd, "25");
  assert.equal(sold.cashReceivedUsd, "24.5025");
  assert.equal(
    tokenPositionDisplay(sold, "0.2").pnlUnits,
    "-497500000000000000",
  );
  assert.equal(tokenPositionDisplay(sold, "0.2").pnl, "−$0.50");
  assert.equal(tokenPositionDisplay(sold, "0.2").percentage, "−1.99%");
});

test("cross-account, network, token, symbol and forged inventory quotes cannot alter the ledger", () => {
  const session = seed();
  for (const extra of [
    { account: "0x1111111111111111111111111111111111111111" },
    { tokenId: "2" },
    { symbol: "OTHER" },
    { balances: { ...session.balances, token: "500001" } },
  ]) {
    assert.throws(() =>
      settleTokenPositionTrade(session, quote(session, extra)),
    );
  }
  assert.throws(() =>
    settleTokenPositionTrade(session, { ...quote(session), network: "bnb" }),
  );
  assert.throws(() =>
    settleTokenPositionTrade(session, {
      ...quote(session),
      receiveAmount: "99999",
    }),
  );
  assert.equal(session.cashSpentUsd, "0");
  assert.equal(session.settledKeys.length, 0);
});

test("unavailable prices and missing starting marks never become invented acquisition cost", () => {
  const session = seed();
  for (const price of [
    undefined,
    "0",
    "-1",
    "1e-8",
    "bad",
    "0.0000000000000000001",
  ])
    assert.equal(tokenPositionDisplay(session, price), undefined);
  const unmarked = tokenPositionDisplay(
    { ...session, initialPriceUsd: undefined },
    "0.2",
  );
  assert.equal(unmarked.total, "$100,000.00");
  assert.equal(unmarked.pnl, undefined);
  const moved = tokenPositionDisplay(session, "0.21");
  assert.equal(moved.pnl, "+$5,000.00");
  assert.equal(moved.percentage, "+5.00%");
});

test("BNB session buys and sells use USDT dollar cash flows and retain exact inventory and fees", () => {
  const honey = Tokens.find((record) => record.id === "bnb-honey-rover");
  const session = seed(honey);
  const priceUsd = demoTokenDetails(honey).priceUsdExact;
  assert.equal(priceUsd, "0.00875");
  assert.equal(session.chain, "bnb");
  assert.equal(session.initialQuantity, "3500");
  assert.equal(session.initialPriceUsd, priceUsd);
  assert.equal(tokenPositionDisplay(session, priceUsd).pnl, "$0.00");

  const buy = quote(session, { amount: "70", priceUsd });
  const bought = settleTokenPositionTrade(session, buy);
  assert.equal(buy.feeSymbol, "USDT");
  assert.equal(buy.receiveAmount, "7920");
  assert.equal(bought.balances.token, "11420");
  assert.equal(bought.balances.payment, "1180.420000000000000001");
  assert.equal(bought.cashSpentUsd, "70");
  assert.equal(bought.cashReceivedUsd, "0");
  assert.equal(tokenPositionDisplay(bought, priceUsd).pnl, "−$0.70");
  assert.equal(tokenPositionDisplay(bought, "0.009625").pnl, "+$9.29");

  const sell = quote(
    bought,
    { direction: "sell", amount: bought.balances.token, priceUsd },
    2000,
  );
  const sold = settleTokenPositionTrade(bought, sell);
  assert.equal(sold.balances.token, "0");
  assert.equal(sold.cashReceivedUsd, "98.92575");
  assert.equal(sold.balances.payment, "1279.345750000000000001");
  assert.equal(tokenPositionDisplay(sold, priceUsd).pnl, "−$1.70");
  assert.equal(
    tokenPositionDisplay(sold, priceUsd).pnlUnits,
    "-1699250000000000000",
  );
  assert.equal(tokenPositionDisplay(sold, priceUsd).percentage, "−1.69%");
  assert.throws(() => settleTokenPositionTrade(sold, sell), /position session/);
});

test("BNB funding stays isolated from actual wallets, public viewers and other chains", () => {
  const honey = Tokens.find((record) => record.id === "bnb-honey-rover");
  for (const extra of [
    { source: "wallet" },
    { source: "public" },
    { account: undefined },
    { account: "0x1111111111111111111111111111111111111111" },
  ])
    assert.equal(seed(honey, extra), undefined);
  const bnb = seed(honey);
  const asset = seed();
  const buy = quote(bnb, {
    amount: "70",
    priceUsd: demoTokenDetails(honey).priceUsdExact,
  });
  assert.throws(() => settleTokenPositionTrade(asset, buy), /position session/);
  assert.equal(bnb.cashSpentUsd, "0");
  assert.equal(asset.cashSpentUsd, "0");
});

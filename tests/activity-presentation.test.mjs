import assert from "node:assert/strict";
import { test } from "node:test";
import { activityTradePresentation } from "../lib/activity-presentation.ts";
import {
  formatPaymentAmount as formatActivityAmount,
  formatTokenQuantity as formatActivityQuantity,
  formatLaunchAmount,
} from "../lib/token-amount-format.ts";

const token = { id: "6", chain: "assetchain", symbol: "mCAT" };

test("verified Testnet activity uses its observed payment identity and each asset's decimals", () => {
  const observed = {
    ...token,
    testnet: {
      chainId: 42421,
      decimals: 6,
      paymentDecimals: 0,
      paymentSymbol: "TKN",
    },
  };
  const input = {
    token: observed,
    side: "buy",
    amount: "1.123456",
    paymentAmount: "25",
    paymentSymbol: "TKN",
  };
  assert.equal(
    activityTradePresentation(input).text,
    "Bought 1.12 mCAT for 25 TKN",
  );
  assert.equal(
    activityTradePresentation({ ...input, paymentSymbol: "xRWA" }),
    undefined,
  );
  assert.equal(
    activityTradePresentation({ ...input, paymentAmount: "25.1" }),
    undefined,
  );
  assert.equal(
    activityTradePresentation({ ...input, amount: "1.1234567" }),
    undefined,
  );
  assert.equal(
    activityTradePresentation({
      ...input,
      token: { ...observed, chain: "bnb" },
    }),
    undefined,
  );
  assert.equal(
    activityTradePresentation({
      ...input,
      token: {
        ...observed,
        testnet: { ...observed.testnet, paymentSymbol: undefined },
      },
    }),
    undefined,
  );
  assert.equal(
    formatActivityQuantity("0.000000000000000000000001", 24),
    "0.000000000000000000000001",
  );
  assert.equal(formatActivityAmount("25", 0), "25");
  assert.equal(formatActivityAmount("25", 37), undefined);
});

test("payment amounts group and round without floating-point conversion", () => {
  assert.equal(
    formatActivityAmount("1319169.037170073155868252"),
    "1,319,169.04",
  );
  assert.equal(
    formatActivityAmount("999999999999999999.995"),
    "1,000,000,000,000,000,000",
  );
  assert.equal(formatActivityAmount("121.125"), "121.13");
  assert.equal(formatActivityAmount("121.124999999999999999"), "121.12");
  assert.equal(formatActivityAmount("0"), "0");
});

test("token quantities compact to two decimal places with exact magnitude carry", () => {
  for (const [value, expected] of [
    ["1319169.037170073155868252", "1.32M"],
    ["823967.246004148948109735", "823.97K"],
    ["2500.5", "2.5K"],
    ["1234567890.123456789012345678", "1.23B"],
    ["1000000000000", "1T"],
    ["999.994999999999999999", "999.99"],
    ["999.995", "1K"],
    ["999994.999999999999999999", "999.99K"],
    ["999995", "1M"],
    ["999995000", "1B"],
    ["999995000000", "1T"],
    ["9007199254740993.125", "9,007.2T"],
  ]) {
    assert.equal(formatActivityQuantity(value), expected);
  }
});

test("positive subunits never round to an invented zero", () => {
  assert.equal(
    formatActivityAmount("0.000000000000000001"),
    "0.000000000000000001",
  );
  assert.equal(formatActivityAmount("0.0000234567"), "0.000023");
  assert.equal(formatActivityAmount("0.009876"), "0.0099");
  assert.equal(formatActivityAmount("0.999"), "1");
  assert.equal(formatActivityQuantity("0.0000234567"), "0.000023");
  assert.equal(
    formatActivityQuantity("0.000000000000000001"),
    "0.000000000000000001",
  );
});

test("baseline and full event statements use the same token-for-payment contract", () => {
  const exact = Object.freeze({
    token,
    side: "sell",
    amount: "1319169.037170073155868252",
    paymentAmount: "121.12",
    paymentSymbol: "xRWA",
  });
  assert.equal(
    activityTradePresentation(exact).text,
    "Sold 1.32M mCAT for 121.12 xRWA",
  );
  assert.equal(exact.amount, "1319169.037170073155868252");
  assert.equal(
    activityTradePresentation({
      token: { ...token, symbol: "SAS" },
      side: "buy",
      paymentAmount: "100",
      paymentSymbol: "xRWA",
    }).text,
    "Bought SAS for 100 xRWA",
  );
  assert.equal(
    activityTradePresentation({
      token: { id: "bnb-honey", chain: "bnb", symbol: "HONEY" },
      side: "buy",
      amount: "2500.5",
      paymentAmount: "12345.678",
      paymentSymbol: "USDT",
    }).text,
    "Bought 2.5K HONEY for 12,345.68 USDT",
  );
});

test("invalid decimal data, zero trades and wrong chain-pair identities are rejected", () => {
  for (const value of [
    "NaN",
    "Infinity",
    "1e6",
    "1,000",
    "-1",
    " 1",
    ".1",
    "1.",
    "0.0000000000000000001",
  ]) {
    assert.equal(formatActivityAmount(value), undefined);
    assert.equal(formatActivityQuantity(value), undefined);
    assert.equal(
      activityTradePresentation({
        token,
        side: "buy",
        amount: value,
        paymentAmount: "1",
        paymentSymbol: "xRWA",
      }),
      undefined,
    );
  }
  for (const override of [
    { amount: "0" },
    { amount: "" },
    { paymentAmount: "NaN" },
    { paymentAmount: "0" },
    { paymentSymbol: "USDT" },
    { token: { ...token, chain: "bnb" } },
    { token: { ...token, chain: "unknown" } },
  ]) {
    assert.equal(
      activityTradePresentation({
        token,
        side: "buy",
        paymentAmount: "1",
        paymentSymbol: "xRWA",
        ...override,
      }),
      undefined,
    );
  }
});

test("launch display rounds grouped balances and keeps small network fees visible", () => {
  assert.equal(
    formatLaunchAmount("100,373,834.663372071497057732"),
    "100,373,834.66",
  );
  assert.equal(formatLaunchAmount("100"), "100.00");
  assert.equal(formatLaunchAmount("0"), "0.00");
  assert.equal(formatLaunchAmount("0.0001127149"), "0.00011");
});

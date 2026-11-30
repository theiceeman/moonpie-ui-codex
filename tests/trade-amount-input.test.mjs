import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bridgeAmountToUnits,
  formatBridgeBalance,
} from "../lib/bridge-amount.ts";
import {
  tradeAmountFromInputChange,
  tradeAmountInputDisplay,
  tradeAmountInputLimit,
} from "../lib/trade-amount-input.ts";
import {
  createDemoTradeQuote,
  DEMO_TRADE_BALANCES,
  settleDemoTrade,
  tradeBalancePercentage,
} from "../lib/trade-demo.ts";

test("noisy percent/Max decimals display rounded and grouped without changing the exact value", () => {
  const raw = "8662.499999999999999999";
  const display = tradeAmountInputDisplay(raw);
  assert.equal(display.value, "8662.5");
  assert.equal(formatBridgeBalance(display.value), "8,662.5");
  assert.equal(display.exact, raw);
  assert.equal(display.rounded, true);
  assert.equal(raw, "8662.499999999999999999");
  assert.ok(Object.isFrozen(display));
  assert.equal(tradeAmountInputDisplay("12.1234564").value, "12.123456");
  assert.equal(tradeAmountInputDisplay("12.1234565").value, "12.123457");
  assert.equal(tradeAmountInputDisplay("999.9999995").value, "1000");
});

test("tiny positive quantities retain useful significant digits and never collapse to zero", () => {
  for (const [raw, expected] of [
    ["0.000000012345678901", "0.0000000123"],
    ["0.000000099999999999", "0.0000001"],
    ["0.000000000000000001", "0.000000000000000001"],
    ["0.000000000000000099", "0.000000000000000099"],
    ["0.001234567890123456", "0.001235"],
  ]) {
    const result = tradeAmountInputDisplay(raw);
    assert.equal(result.value, expected);
    assert.ok(bridgeAmountToUnits(result.value, 18) > 0n);
  }
});

test("canonical zeros, large exact amounts and invalid drafts keep their own meanings", () => {
  assert.deepEqual(tradeAmountInputDisplay("0000.000"), {
    value: "0",
    exact: "0",
    rounded: false,
  });
  assert.deepEqual(tradeAmountInputDisplay("123.45000"), {
    value: "123.45",
    exact: "123.45",
    rounded: false,
  });
  assert.equal(
    tradeAmountInputDisplay("9007199254740993.123456789012345678").value,
    "9007199254740993.123457",
  );
  for (const raw of [
    "",
    ".",
    "1.",
    "-1",
    "1e6",
    "NaN",
    "0.0000000000000000001",
    "1,000",
  ])
    assert.equal(tradeAmountInputDisplay(raw), undefined);
});

test("only actual typing/paste changes update a raw draft; props, focus and blur are presentation", () => {
  for (const eventType of [undefined, "blur", "focus", "keydown"])
    assert.equal(
      tradeAmountFromInputChange("8662.5", { source: "event", eventType }),
      undefined,
    );
  for (const eventType of [undefined, "change", "blur"])
    assert.equal(
      tradeAmountFromInputChange("8662.5", { source: "prop", eventType }),
      undefined,
    );
  for (const edit of ["", ".", "1.", "0.000000000000000001", "12.3400"])
    assert.equal(
      tradeAmountFromInputChange(edit, {
        source: "event",
        eventType: "change",
      }),
      edit,
    );
});

test("display rounding cannot turn a sell-Max quote into a one-wei overspend", () => {
  const raw = "8662.499999999999999999";
  const balances = { ...DEMO_TRADE_BALANCES, token: raw };
  const max = tradeBalancePercentage(balances.token, 100);
  assert.equal(max, raw);
  assert.ok(
    bridgeAmountToUnits(tradeAmountInputDisplay(max).value, 18) >
      bridgeAmountToUnits(max, 18),
  );
  const request = {
    account: "0x2222222222222222222222222222222222222222",
    network: "assetchain",
    tokenId: "1",
    symbol: "DFK",
    direction: "sell",
    amount: max,
    priceUsd: "0.02",
    balances,
  };
  const quote = createDemoTradeQuote(request, 1000);
  assert.equal(quote.amount, raw);
  assert.equal(settleDemoTrade(quote, balances).token, "0");
  assert.equal(request.amount, max);
  assert.throws(() =>
    createDemoTradeQuote(
      { ...request, amount: tradeAmountInputDisplay(max).value },
      1000,
    ),
  );
});

test("Sell input respects exact wallet units and the tighter known supply without rounding", () => {
  const options = {
    direction: "sell",
    balance: "8662.499999999999999999",
    totalSupply: "1000000000",
  };
  for (const amount of [
    "8662.499999999999999999",
    "8662.499999999999999998",
    "8662.",
    "8662.49",
  ])
    assert.deepEqual(tradeAmountInputLimit(amount, options), { allowed: true });
  assert.deepEqual(tradeAmountInputLimit("8662.5", options), {
    allowed: false,
    reason: "balance",
    limit: options.balance,
  });
  assert.deepEqual(
    tradeAmountInputLimit("1000000000.000000000001", {
      direction: "sell",
      totalSupply: "1000000000",
    }),
    { allowed: false, reason: "supply", limit: "1000000000" },
  );
  assert.deepEqual(
    tradeAmountInputLimit("1000000000", {
      direction: "sell",
      totalSupply: "1000000000",
    }),
    { allowed: true },
  );
  assert.deepEqual(
    tradeAmountInputLimit("1000000001", {
      direction: "sell",
      balance: "2000000000",
      totalSupply: "1000000000",
    }),
    { allowed: false, reason: "supply", limit: "1000000000" },
  );
  assert.deepEqual(
    tradeAmountInputLimit("0.000000000000000002", {
      direction: "sell",
      balance: "0.000000000000000001",
    }),
    { allowed: false, reason: "balance", limit: "0.000000000000000001" },
  );
});

test("Buy inputs are bounded by payment balances, not an unrelated token supply", () => {
  const options = {
    direction: "buy",
    balance: "99.999999999999999999",
    totalSupply: "1",
  };
  for (const amount of ["9", "99", "99.", "99.999999999999999999"])
    assert.deepEqual(tradeAmountInputLimit(amount, options), { allowed: true });
  assert.deepEqual(tradeAmountInputLimit("100", options), {
    allowed: false,
    reason: "balance",
    limit: options.balance,
  });
  assert.deepEqual(
    tradeAmountInputLimit("9007199254740993.000000000000000002", {
      direction: "buy",
      balance: "9007199254740993.000000000000000001",
    }),
    {
      allowed: false,
      reason: "balance",
      limit: "9007199254740993.000000000000000001",
    },
  );
});

test("partial edits stay possible and missing or malformed balance evidence is not a fabricated zero", () => {
  for (const direction of ["buy", "sell"]) {
    for (const value of ["", ".", "0", "0.", ".0", "0000."])
      assert.deepEqual(
        tradeAmountInputLimit(value, { direction, balance: "0" }),
        { allowed: true },
      );
    for (const balance of [
      undefined,
      "Unavailable",
      "-1",
      "1e6",
      "0.0000000000000000001",
    ])
      assert.deepEqual(
        tradeAmountInputLimit("12345.67", { direction, balance }),
        { allowed: true },
      );
  }
  assert.deepEqual(
    tradeAmountInputLimit(".5", { direction: "buy", balance: "0.5" }),
    { allowed: true },
  );
  assert.deepEqual(
    tradeAmountInputLimit(".500000000000000001", {
      direction: "buy",
      balance: "0.5",
    }),
    { allowed: false, reason: "balance", limit: "0.5" },
  );
  assert.deepEqual(
    tradeAmountInputLimit("1", { direction: "sell", balance: "0" }),
    { allowed: false, reason: "balance", limit: "0" },
  );
  assert.deepEqual(
    tradeAmountInputLimit("1000000001", {
      direction: "sell",
      balance: "Unavailable",
      totalSupply: "1000000000",
    }),
    { allowed: false, reason: "supply", limit: "1000000000" },
  );
});

test("invalid input and excess precision are rejected while rounded prop displays never enter the limit gate", () => {
  const options = {
    direction: "sell",
    balance: "8662.499999999999999999",
    totalSupply: "1000000000",
  };
  for (const value of ["-1", "1e6", "1,000", "NaN", "1.2.3", " 1"])
    assert.deepEqual(tradeAmountInputLimit(value, options), {
      allowed: false,
      reason: "format",
    });
  assert.deepEqual(tradeAmountInputLimit("1.0000000000000000001", options), {
    allowed: false,
    reason: "precision",
  });
  const exact = options.balance;
  const visible = tradeAmountInputDisplay(exact).value;
  assert.equal(visible, "8662.5");
  assert.equal(
    tradeAmountFromInputChange(visible, { source: "prop" }),
    undefined,
  );
  assert.deepEqual(tradeAmountInputLimit(exact, options), { allowed: true });
  assert.equal(exact, options.balance);
});

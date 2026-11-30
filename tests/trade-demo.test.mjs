import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createDemoTradeQuote,
  DEMO_TRADE_BALANCES_BY_CHAIN,
  demoTradeConfiguredForToken,
  demoTradeQuoteProblem,
  settleDemoTrade,
  tradeAmountError,
  tradeBalancePercentage,
  tradeRequestKey,
} from "../lib/trade-demo.ts";

const request = {
  account: "0x1111111111111111111111111111111111111111",
  network: "assetchain",
  tokenId: "1",
  symbol: "DFK",
  direction: "buy",
  amount: "1.000000000000000001",
  balances: { payment: "10.000000000000000001", token: "50000" },
};

test("known sample chains have configured trade models while unscoped tokens do not", () => {
  assert.equal(demoTradeConfiguredForToken({ id: "1" }), true);
  assert.equal(
    demoTradeConfiguredForToken({ id: "demo-launch-1", chain: "assetchain" }),
    true,
  );
  assert.equal(demoTradeConfiguredForToken({ id: "1", chain: "bnb" }), true);
  assert.equal(
    demoTradeConfiguredForToken({ id: "bnb-honey-rover", chain: "bnb" }),
    true,
  );
  assert.equal(demoTradeConfiguredForToken({ id: "unknown" }), false);
});

test("trade percentages preserve fractional balances and floor exact token units", () => {
  assert.equal(
    tradeBalancePercentage("1.000000000000000001", 100),
    "1.000000000000000001",
  );
  assert.equal(tradeBalancePercentage("1.000000000000000001", 25), "0.25");
  assert.equal(tradeBalancePercentage("0.000000000000000001", 25), "0");
  assert.throws(() => tradeBalancePercentage("1", 101));
});

test("trade validation rejects zero, malformed and excess precision without rounding", () => {
  for (const value of [
    "0",
    "-1",
    "1e3",
    ".5",
    "1,000",
    "1.0000000000000000001",
  ])
    assert.ok(tradeAmountError(value, "10"));
  assert.equal(
    tradeAmountError("10.000000000000000001", "10.000000000000000001"),
    undefined,
  );
  assert.match(
    tradeAmountError("10.000000000000000002", "10.000000000000000001"),
    /exceeds/,
  );
});

test("buy quote and settlement retain all integer units and never mutate fixtures", () => {
  const quote = createDemoTradeQuote(request, 1000);
  assert.equal(Object.isFrozen(quote), true);
  assert.equal(Object.isFrozen(quote.balances), true);
  assert.equal(quote.fee, "0.010000000000000001");
  assert.equal(quote.receiveAmount, "990");
  assert.equal(quote.minimumReceived, "980.1");
  const after = settleDemoTrade(quote, request.balances);
  assert.deepEqual(after, { payment: "9", token: "50990" });
  assert.deepEqual(request.balances, {
    payment: "10.000000000000000001",
    token: "50000",
  });
  assert.throws(() => settleDemoTrade(quote, after), /inventory changed/);
});

test("sell quote uses sell token units and fees in receive currency", () => {
  const sell = {
    ...request,
    direction: "sell",
    amount: "1000.000000000000000001",
  };
  const quote = createDemoTradeQuote(sell, 1000);
  assert.equal(quote.receiveAmount, "0.99");
  assert.equal(quote.fee, "0.01");
  assert.equal(quote.feeSymbol, "xRWA");
  assert.deepEqual(settleDemoTrade(quote, sell.balances), {
    payment: "10.990000000000000001",
    token: "48999.999999999999999999",
  });
  assert.throws(
    () =>
      createDemoTradeQuote({ ...sell, amount: "0.000000000000000001" }, 1000),
    /too small/,
  );
});

test("a reviewed trade is bound to account, network, token, direction, amount and balances", () => {
  const quote = createDemoTradeQuote(request, 1000);
  for (const changed of [
    { ...request, account: "0x2222222222222222222222222222222222222222" },
    { ...request, tokenId: "2" },
    { ...request, network: "unsupported" },
    { ...request, symbol: "OTHER" },
    { ...request, direction: "sell" },
    { ...request, amount: "2" },
    { ...request, balances: { ...request.balances, token: "49999" } },
  ])
    assert.equal(demoTradeQuoteProblem(quote, changed, 1001), "context");
  assert.equal(demoTradeQuoteProblem(quote, request, 45_999), undefined);
  assert.equal(demoTradeQuoteProblem(quote, request, 46_000), "expired");
  assert.equal(
    demoTradeQuoteProblem({ ...quote, receiveAmount: "99999" }, request, 1001),
    "invalid",
  );
  assert.equal(
    demoTradeQuoteProblem({ ...quote, expiresAt: Infinity }, request, 1001),
    "invalid",
  );
});

test("explicit sample USD prices reconcile buys and sells through the shared xRWA conversion", () => {
  const priced = { ...request, amount: "1", priceUsd: "0.2" };
  const buy = createDemoTradeQuote(priced, 1000);
  assert.equal(buy.fee, "0.01");
  assert.equal(buy.receiveAmount, "1.2375");
  assert.equal(buy.minimumReceived, "1.225125");
  assert.equal(buy.paymentSymbol, "xRWA");
  assert.equal(demoTradeQuoteProblem(buy, priced, 1001), undefined);
  assert.equal(
    demoTradeQuoteProblem(buy, { ...priced, priceUsd: "0.21" }, 1001),
    "context",
  );
  const sell = createDemoTradeQuote(
    { ...priced, direction: "sell", amount: "10" },
    1000,
  );
  assert.equal(sell.fee, "0.08");
  assert.equal(sell.receiveAmount, "7.92");
  assert.deepEqual(settleDemoTrade(sell, priced.balances), {
    payment: "17.920000000000000001",
    token: "49990",
  });
});

test("BNB demo buys and sells use USDT amounts and exact one-dollar conversion", () => {
  const bnb = {
    ...request,
    network: "bnb",
    tokenId: "bnb-honey-rover",
    symbol: "HONEY",
    amount: "25",
    priceUsd: "0.00875",
    balances: {
      payment: DEMO_TRADE_BALANCES_BY_CHAIN.bnb.payment,
      token: "3500",
    },
  };
  const buy = createDemoTradeQuote(bnb, 1000);
  assert.equal(buy.receiveAmount, "2828.571428571428571428");
  assert.equal(buy.fee, "0.25");
  assert.equal(buy.paymentSymbol, "USDT");
  assert.equal(buy.feeSymbol, "USDT");
  assert.deepEqual(settleDemoTrade(buy, bnb.balances), {
    payment: "1225.420000000000000001",
    token: "6328.571428571428571428",
  });
  const sell = createDemoTradeQuote(
    { ...bnb, direction: "sell", amount: "1000" },
    1000,
  );
  assert.equal(sell.receiveAmount, "8.6625");
  assert.equal(sell.fee, "0.0875");
  assert.equal(sell.feeSymbol, "USDT");
  assert.deepEqual(settleDemoTrade(sell, bnb.balances), {
    payment: "1259.082500000000000001",
    token: "2500",
  });
  assert.equal(demoTradeQuoteProblem(buy, bnb, 1001), undefined);
  assert.equal(
    demoTradeQuoteProblem(buy, { ...bnb, network: "assetchain" }, 1001),
    "context",
  );
  for (const forged of [
    { ...buy, paymentSymbol: "xRWA" },
    { ...buy, feeSymbol: "xRWA" },
  ]) {
    assert.equal(demoTradeQuoteProblem(forged, bnb, 1001), "invalid");
    assert.throws(() => settleDemoTrade(forged, bnb.balances));
  }
  assert.throws(
    () => createDemoTradeQuote({ ...bnb, priceUsd: undefined }, 1000),
    /price/,
  );
});

test("tiny demo prices use exact integer conversion, with invalid/forged price context rejected", () => {
  const priced = { ...request, amount: "1", priceUsd: "0.0000000245" };
  const quote = createDemoTradeQuote(priced, 1000);
  assert.equal(quote.receiveAmount, "10102040.816326530612244897");
  assert.equal(quote.fee, "0.01");
  assert.equal(
    demoTradeQuoteProblem({ ...quote, priceUsd: "0.00000003" }, priced, 1001),
    "invalid",
  );
  for (const priceUsd of ["0", "-1", "1e-8", "0.0000000000000000001", "bad"]) {
    assert.throws(
      () => createDemoTradeQuote({ ...priced, priceUsd }, 1000),
      /price/,
    );
  }
});

test("low-price Max purchases reject output beyond the shared sample supply without capping", () => {
  const max = {
    ...request,
    tokenId: "3",
    symbol: "mCAT",
    amount: "1250.420000000000000001",
    priceUsd: "0.0000000245",
    balances: { payment: "1250.420000000000000001", token: "0" },
  };
  for (const network of ["assetchain", "bnb"]) {
    assert.throws(
      () => createDemoTradeQuote({ ...max, network }, 1000),
      /sample token supply/,
    );
  }
  assert.deepEqual(max.balances, {
    payment: "1250.420000000000000001",
    token: "0",
  });
});

test("priced buys enforce total supply including existing holdings at exact integer boundaries", () => {
  const boundary = {
    ...request,
    amount: "1",
    priceUsd: "0.25",
    balances: { ...request.balances, token: "999999999.01" },
  };
  for (const network of ["assetchain", "bnb"]) {
    const priced = {
      ...boundary,
      network,
      priceUsd: network === "bnb" ? "1" : "0.25",
    };
    const quote = createDemoTradeQuote(priced, 1000);
    assert.equal(quote.receiveAmount, "0.99");
    assert.equal(settleDemoTrade(quote, priced.balances).token, "1000000000");
    for (const token of ["999999999.010000000000000001", "1000000001"]) {
      assert.throws(
        () =>
          createDemoTradeQuote(
            { ...priced, balances: { ...priced.balances, token } },
            1000,
          ),
        /sample token supply/,
      );
    }
  }
  // The older unpriced fixture retains its independent illustrative rate.
  assert.equal(
    createDemoTradeQuote({ ...boundary, priceUsd: undefined }, 1000)
      .receiveAmount,
    "990",
  );
});

test("quote review and settlement reject forged supply-overflow inventory context", () => {
  const priced = {
    ...request,
    amount: "1",
    priceUsd: "0.25",
    balances: { ...request.balances, token: "999999999.01" },
  };
  const quote = createDemoTradeQuote(priced, 1000);
  const overflow = {
    ...priced,
    balances: { ...priced.balances, token: "999999999.010000000000000001" },
  };
  assert.equal(demoTradeQuoteProblem(quote, overflow, 1001), "context");
  const forged = {
    ...quote,
    ...overflow,
    requestKey: tradeRequestKey(overflow),
  };
  assert.equal(demoTradeQuoteProblem(forged, overflow, 1001), "invalid");
  assert.throws(() => settleDemoTrade(forged, overflow.balances));
});

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  convertDemoLaunchAmount,
  DEMO_LAUNCH_BALANCE,
  estimateDemoLaunch,
} from "../lib/launch-estimate-demo.ts";

test("Quick estimate preserves exact initial-buy, fee, and received units", () => {
  const estimate = estimateDemoLaunch({
    mode: "quick",
    liquidityAmount: "0.000000000000000001",
  });
  assert.equal(estimate.source, "demo");
  assert.equal(estimate.balance, DEMO_LAUNCH_BALANCE);
  assert.equal(estimate.purchaseCost, "0.000000000000000001");
  assert.equal(estimate.creationFee, "0");
  assert.equal(estimate.transactionFee, "0.000000000000000001");
  assert.equal(estimate.totalCost, "0.000000000000000002");
  assert.equal(estimate.tokenAmount, "0.0000000000004");
  assert.equal(estimate.affordable, true);
  assert.equal(estimate.shortfall, "0");
  assert.equal(Object.isFrozen(estimate), true);
  assert.equal(
    estimateDemoLaunch({ mode: "quick", liquidityAmount: "" }).tokenAmount,
    "0",
  );
});

test("Quick token quantity is an exact output with payment rounded up before its fee", () => {
  for (const [amount, purchase, fee, total] of [
    ["400000", "1", "0.01", "1.01"],
    ["1", "0.0000025", "0.000000025", "0.000002525"],
    [
      "0.000000000000000001",
      "0.000000000000000001",
      "0.000000000000000001",
      "0.000000000000000002",
    ],
    [
      "0.000000000000400001",
      "0.000000000000000002",
      "0.000000000000000001",
      "0.000000000000000003",
    ],
  ]) {
    const estimate = estimateDemoLaunch({
      mode: "quick",
      initialBuyUnit: "token",
      liquidityAmount: amount,
    });
    assert.equal(estimate.tokenAmount, amount);
    assert.equal(estimate.purchaseCost, purchase);
    assert.equal(estimate.transactionFee, fee);
    assert.equal(estimate.totalCost, total);
    assert.equal(estimate.creationFee, "0");
  }
  const input = { mode: "quick", liquidityAmount: "1" };
  assert.deepEqual(
    estimateDemoLaunch(input),
    estimateDemoLaunch({ ...input, initialBuyUnit: "payment" }),
  );
});

test("initial-buy conversion uses exact Asset demo units and never invents a BNB rate", () => {
  for (const [value, from, to, expected] of [
    ["1", "payment", "token", "400000"],
    ["400000", "token", "payment", "1"],
    ["1", "token", "payment", "0.0000025"],
    ["0.000000000000000001", "token", "payment", "0.000000000000000001"],
    ["0", "token", "payment", "0"],
    ["", "payment", "token", "0"],
  ]) {
    assert.equal(
      convertDemoLaunchAmount(value, from, to, "assetchain"),
      expected,
    );
    assert.equal(convertDemoLaunchAmount(value, from, to, "bnb"), undefined);
  }
  assert.equal(convertDemoLaunchAmount("01.0", "token", "token", "bnb"), "1");
  for (const value of ["-1", "1e3", "0.0000000000000000001"])
    assert.equal(
      convertDemoLaunchAmount(value, "token", "payment", "assetchain"),
      undefined,
    );
});

test("Structured allocation uses the chosen percent and exact cost consistently", () => {
  for (const [percentage, tokens, cost, fee, total] of [
    ["10", "100000000", "250", "2.5", "252.5"],
    ["20", "200000000", "500", "5", "505"],
    ["30", "300000000", "750", "7.5", "757.5"],
    ["40", "400000000", "1000", "10", "1010"],
    ["50", "500000000", "1250", "12.5", "1262.5"],
  ]) {
    const estimate = estimateDemoLaunch({ mode: "structured", percentage });
    assert.equal(estimate.tokenAmount, tokens);
    assert.equal(estimate.purchaseCost, cost);
    assert.equal(estimate.creationFee, "0");
    assert.equal(estimate.transactionFee, fee);
    assert.equal(estimate.totalCost, total);
    assert.equal(estimate.affordable, percentage !== "50");
  }
  assert.equal(
    estimateDemoLaunch({ mode: "structured", percentage: "50" }).shortfall,
    "12.079999999999999999",
  );
});

test("affordability includes the purchase-only transaction fee and rejects a one-unit shortfall", () => {
  const input = { mode: "quick", liquidityAmount: "0.000000000000000001" };
  assert.equal(
    estimateDemoLaunch(input, "0.000000000000000002").affordable,
    true,
  );
  const short = estimateDemoLaunch(input, "0.000000000000000001");
  assert.equal(short.affordable, false);
  assert.equal(short.shortfall, "0.000000000000000001");
  assert.equal(
    estimateDemoLaunch({ mode: "quick", liquidityAmount: "1250" }).affordable,
    false,
  );
});

test("creation without a purchase is free even with no payment balance", () => {
  for (const liquidityAmount of [undefined, "", "0", "0.000000000000000000"]) {
    for (const initialBuyUnit of ["payment", "token"]) {
      const estimate = estimateDemoLaunch(
        { mode: "quick", liquidityAmount, initialBuyUnit },
        "0",
      );
      assert.equal(estimate.creationFee, "0");
      assert.equal(estimate.purchaseCost, "0");
      assert.equal(estimate.transactionFee, "0");
      assert.equal(estimate.totalCost, "0");
      assert.equal(estimate.tokenAmount, "0");
      assert.equal(estimate.affordable, true);
    }
  }
});

test("purchase fees round up exact smallest units without introducing a minimum creation cost", () => {
  for (const [purchase, fee] of [
    ["0.000000000000000001", "0.000000000000000001"],
    ["0.000000000000000100", "0.000000000000000001"],
    ["0.000000000000000101", "0.000000000000000002"],
    ["1", "0.01"],
    [
      "9007199254740993.000000000000000001",
      "90071992547409.930000000000000001",
    ],
  ]) {
    const estimate = estimateDemoLaunch(
      { mode: "quick", liquidityAmount: purchase },
      "99999999999999999999",
    );
    assert.equal(estimate.creationFee, "0");
    assert.equal(estimate.transactionFee, fee);
  }
});

test("invalid amounts, unsupported allocation, and unknown balances are not estimated", () => {
  for (const liquidityAmount of [
    "-1",
    "1e3",
    "0.0000000000000000001",
    "not-a-number",
  ])
    assert.throws(() => estimateDemoLaunch({ mode: "quick", liquidityAmount }));
  assert.throws(() =>
    estimateDemoLaunch({ mode: "structured", percentage: "60" }),
  );
  assert.throws(() => estimateDemoLaunch({ mode: "quick" }, "unavailable"));
  assert.throws(() =>
    estimateDemoLaunch({
      mode: "quick",
      initialBuyUnit: "usd",
      liquidityAmount: "1",
    }),
  );
});

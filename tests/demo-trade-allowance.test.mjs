import assert from "node:assert/strict";
import { test } from "node:test";
import {
  consumeDemoTradeAllowance,
  DEMO_ALLOWANCE_LIMIT,
  demoTradeAllowanceAmount,
  demoTradeAllowanceKey,
  demoTradeApprovalLimit,
  demoTradeNeedsApproval,
  grantDemoTradeAllowance,
  parseDemoTradeAllowances,
  revokeDemoTradeAllowances,
} from "../lib/demo-trade-allowance.ts";
import { DEMO_WALLET_ACCOUNTS } from "../lib/demo-wallet-identities.ts";
import { createDemoTradeQuote, settleDemoTrade } from "../lib/trade-demo.ts";

const request = {
  account: DEMO_WALLET_ACCOUNTS.okx,
  network: "assetchain",
  tokenId: "1",
  symbol: "DFK",
  direction: "buy",
  amount: "1.000000000000000001",
  balances: { payment: "10.000000000000000003", token: "50000" },
};
const context = { source: "demo", wallet: "okx", request };

test("first approval grants a finite known-balance limit that subsequent trades reuse", () => {
  assert.equal(demoTradeNeedsApproval([], context), true);
  const approved = grantDemoTradeAllowance([], context);
  assert.equal(demoTradeApprovalLimit(request), "10.000000000000000003");
  assert.equal(
    demoTradeAllowanceAmount(approved, context),
    "10.000000000000000003",
  );
  assert.equal(demoTradeNeedsApproval(approved, context), false);
  const after = consumeDemoTradeAllowance(approved, context);
  assert.equal(
    demoTradeAllowanceAmount(after, context),
    "9.000000000000000002",
  );
  assert.equal(demoTradeNeedsApproval(after, context), false);
  assert.equal(
    demoTradeAllowanceAmount(approved, context),
    request.balances.payment,
  );
  assert.deepEqual(
    parseDemoTradeAllowances(JSON.parse(JSON.stringify(after))),
    after,
  );
});

test("confirmed exact spend consumes allowance while new balances alone cannot enlarge it", () => {
  const approved = grantDemoTradeAllowance([], context);
  const quote = createDemoTradeQuote(request, 1000);
  const balances = settleDemoTrade(quote, request.balances);
  const consumed = consumeDemoTradeAllowance(approved, context);
  const next = { ...context, request: { ...request, balances } };
  assert.equal(demoTradeNeedsApproval(consumed, next), false);
  const larger = {
    ...next,
    request: {
      ...next.request,
      amount: "9.000000000000000003",
      balances: { ...balances, payment: "20" },
    },
  };
  assert.equal(demoTradeNeedsApproval(consumed, larger), true);
  assert.equal(consumeDemoTradeAllowance(consumed, larger), undefined);
  assert.equal(
    demoTradeAllowanceAmount(consumed, context),
    "9.000000000000000002",
  );
});

test("wallet, address, chain, token spend asset and logical spender each isolate permission", () => {
  const approved = grantDemoTradeAllowance([], context);
  const otherWallet = {
    ...context,
    wallet: "metamask",
    request: { ...request, account: DEMO_WALLET_ACCOUNTS.metamask },
  };
  for (const changed of [
    otherWallet,
    { ...context, request: { ...request, network: "bnb" } },
    { ...context, request: { ...request, tokenId: "2" } },
    { ...context, request: { ...request, direction: "sell" } },
    { ...context, wallet: "brave" },
    { ...context, source: "wallet" },
    { ...context, source: "public" },
    {
      ...context,
      request: {
        ...request,
        account: "0x2222222222222222222222222222222222222222",
      },
    },
  ]) {
    assert.equal(demoTradeNeedsApproval(approved, changed), true);
    assert.equal(demoTradeAllowanceAmount(approved, changed), "0");
    assert.equal(consumeDemoTradeAllowance(approved, changed), undefined);
  }
  const second = grantDemoTradeAllowance(approved, otherWallet);
  assert.equal(demoTradeNeedsApproval(second, otherWallet), false);
  assert.equal(
    demoTradeAllowanceAmount(second, context),
    request.balances.payment,
  );
  const revoked = revokeDemoTradeAllowances(second, "okx");
  assert.equal(demoTradeNeedsApproval(revoked, context), true);
  assert.equal(demoTradeNeedsApproval(revoked, otherWallet), false);
  assert.match(demoTradeAllowanceKey(context), /demo:curve:assetchain:1/);
});

test("sell permission uses token units, is consumed, and a later larger holding needs approval", () => {
  const sell = {
    ...context,
    request: {
      ...request,
      direction: "sell",
      amount: "200",
      balances: { payment: "1", token: "300.000000000000000001" },
    },
  };
  const approved = grantDemoTradeAllowance([], sell);
  assert.equal(demoTradeApprovalLimit(sell.request), "300.000000000000000001");
  const consumed = consumeDemoTradeAllowance(approved, sell);
  assert.equal(
    demoTradeAllowanceAmount(consumed, sell),
    "100.000000000000000001",
  );
  const largerHolding = {
    ...sell,
    request: {
      ...sell.request,
      amount: "101",
      balances: { ...sell.request.balances, token: "500" },
    },
  };
  assert.equal(demoTradeNeedsApproval(consumed, largerHolding), true);
  assert.equal(demoTradeNeedsApproval([], sell), true);
});

test("invalid limits, unknown/native payment chains and malformed stored permissions fail closed", () => {
  for (const bad of [
    { ...context, request: { ...request, network: "native" } },
    { ...context, request: { ...request, amount: "11" } },
    { ...context, request: { ...request, amount: "0" } },
    {
      ...context,
      request: {
        ...request,
        balances: { ...request.balances, payment: "Infinity" },
      },
    },
  ])
    assert.equal(grantDemoTradeAllowance([], bad), undefined);
  const approved = grantDemoTradeAllowance([], context);
  for (const bad of [
    null,
    {},
    [null],
    [{ ...approved[0], remaining: "-1" }],
    [{ ...approved[0], remaining: "1e6" }],
    [{ ...approved[0], key: "[]" }],
    [
      {
        ...approved[0],
        key: approved[0].key.replace("demo:curve", "0xabcdef"),
      },
    ],
    [approved[0], approved[0]],
    Array.from({ length: DEMO_ALLOWANCE_LIMIT + 1 }, () => approved[0]),
  ])
    assert.deepEqual(parseDemoTradeAllowances(bad), []);
});

test("bounded demo approval storage keeps newest contexts without changing retained values", () => {
  let allowances = [];
  for (let i = 0; i <= DEMO_ALLOWANCE_LIMIT; i++) {
    allowances = grantDemoTradeAllowance(allowances, {
      ...context,
      request: { ...request, tokenId: String(i) },
    });
  }
  assert.equal(allowances.length, DEMO_ALLOWANCE_LIMIT);
  assert.equal(
    demoTradeAllowanceAmount(allowances, {
      ...context,
      request: { ...request, tokenId: "0" },
    }),
    "0",
  );
  assert.equal(
    demoTradeAllowanceAmount(allowances, context),
    request.balances.payment,
  );
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import {
  createMarketSnapshot,
  tickMarket,
} from "../features/demo/market-demo.ts";
import {
  bridgeAmountFromUnits,
  bridgeAmountToUnits,
} from "../lib/bridge-amount.ts";
import {
  demoMoonTalkAuthorHolding,
  moonTalkPolicy,
  qualifyMoonTalk,
} from "../lib/moon-talk-policy.ts";
import { DEMO_LAUNCHPAD_ACCOUNT } from "../lib/profile-portfolio-demo.ts";
import { tokenChainKey } from "../lib/token-chains.ts";
import { demoTokenDetails } from "../lib/token-detail-data.ts";
import {
  addDemoTokenComment,
  demoTokenComments,
} from "../lib/token-discussion-demo.ts";
import { applyDemoHolderTrade } from "../lib/token-holder-ledger.ts";
import {
  createTokenPositionSession,
  settleTokenPositionTrade,
} from "../lib/token-position-demo.ts";
import { tokenTradeContextKey } from "../lib/token-trade-bar.ts";
import { createDemoTradeQuote } from "../lib/trade-demo.ts";

// A source-approved fixture with an exact $1 current mark makes the boundary explicit.
const token = { ...Tokens[0], marketCap: 1_000_000_000 };
const context = {
  token,
  account: DEMO_LAUNCHPAD_ACCOUNT,
  source: "demo",
  authenticated: true,
  sessionKey: "sample:moontalk:1",
};
const holding = (quantity, target = context) => ({
  ...target,
  balanceEvidence: { contextKey: tokenTradeContextKey(target), quantity },
});
const now = Date.parse("2026-10-21T12:00:00Z");

test("first MoonTalk qualification uses exact current value, not rounded dollars or positive dust", () => {
  assert.equal(demoTokenDetails(token).priceUsdExact, "1");
  for (const quantity of [
    "0",
    "0.000000000000000001",
    "0.999999999999999999",
  ]) {
    const current = holding(quantity);
    assert.equal(moonTalkPolicy(current).canPost, false);
    assert.equal(moonTalkPolicy(current).reason, "insufficient");
    assert.equal(qualifyMoonTalk(current), undefined);
  }
  for (const quantity of ["1", "1.000000000000000001", "1000000000"]) {
    const policy = moonTalkPolicy(holding(quantity));
    assert.equal(policy.canPost, true);
    assert.equal(policy.valueUsd, quantity);
    assert.equal(policy.reason, "eligible");
  }
  const halfPrice = { ...context, token: { ...token, marketCap: 500_000_000 } };
  assert.equal(
    moonTalkPolicy(holding("1.999999999999999999", halfPrice)).canPost,
    false,
  );
  assert.equal(moonTalkPolicy(holding("2", halfPrice)).valueUsd, "1");
});

test("unknown, invalid, wrong-context and actual-wallet evidence cannot qualify", () => {
  for (const target of [
    { ...context, account: undefined },
    { ...context, account: "invalid" },
    { ...context, source: "public" },
  ])
    assert.equal(moonTalkPolicy(holding("2", target)).reason, "connect");
  assert.equal(
    moonTalkPolicy(holding("2", { ...context, authenticated: false })).reason,
    "verify",
  );
  assert.equal(
    moonTalkPolicy(holding("2", { ...context, source: "wallet" })).reason,
    "unknown",
  );
  assert.equal(moonTalkPolicy(context).reason, "unknown");
  for (const quantity of [
    "-1",
    "NaN",
    "Infinity",
    "1e6",
    "1.0000000000000000001",
    "1000000000.000000000000000001",
  ]) {
    assert.equal(moonTalkPolicy(holding(quantity)).reason, "unknown");
    assert.equal(qualifyMoonTalk(holding(quantity)), undefined);
  }
  for (const override of [
    { sessionKey: "sample:moontalk:2" },
    { sessionKey: "" },
    { token: { ...token, id: "unknown" } },
    { token: { ...token, chain: "bnb" } },
    { token: { ...token, symbol: "OTHER" } },
    { account: "0x1111111111111111111111111111111111111111" },
  ]) {
    const stale = { ...holding("2"), ...override };
    assert.equal(moonTalkPolicy(stale).canPost, false);
    assert.equal(qualifyMoonTalk(stale), undefined);
  }
  for (const marketCap of [0, -1, NaN, Infinity, Number.MAX_VALUE])
    assert.equal(
      qualifyMoonTalk(
        holding("2", { ...context, token: { ...token, marketCap } }),
      ),
      undefined,
    );
  const staleMark = {
    ...holding("1"),
    token: { ...token, marketCap: 500_000_000 },
  };
  assert.equal(moonTalkPolicy(staleMark).canPost, false);
  assert.equal(
    moonTalkPolicy({
      ...holding("0"),
      valueUsd: "1000",
      priceUsd: "1000",
      purchases: [{ amount: "1000" }],
    }).canPost,
    false,
  );
});

test("issued qualification keeps posting after partial/full sale while badges use only known current inventory", () => {
  const qualified = holding("1");
  const receipt = qualifyMoonTalk(qualified);
  assert.ok(Object.isFrozen(receipt));
  assert.equal(qualifyMoonTalk(qualified, receipt), receipt);
  const partial = moonTalkPolicy(holding("0.01"), receipt);
  assert.equal(partial.canPost, true);
  assert.equal(partial.isHolder, true);
  assert.equal(partial.positionClosed, false);
  assert.equal(partial.valueUsd, "0.01");
  const closed = moonTalkPolicy(holding("0"), receipt);
  assert.equal(closed.canPost, true);
  assert.equal(closed.qualified, true);
  assert.equal(closed.isHolder, false);
  assert.equal(closed.positionClosed, true);
  const unknown = moonTalkPolicy(context, receipt);
  assert.equal(unknown.canPost, true);
  assert.equal(unknown.quantity, undefined);
  assert.equal(unknown.positionClosed, false);
  const unknownMark = moonTalkPolicy(
    holding("1", { ...context, token: { ...token, marketCap: NaN } }),
    receipt,
  );
  assert.equal(unknownMark.canPost, true);
  assert.equal(unknownMark.quantity, "1");
  assert.equal(unknownMark.valueUsd, undefined);
  assert.equal(moonTalkPolicy(holding("0")).canPost, false);
});

test("qualification cannot be fabricated, serialized, or reused across source/account/token/chain/session", () => {
  const receipt = qualifyMoonTalk(holding("1"));
  for (const fake of [
    true,
    {},
    { ...receipt },
    JSON.parse(JSON.stringify(receipt)),
    { contextKey: tokenTradeContextKey(context) },
  ])
    assert.equal(moonTalkPolicy(holding("0"), fake).canPost, false);
  for (const override of [
    { sessionKey: "sample:moontalk:2" },
    { source: "wallet" },
    { source: "public" },
    { account: undefined },
    { account: "0x1111111111111111111111111111111111111111" },
    { token: { ...token, id: "2" } },
    { token: { ...token, chain: "bnb" } },
    { token: { ...token, symbol: "OTHER" } },
    { authenticated: false },
  ])
    assert.equal(
      moonTalkPolicy(holding("0", { ...context, ...override }), receipt)
        .canPost,
      false,
    );
  const upper = holding("0", {
    ...context,
    account: context.account.toUpperCase(),
  });
  assert.equal(moonTalkPolicy(upper, receipt).canPost, true);
});

test("post and reply mutations enforce qualification independently and accept the same receipt after closure", () => {
  const comments = demoTokenComments(token);
  const options = {
    ...holding("0"),
    comments,
    message: "Hello crew",
    now,
    serial: 0,
  };
  for (const parentId of [undefined, comments[0].id])
    assert.throws(
      () => addDemoTokenComment({ ...options, parentId }),
      /at least \$1/,
    );
  assert.throws(
    () => addDemoTokenComment({ ...options, balanceEvidence: undefined }),
    /could not be verified/,
  );
  const qualification = qualifyMoonTalk(holding("1"));
  const added = addDemoTokenComment({ ...options, qualification });
  assert.equal(added[0].message, "Hello crew");
  const replied = addDemoTokenComment({
    ...options,
    qualification,
    parentId: comments[0].id,
    serial: 1,
  });
  assert.equal(replied[0].parentId, comments[0].id);
  assert.throws(
    () => addDemoTokenComment({ ...options, qualification, sessionKey: "new" }),
    /could not be verified/,
  );
  assert.throws(
    () =>
      addDemoTokenComment({ ...options, qualification, authenticated: false }),
    /Verify/,
  );
  assert.throws(
    () => addDemoTokenComment({ ...options, qualification, source: "wallet" }),
    /Verify/,
  );
  assert.equal(comments.length, 3);
});

test("confirmed buy qualifies from current holdings and a complete sale retains only an issued receipt", () => {
  for (const selected of [
    Tokens.find((record) => record.id === "6"),
    Tokens.find((record) => record.id === "bnb-comet-crumb"),
  ]) {
    const target = { ...context, token: selected };
    const position = createTokenPositionSession({ ...target, tokens: Tokens });
    assert.equal(position.balances.token, "0");
    assert.equal(
      moonTalkPolicy(holding(position.balances.token, target)).canPost,
      false,
    );
    const buy = createDemoTradeQuote(
      {
        account: target.account,
        network: position.chain,
        tokenId: selected.id,
        symbol: selected.symbol,
        direction: "buy",
        amount: "10",
        balances: position.balances,
        priceUsd: demoTokenDetails(selected).priceUsdExact,
      },
      1000,
    );
    const bought = settleTokenPositionTrade(position, buy);
    const receipt = qualifyMoonTalk(holding(bought.balances.token, target));
    assert.ok(receipt);
    const sell = createDemoTradeQuote(
      {
        ...buy,
        direction: "sell",
        amount: bought.balances.token,
        balances: bought.balances,
      },
      2000,
    );
    const sold = settleTokenPositionTrade(bought, sell);
    assert.equal(sold.balances.token, "0");
    assert.equal(sold.settledKeys.length, 2);
    assert.equal(
      moonTalkPolicy(holding(sold.balances.token, target)).canPost,
      false,
    );
    assert.equal(
      moonTalkPolicy(holding(sold.balances.token, target), receipt)
        .positionClosed,
      true,
    );
    assert.equal(
      moonTalkPolicy(holding(sold.balances.token, target), receipt).canPost,
      true,
    );
  }
});

test("public author badges use current coherent wallet balances and never borrow private inventory or system reserves", () => {
  let market = createMarketSnapshot();
  for (let tick = 1; tick <= 4; tick++) market = tickMarket(market, now + tick);
  const event = market.activity.find((entry) => entry.kind === "trade");
  const current = market.tokens.find(
    (entry) =>
      entry.id === event.tokenId &&
      (entry.chain ?? "assetchain") === event.chain,
  );
  const key = tokenChainKey(current);
  const ledger = market.holderLedgers[key];
  const pool = market.pools[key];
  const wallet = ledger.nodes.find((row) => row.address === event.actorAddress);
  const result = demoMoonTalkAuthorHolding({
    token: current,
    address: wallet.address,
    pool,
    ledger,
  });
  assert.equal(result.quantity, wallet.quantity);
  const value =
    bridgeAmountToUnits(wallet.quantity, 18) *
    bridgeAmountToUnits(demoTokenDetails(current).priceUsdExact, 18);
  assert.equal(result.meetsMinimum, value >= 10n ** 36n);
  assert.equal(result.positionClosed, false);
  for (const address of [
    "0x1111111111111111111111111111111111111111",
    ledger.nodes.find((row) => row.role !== "wallet").address,
  ])
    assert.equal(
      demoMoonTalkAuthorHolding({ token: current, address, pool, ledger }),
      undefined,
    );
  assert.equal(
    demoMoonTalkAuthorHolding({
      token: current,
      address: wallet.address,
      pool,
      ledger: { ...ledger, coverage: { ...ledger.coverage, complete: false } },
    }),
    undefined,
  );
  assert.equal(
    demoMoonTalkAuthorHolding({
      token: {
        ...current,
        chain: current.chain === "bnb" ? "assetchain" : "bnb",
      },
      address: wallet.address,
      pool,
      ledger,
    }),
    undefined,
  );
});

test("Position closed for public authors requires a known funded wallet and a coherent zero current balance", () => {
  const market = createMarketSnapshot();
  const selected = market.tokens[0];
  const key = tokenChainKey(selected);
  const before = market.holderLedgers[key];
  const wallet = before.nodes.find(
    (row) => row.role === "wallet" && !row.creator,
  );
  // A complete holder transfer, distinct from pricing/execution: all exact wallet
  // units return to the system, preserving the public model's full1B supply.
  const pool = {
    ...market.pools[key],
    trades: 1,
    tokenReserveUnits: (
      BigInt(market.pools[key].tokenReserveUnits) +
      bridgeAmountToUnits(wallet.quantity, 18)
    ).toString(),
  };
  const ledger = applyDemoHolderTrade(before, {
    id: "complete-public-holder-exit",
    side: "sell",
    actorAddress: wallet.address,
    quantity: wallet.quantity,
    step: 25,
    createdAt: now,
    pool,
  });
  assert.equal(
    ledger.nodes.some((row) => row.address === wallet.address),
    false,
  );
  const closed = demoMoonTalkAuthorHolding({
    token: selected,
    address: wallet.address,
    pool,
    ledger,
  });
  assert.equal(closed.quantity, "0");
  assert.equal(closed.isHolder, false);
  assert.equal(closed.positionClosed, true);
  assert.equal(closed.meetsMinimum, false);
  assert.equal(
    bridgeAmountFromUnits(
      ledger.nodes.reduce(
        (sum, row) => sum + bridgeAmountToUnits(row.quantity, 18),
        0n,
      ),
      18,
    ),
    "1000000000",
  );
  assert.equal(
    demoMoonTalkAuthorHolding({
      token: selected,
      address: "0x1111111111111111111111111111111111111111",
      pool,
      ledger,
    }),
    undefined,
  );
});

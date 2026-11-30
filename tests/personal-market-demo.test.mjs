import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createMarketSnapshot,
  resetMarket,
  tickMarket,
} from "../features/demo/market-demo.ts";
import { marketPoolCap } from "../features/demo/market-economics-demo.ts";
import {
  personalPositionKey,
  settlePersonalMarketTrade,
} from "../features/demo/personal-market-demo.ts";
import { bridgeAmountToUnits } from "../lib/bridge-amount.ts";
import { poolPriceUsdExact } from "../lib/demo-pool-swap.ts";
import { DEMO_WALLET_ACCOUNTS } from "../lib/demo-wallet-identities.ts";
import { tokenChainKey } from "../lib/token-chains.ts";
import {
  createTokenPositionSession,
  tokenPositionDisplay,
} from "../lib/token-position-demo.ts";
import { createDemoTradeQuote } from "../lib/trade-demo.ts";

const now = 1_800_000_000_000;
const account = DEMO_WALLET_ACCOUNTS.okx;
function setup(tokenId = "bnb-biscuit-byte", owner = account) {
  const snapshot = createMarketSnapshot();
  const token = snapshot.tokens.find((record) => record.id === tokenId);
  const key = tokenChainKey(token);
  const quantity =
    snapshot.holderLedgers[key].nodes.find((row) => row.address === owner)
      ?.quantity ?? "0";
  const position = createTokenPositionSession({
    account: owner,
    source: "demo",
    token,
    tokens: snapshot.tokens,
    quantity,
  });
  return { snapshot, token, key, position };
}
function quote(state, direction = "buy", amount = "10", time = now) {
  return createDemoTradeQuote(
    {
      account: state.position.account,
      network: state.position.chain,
      tokenId: state.token.id,
      symbol: state.token.symbol,
      direction,
      amount,
      balances: state.position.balances,
      priceUsd: poolPriceUsdExact(state.snapshot.pools[state.key]),
      pool: state.snapshot.pools[state.key],
      marketGeneration: state.snapshot.generation,
    },
    time,
  );
}
function checkSupply(snapshot, key) {
  const ledger = snapshot.holderLedgers[key];
  assert.equal(
    ledger.nodes.reduce(
      (sum, row) => sum + bridgeAmountToUnits(row.quantity, 18),
      0n,
    ),
    1_000_000_000n * 10n ** 18n,
  );
  assert.equal(
    bridgeAmountToUnits(
      ledger.nodes.find((row) => row.role !== "wallet").quantity,
      18,
    ).toString(),
    snapshot.pools[key].tokenReserveUnits,
  );
}

test("personal buy and sell update one pool, exact inventory, cap, curve, P&L and timed history", () => {
  const state = setup();
  const reviewed = quote(state);
  const beforePrice = Number(
    poolPriceUsdExact(state.snapshot.pools[state.key]),
  );
  const bought = settlePersonalMarketTrade(
    state.snapshot,
    reviewed,
    state.position,
    "avatar",
    now + 1000,
  );
  assert.ok(bought.trade.priceUsd > beforePrice);
  assert.ok(
    bought.snapshot.tokens.find((row) => row.id === state.token.id).marketCap >
      state.token.marketCap,
  );
  assert.equal(bought.position.cashSpentUsd, "10");
  assert.ok(
    bought.snapshot.tokens.find((row) => row.id === state.token.id).bonded >
      state.token.bonded,
  );
  assert.equal(
    bought.snapshot.positions[personalPositionKey(account, state.key)],
    bought.position,
  );
  assert.equal(
    bought.snapshot.holderLedgers[state.key].nodes.find(
      (row) => row.address === account,
    ).quantity,
    bought.position.balances.token,
  );
  assert.notEqual(
    tokenPositionDisplay(bought.position, String(bought.trade.priceUsd)).pnl,
    "$0.00",
  );
  const sellState = {
    ...state,
    snapshot: bought.snapshot,
    position: bought.position,
  };
  const sell = quote(sellState, "sell", reviewed.receiveAmount, now + 2000);
  const sold = settlePersonalMarketTrade(
    bought.snapshot,
    sell,
    bought.position,
    "avatar",
    now + 3000,
  );
  assert.ok(sold.trade.priceUsd < bought.trade.priceUsd);
  assert.deepEqual(
    sold.snapshot.personalTrades.map((trade) => trade.side),
    ["buy", "sell"],
  );
  assert.equal(sold.snapshot.personalTrades[1].createdAt, now + 3000);
  assert.equal(
    sold.snapshot.observations[state.key].at(-1).priceUsd,
    sold.trade.priceUsd,
  );
  assert.equal(sold.snapshot.activity[0].side, "sell");
  assert.equal(state.snapshot.personalTrades.length, 0);
  checkSupply(bought.snapshot, state.key);
  checkSupply(sold.snapshot, state.key);
});

test("tiny initial prices match their visible cap and retain sub-cent execution precision", () => {
  const state = setup("6");
  assert.ok(
    Math.abs(
      marketPoolCap(state.snapshot.pools[state.key]) - state.token.marketCap,
    ) < 0.02,
  );
  const reviewed = quote(state, "buy", "0.00000001");
  const result = settlePersonalMarketTrade(
    state.snapshot,
    reviewed,
    state.position,
    "avatar",
    now + 1000,
  );
  assert.ok(
    result.trade.priceUsd >
      Number(poolPriceUsdExact(state.snapshot.pools[state.key])),
  );
  checkSupply(result.snapshot, state.key);
});

test("failed, expired, duplicate and inventory-mismatched execution has no partial market effects", () => {
  const state = setup();
  const reviewed = quote(state);
  const serialized = JSON.stringify(state.snapshot);
  assert.throws(() =>
    settlePersonalMarketTrade(
      state.snapshot,
      reviewed,
      state.position,
      "avatar",
      now + 45_001,
    ),
  );
  assert.throws(() =>
    settlePersonalMarketTrade(
      state.snapshot,
      { ...reviewed, receiveAmount: "1" },
      state.position,
      "avatar",
      now + 1000,
    ),
  );
  assert.throws(() =>
    settlePersonalMarketTrade(
      state.snapshot,
      reviewed,
      {
        ...state.position,
        balances: { ...state.position.balances, token: "0" },
      },
      "avatar",
      now + 1000,
    ),
  );
  assert.equal(JSON.stringify(state.snapshot), serialized);
  assert.throws(
    () =>
      settlePersonalMarketTrade(
        resetMarket(state.snapshot),
        reviewed,
        state.position,
        "avatar",
        now + 1000,
      ),
    /context changed/,
  );
  const result = settlePersonalMarketTrade(
    state.snapshot,
    reviewed,
    state.position,
    "avatar",
    now + 1000,
  );
  assert.throws(() =>
    settlePersonalMarketTrade(
      result.snapshot,
      reviewed,
      result.position,
      "avatar",
      now + 2000,
    ),
  );
});

test("latest reserves execute within minimum output and reject adverse movement without stopping updates", () => {
  const state = setup();
  const reviewed = quote(state);
  const otherState = setup(state.token.id, DEMO_WALLET_ACCOUNTS.metamask);
  const small = settlePersonalMarketTrade(
    state.snapshot,
    quote(otherState, "buy", "0.01"),
    otherState.position,
    "avatar",
    now + 100,
  );
  const filled = settlePersonalMarketTrade(
    small.snapshot,
    reviewed,
    state.position,
    "avatar",
    now + 200,
  );
  assert.notEqual(filled.quote.receiveAmount, reviewed.receiveAmount);
  assert.ok(
    bridgeAmountToUnits(filled.quote.receiveAmount, 18) >=
      bridgeAmountToUnits(reviewed.minimumReceived, 18),
  );
  const large = settlePersonalMarketTrade(
    state.snapshot,
    quote(otherState, "buy", "1000"),
    otherState.position,
    "avatar",
    now + 100,
  );
  assert.throws(
    () =>
      settlePersonalMarketTrade(
        large.snapshot,
        reviewed,
        state.position,
        "avatar",
        now + 200,
      ),
    /minimum received/,
  );
});

test("automatic activity retains exact personal reserves and never spends a sample wallet's tokens", () => {
  const state = setup();
  let result = settlePersonalMarketTrade(
    state.snapshot,
    quote(state),
    state.position,
    "avatar",
    now + 1000,
  ).snapshot;
  const held = result.holderLedgers[state.key].nodes.find(
    (row) => row.address === account,
  ).quantity;
  for (let index = 0; index < 30; index++)
    result = tickMarket(result, now + 2000 + index * 1500);
  assert.equal(
    result.holderLedgers[state.key].nodes.find((row) => row.address === account)
      .quantity,
    held,
  );
  assert.equal(result.personalTrades.length, 1);
  assert.ok(result.observations[state.key].at(-1).createdAt > now + 1000);
  checkSupply(result, state.key);
});

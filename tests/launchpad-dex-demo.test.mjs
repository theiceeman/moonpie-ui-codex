import assert from "node:assert/strict";
import { test } from "node:test";
import { personalPositionKey } from "../features/demo/personal-market-demo.ts";
import { bridgeAmountToUnits } from "../lib/bridge-amount.ts";
import { poolPriceUsdExact } from "../lib/demo-pool-swap.ts";
import { DEMO_WALLET_ACCOUNTS } from "../lib/demo-wallet-identities.ts";
import {
  appendLaunchpadBondingTrade,
  curveCompletionAmount,
  LAUNCHPAD_BONDING_DEMO_TOKEN_KEY as key,
  parseLaunchpadBondingDemo,
  prepareLaunchpadBondingDemo,
} from "../lib/launchpad-dex-demo.ts";
import { createTokenPositionSession } from "../lib/token-position-demo.ts";
import { createDemoTradeQuote } from "../lib/trade-demo.ts";

const now = 1_800_000_000_000;
const account = DEMO_WALLET_ACCOUNTS.okx;
function order(current, amount, time, owner = account, direction = "buy") {
  const { snapshot } = current;
  const token = snapshot.tokens.find((row) => row.id === "1");
  const position =
    snapshot.positions[personalPositionKey(owner, key)] ??
    createTokenPositionSession({
      account: owner,
      source: "demo",
      token,
      tokens: snapshot.tokens,
      quantity:
        snapshot.holderLedgers[key].nodes.find((row) => row.address === owner)
          ?.quantity ?? "0",
    });
  return createDemoTradeQuote(
    {
      account: owner,
      network: "assetchain",
      tokenId: "1",
      symbol: "DFK",
      direction,
      amount,
      balances: position.balances,
      priceUsd: poolPriceUsdExact(snapshot.pools[key]),
      pool: snapshot.pools[key],
      marketGeneration: snapshot.generation,
    },
    time,
  );
}

test("bonding demo uses real existing curve fills and only migrates after funding completes", () => {
  const staged = prepareLaunchpadBondingDemo(account, now, 1);
  assert.equal(
    staged.snapshot.tokens.find((row) => row.id === "1").bonded,
    99.5,
  );
  assert.equal(staged.migration, undefined);
  const bought = appendLaunchpadBondingTrade(
    staged,
    order(staged, "500", now + 1),
  );
  assert.equal(bought.migration, undefined);
  const pool = bought.snapshot.pools[key];
  assert.equal(pool.completed, false);
  const amount = curveCompletionAmount(pool);
  assert.ok(amount);
  const bonded = appendLaunchpadBondingTrade(
    bought,
    order(bought, amount, now + 2),
  );
  assert.equal(bonded.snapshot.pools[key].completed, true);
  assert.equal(
    bonded.snapshot.tokens.find((row) => row.id === "1").bonded,
    100,
  );
  assert.equal(bonded.migration.swapTokenId, "assetchain:dfk");
  assert.equal(bonded.migration.completedAt, now + 2);
  assert.equal(
    bonded.migration.accountBalances[account].payment,
    bonded.snapshot.positions[personalPositionKey(account, key)].balances
      .payment,
  );
  assert.equal(bonded.migration.paymentPriceUsd, "0.25");
  assert.equal(curveCompletionAmount(bonded.snapshot.pools[key]), undefined);
  assert.throws(() =>
    appendLaunchpadBondingTrade(bonded, order(bonded, "1", now + 3)),
  );
});

test("saved bonding journals replay exact pools, owner quantities and one stable migration identity", () => {
  const staged = prepareLaunchpadBondingDemo(account, now, 8);
  const bonded = appendLaunchpadBondingTrade(
    staged,
    order(staged, curveCompletionAmount(staged.snapshot.pools[key]), now + 10),
  );
  const restored = parseLaunchpadBondingDemo(JSON.stringify(bonded.journal));
  assert.ok(restored);
  assert.deepEqual(restored.migration, bonded.migration);
  assert.deepEqual(restored.snapshot.pools[key], bonded.snapshot.pools[key]);
  assert.deepEqual(restored.snapshot.positions, bonded.snapshot.positions);
  assert.equal(
    bridgeAmountToUnits(restored.migration.tokenReserve, 18).toString(),
    restored.snapshot.pools[key].tokenReserveUnits,
  );
  assert.ok(Object.isFrozen(restored.migration.accountBalances));
});

test("untrusted bonding journals reject malformed, real-account and impossible orders", () => {
  const staged = prepareLaunchpadBondingDemo(account, now, 2);
  const raw = staged.journal;
  for (const changed of [
    { ...raw, source: "live" },
    { ...raw, generation: -1 },
    { ...raw, account: `0x${"8".repeat(40)}` },
    { ...raw, id: "arbitrary" },
    {
      ...raw,
      orders: [
        {
          account,
          direction: "buy",
          amount: "999999999999",
          createdAt: now + 1,
        },
      ],
    },
    {
      ...raw,
      orders: [{ account, direction: "buy", amount: "1", createdAt: now }],
    },
    {
      ...raw,
      orders: [
        {
          account,
          direction: "buy",
          amount: "0.0000000000000000001",
          createdAt: now + 1,
        },
      ],
    },
  ])
    assert.equal(parseLaunchpadBondingDemo(JSON.stringify(changed)), undefined);
  assert.equal(parseLaunchpadBondingDemo("not json"), undefined);
  assert.throws(() =>
    prepareLaunchpadBondingDemo(`0x${"8".repeat(40)}`, now, 1),
  );
});

test("independent fictional wallets retain independent purchase quantities across handoff", () => {
  const staged = prepareLaunchpadBondingDemo(account, now, 3);
  const other = DEMO_WALLET_ACCOUNTS.metamask;
  const bought = appendLaunchpadBondingTrade(
    staged,
    order(staged, "100", now + 1, other),
  );
  const bonded = appendLaunchpadBondingTrade(
    bought,
    order(bought, curveCompletionAmount(bought.snapshot.pools[key]), now + 2),
  );
  assert.equal(bonded.journal.account, account);
  assert.ok(bonded.migration.accountBalances[other]);
  assert.ok(bonded.migration.accountBalances[account]);
  assert.notEqual(
    bonded.migration.accountBalances[other].token,
    bonded.migration.accountBalances[account].token,
  );
});

test("bonding handoff rejects altered review contents, repeated orders and expired confirmations", () => {
  const staged = prepareLaunchpadBondingDemo(account, now, 4);
  const quote = order(staged, "100", now + 1);
  assert.throws(() =>
    appendLaunchpadBondingTrade(staged, {
      ...quote,
      receiveAmount: "999999999",
    }),
  );
  assert.throws(() =>
    appendLaunchpadBondingTrade(staged, quote, quote.expiresAt),
  );
  const bought = appendLaunchpadBondingTrade(staged, quote, now + 2);
  assert.throws(() => appendLaunchpadBondingTrade(bought, quote));
  const final = order(
    bought,
    curveCompletionAmount(bought.snapshot.pools[key]),
    now + 3,
  );
  const bonded = appendLaunchpadBondingTrade(bought, final, now + 4);
  assert.equal(bonded.migration.completedAt, now + 4);
  assert.equal(
    parseLaunchpadBondingDemo(JSON.stringify(bonded.journal)).migration
      .completedAt,
    now + 4,
  );
});

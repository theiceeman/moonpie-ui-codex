import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import {
  addMarketToken,
  createMarketSnapshot,
  tickMarket,
} from "../features/demo/market-demo.ts";
import {
  MARKET_SUPPLY_UNITS,
  tradeMarketPool,
} from "../features/demo/market-economics-demo.ts";
import {
  bridgeAmountFromUnits,
  bridgeAmountToUnits,
} from "../lib/bridge-amount.ts";
import { DEMO_TOKEN_SEEDS } from "../lib/demo-token-seeds.ts";
import { DEMO_LAUNCHPAD_ACCOUNT } from "../lib/profile-portfolio-demo.ts";
import { tokenChainKey } from "../lib/token-chains.ts";
import {
  applyDemoHolderTrade,
  DEMO_HOLDER_CREATOR_SEED_SLOT,
  DEMO_HOLDER_WALLET_COUNT,
  demoHolderBuyerAddress,
  demoHolderSeller,
  demoTokenActorAddress,
  getDemoHolderGraph,
  MAX_OBSERVED_HOLDER_TRANSFERS,
} from "../lib/token-holder-ledger.ts";

const now = Date.parse("2026-10-21T12:00:00.000Z");
const units = (quantity) => bridgeAmountToUnits(quantity, 18);
const total = (ledger) =>
  ledger.nodes.reduce((sum, node) => sum + units(node.quantity), 0n);

test("complete fictional seeds replay explicit transfers to every holder without losing a unit", () => {
  const state = createMarketSnapshot();
  for (const token of state.tokens) {
    const key = tokenChainKey(token);
    const ledger = state.holderLedgers[key];
    assert.equal(ledger.source, "demo");
    const wallets = DEMO_HOLDER_WALLET_COUNT + (DEMO_TOKEN_SEEDS[key] ? 3 : 0);
    assert.equal(ledger.nodes.length, wallets + 1);
    assert.equal(ledger.totalWalletCount, wallets);
    assert.equal(total(ledger), MARKET_SUPPLY_UNITS);
    assert.deepEqual(ledger.coverage, {
      knownWalletCount: wallets,
      totalWalletCount: wallets,
      knownSupplyPercent: 100,
      complete: true,
    });
    const system = ledger.nodes.find((row) => row.role !== "wallet");
    assert.equal(
      units(system.quantity).toString(),
      state.pools[key].tokenReserveUnits,
    );
    assert.equal(system.role, token.bonded === 100 ? "pool" : "curve");
    const balances = new Map([[system.address, MARKET_SUPPLY_UNITS]]);
    for (const transfer of ledger.transfers) {
      assert.equal(transfer.provenance, "seeded");
      assert.equal(transfer.createdAt, undefined);
      const amount = units(transfer.quantity);
      assert.ok(balances.get(transfer.from) >= amount);
      balances.set(transfer.from, balances.get(transfer.from) - amount);
      balances.set(transfer.to, (balances.get(transfer.to) ?? 0n) + amount);
    }
    for (const row of ledger.nodes)
      assert.equal(balances.get(row.address), units(row.quantity));
    assert.equal(balances.size, ledger.nodes.length);
    assert.deepEqual(getDemoHolderGraph(token), ledger);
    assert.ok(
      Object.isFrozen(ledger) &&
        Object.isFrozen(ledger.nodes) &&
        Object.isFrozen(ledger.transfers[0]),
    );
  }
});

test("newborns have only the unsold curve and no fictional pre-arrival wallet relationships", () => {
  for (const chain of ["assetchain", "bnb"]) {
    const state = addMarketToken(createMarketSnapshot(), now, chain);
    const token = state.tokens[0];
    const ledger = state.holderLedgers[tokenChainKey(token)];
    assert.equal(ledger.nodes.length, 1);
    assert.equal(ledger.nodes[0].role, "curve");
    assert.equal(units(ledger.nodes[0].quantity), MARKET_SUPPLY_UNITS);
    assert.equal(ledger.totalWalletCount, 0);
    assert.deepEqual(ledger.transfers, []);
    assert.equal(ledger.transferCoverage.seeded, false);
    assert.ok(ledger.nodes.every((node) => node.creator === undefined));
  }
});

test("canonical fixture creators replace one named illustrative seed slot without adding a holding or supply", () => {
  const state = createMarketSnapshot();
  let identified = 0;
  for (const token of state.tokens) {
    const key = tokenChainKey(token);
    const ledger = state.holderLedgers[key];
    const creators = ledger.nodes.filter((row) => row.creator);
    const validOwner = /^0x[\da-f]{40}$/i.test(token.owner);
    assert.equal(creators.length, validOwner ? 1 : 0);
    assert.equal(
      ledger.totalWalletCount,
      DEMO_HOLDER_WALLET_COUNT + (DEMO_TOKEN_SEEDS[key] ? 3 : 0),
    );
    assert.equal(total(ledger), MARKET_SUPPLY_UNITS);
    const replacedActor = demoTokenActorAddress(
      key,
      DEMO_HOLDER_CREATOR_SEED_SLOT,
    );
    if (!validOwner) {
      assert.ok(ledger.nodes.some((row) => row.address === replacedActor));
      continue;
    }
    identified++;
    const creator = creators[0];
    assert.equal(creator.address, token.owner.toLowerCase());
    assert.equal(creator.role, "wallet");
    assert.equal(creator.creator, true);
    assert.notEqual(creator.address, DEMO_LAUNCHPAD_ACCOUNT);
    const distributed =
      MARKET_SUPPLY_UNITS - BigInt(state.pools[key].tokenReserveUnits);
    // Slot80 has weight1 of3240 and receives no rounding dust; other weights stay intact.
    assert.equal(units(creator.quantity), distributed / 3240n);
    assert.equal(
      ledger.nodes.some((row) => row.address === replacedActor),
      false,
    );
    assert.equal(
      ledger.transfers.some(
        (row) => row.from === replacedActor || row.to === replacedActor,
      ),
      false,
    );
    const movement = ledger.transfers.find((row) => row.to === creator.address);
    assert.equal(movement.kind, "transfer");
    assert.equal(movement.provenance, "seeded");
    assert.equal(movement.quantity, creator.quantity);
    assert.equal(movement.createdAt, undefined);
  }
  assert.ok(identified > 0);
});

test("creator identity cannot be forged from caller owner strings, metadata or obsolete seed addresses", () => {
  const state = createMarketSnapshot();
  for (const chain of ["assetchain", "bnb"]) {
    const token = state.tokens.find(
      (candidate) =>
        tokenChainKey(candidate).startsWith(`${chain}:`) &&
        /^0x[\da-f]{40}$/i.test(candidate.owner),
    );
    const key = tokenChainKey(token);
    const ledger = state.holderLedgers[key];
    const creator = ledger.nodes.find((row) => row.creator);
    const callerOverride = getDemoHolderGraph({
      ...token,
      owner: DEMO_LAUNCHPAD_ACCOUNT,
    });
    assert.equal(
      callerOverride.nodes.find((row) => row.creator).address,
      token.owner.toLowerCase(),
    );
    for (const replacement of [
      { ...creator, creator: undefined },
      { ...creator, address: DEMO_LAUNCHPAD_ACCOUNT },
      {
        ...creator,
        address: demoTokenActorAddress(key, DEMO_HOLDER_CREATOR_SEED_SLOT),
      },
    ]) {
      const forged = {
        ...ledger,
        nodes: ledger.nodes.map((row) => (row === creator ? replacement : row)),
      };
      assert.equal(
        getDemoHolderGraph(token, state.pools[key], forged),
        undefined,
      );
    }
    const forged = {
      ...ledger,
      nodes: ledger.nodes.map((row) =>
        row.role === "wallet" && !row.creator ? { ...row, creator: true } : row,
      ),
    };
    assert.equal(
      getDemoHolderGraph(token, state.pools[key], forged),
      undefined,
    );
    const buyers = new Set(
      Array.from({ length: 160 }, (_, index) =>
        demoHolderBuyerAddress(ledger, index),
      ),
    );
    assert.equal(buyers.size, DEMO_HOLDER_WALLET_COUNT - 1);
    assert.equal(buyers.has(creator.address), false);
    assert.equal(buyers.has(DEMO_LAUNCHPAD_ACCOUNT), false);
    assert.equal(
      buyers.has(demoTokenActorAddress(key, DEMO_HOLDER_CREATOR_SEED_SLOT)),
      false,
    );
    assert.notEqual(
      demoHolderSeller(ledger, token.owner).address,
      creator.address,
    );
    const trade = {
      id: "excluded-creator",
      side: "buy",
      quantity: "1",
      step: 25,
      createdAt: now,
      pool: { ...state.pools[key], trades: 1 },
    };
    for (const actorAddress of [
      creator.address,
      demoTokenActorAddress(key, DEMO_HOLDER_CREATOR_SEED_SLOT),
    ])
      assert.throws(
        () => applyDemoHolderTrade(ledger, { ...trade, actorAddress }),
        /context/,
      );
  }
});

test("observed market trades atomically move the same exact units through the funded public actor", () => {
  let state = addMarketToken(createMarketSnapshot(), now);
  for (let tick = 1; tick <= 80; tick++) {
    const before = state;
    state = tickMarket(state, now + tick);
    for (const event of state.activity.filter(
      (event) => event.kind === "trade" && event.createdAt === now + tick,
    )) {
      const key = tokenChainKey({ id: event.tokenId, chain: event.chain });
      const old = before.holderLedgers[key];
      const ledger = state.holderLedgers[key];
      const movement = ledger.transfers.at(-1);
      const system = ledger.nodes.find((row) => row.role !== "wallet");
      const oldActor = old.nodes.find(
        (row) => row.address === event.actorAddress,
      );
      const actor = ledger.nodes.find(
        (row) => row.address === event.actorAddress,
      );
      assert.equal(total(ledger), MARKET_SUPPLY_UNITS);
      assert.equal(
        units(system.quantity).toString(),
        state.pools[key].tokenReserveUnits,
      );
      assert.equal(movement.id, `${event.id}:transfer`);
      assert.equal(movement.provenance, "observed");
      assert.equal(movement.quantity, event.amount);
      assert.equal(movement.kind, event.side);
      assert.equal(movement.createdAt, event.createdAt);
      assert.equal(movement.step, 24 + tick);
      const signed =
        event.side === "buy" ? units(event.amount) : -units(event.amount);
      assert.equal(
        units(actor?.quantity ?? "0") - units(oldActor?.quantity ?? "0"),
        signed,
      );
      if (event.side === "sell")
        assert.ok(units(oldActor.quantity) >= units(event.amount));
      assert.equal(
        movement.from,
        event.side === "buy" ? system.address : event.actorAddress,
      );
      assert.equal(
        movement.to,
        event.side === "buy" ? event.actorAddress : system.address,
      );
      assert.equal(ledger.revision, old.revision + 1);
      assert.notEqual(event.actorAddress, DEMO_LAUNCHPAD_ACCOUNT);
      const oldCreator = old.nodes.find((row) => row.creator);
      if (oldCreator) {
        assert.notEqual(event.actorAddress, oldCreator.address);
        assert.deepEqual(
          ledger.nodes.find((row) => row.creator),
          oldCreator,
        );
      }
    }
    assert.ok(
      Object.keys(state.holderLedgers).every((key) => state.pools[key]),
    );
  }
});

test("holder adapters reject cross-token, forged coverage and missing observed ledgers", () => {
  const initial = createMarketSnapshot();
  const token = Tokens[0];
  const key = tokenChainKey(token);
  const ledger = initial.holderLedgers[key];
  assert.equal(
    getDemoHolderGraph({ ...token, id: "unknown" }, initial.pools[key], ledger),
    undefined,
  );
  assert.equal(getDemoHolderGraph(Tokens[1], undefined, ledger), undefined);
  for (const forged of [
    { ...ledger, source: "onchain" },
    { ...ledger, coverage: { ...ledger.coverage, knownSupplyPercent: 37 } },
    {
      ...ledger,
      nodes: [{ ...ledger.nodes[0], percentage: 99 }, ...ledger.nodes.slice(1)],
    },
  ])
    assert.equal(
      getDemoHolderGraph(token, initial.pools[key], forged),
      undefined,
    );
  const next = tickMarket(initial, now);
  const changed = next.tokens.find(
    (candidate) => next.pools[tokenChainKey(candidate)].trades > 0,
  );
  assert.equal(
    getDemoHolderGraph(changed, next.pools[tokenChainKey(changed)]),
    undefined,
  );
});

test("overdrawn public or sample-wallet sellers cannot mutate the holder ledger", () => {
  const initial = createMarketSnapshot();
  const token = Tokens[0];
  const key = tokenChainKey(token);
  const ledger = initial.holderLedgers[key];
  const before = structuredClone(ledger);
  const wallet = ledger.nodes.find((row) => row.role === "wallet");
  const trade = {
    id: "invalid",
    side: "sell",
    actorAddress: wallet.address,
    quantity: bridgeAmountFromUnits(units(wallet.quantity) + 1n, 18),
    step: 25,
    createdAt: now,
    pool: { ...initial.pools[key], trades: 1 },
  };
  assert.throws(() => applyDemoHolderTrade(ledger, trade), /more tokens/);
  assert.throws(
    () =>
      applyDemoHolderTrade(ledger, {
        ...trade,
        actorAddress: DEMO_LAUNCHPAD_ACCOUNT,
      }),
    /more tokens/,
  );
  assert.deepEqual(ledger, before);
});

test("retained transfer evidence is bounded while complete supply and lifetime counts remain accurate", () => {
  const token = Tokens[0];
  const key = tokenChainKey(token);
  const initial = createMarketSnapshot();
  let pool = initial.pools[key];
  let ledger = initial.holderLedgers[key];
  for (let index = 0; index < 300; index++) {
    const seller = demoHolderSeller(ledger, token.owner);
    const trade = tradeMarketPool(
      pool,
      key,
      "assetchain",
      units(seller?.quantity ?? "0"),
    );
    const actor =
      trade.side === "sell"
        ? seller.address
        : demoTokenActorAddress(key, 1 + (index % 80));
    ledger = applyDemoHolderTrade(ledger, {
      id: `observed:${index}`,
      side: trade.side,
      actorAddress: actor,
      quantity: trade.amount,
      step: index + 25,
      createdAt: now + index,
      pool: trade.pool,
    });
    pool = trade.pool;
    assert.equal(total(ledger), MARKET_SUPPLY_UNITS);
  }
  assert.equal(ledger.revision, 300);
  assert.equal(
    ledger.transfers.filter((row) => row.provenance === "seeded").length,
    DEMO_HOLDER_WALLET_COUNT + (DEMO_TOKEN_SEEDS[key] ? 3 : 0),
  );
  assert.equal(
    ledger.transferCoverage.retainedObservedCount,
    MAX_OBSERVED_HOLDER_TRANSFERS,
  );
  assert.equal(ledger.transferCoverage.observedCount, 300);
  assert.equal(ledger.transferCoverage.complete, false);
  assert.equal(ledger.transferCoverage.observedFromStep, 69);
  assert.equal(ledger.transferCoverage.observedThroughStep, 324);
});

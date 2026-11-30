import assert from "node:assert/strict";
import { test } from "node:test";
import { marketViewForExecution } from "../features/demo/market-execution-boundary.ts";

function simulation() {
  const calls = [];
  const mutate = () => calls.push("mutated");
  return {
    calls,
    state: {
      tokens: [{ id: "fixture" }],
      activity: [{ id: "fixture-trade" }],
      personalTrades: [{ id: "fixture-fill" }],
      pools: { fixture: { liquidity: "1000" } },
      holderLedgers: { fixture: {} },
      positions: { account: { payment: "100" } },
      observations: { fixture: [{ price: "1" }] },
      running: true,
      speed: "normal",
      revision: 12,
      generation: 8,
      bondingDemo: true,
      setRunning: mutate,
      setSpeed: mutate,
      step: mutate,
      addToken: mutate,
      reset: mutate,
      prepareBondingDemo: mutate,
      settlePersonal: mutate,
    },
  };
}

test("Testnet and Mainnet never expose simulated market, portfolio or chart records", () => {
  const { state } = simulation();
  for (const mode of ["testnet", "mainnet"]) {
    const view = marketViewForExecution(mode, state);
    for (const field of ["tokens", "activity", "personalTrades"])
      assert.deepEqual(view[field], []);
    for (const field of ["pools", "holderLedgers", "positions", "observations"])
      assert.deepEqual(view[field], {});
    assert.equal(view.running, false);
    assert.equal(view.bondingDemo, false);
    assert.equal(Object.isFrozen(view.tokens), true);
  }
});

test("Real-mode market controls cannot mutate or settle the retained Demo scenario", () => {
  const { state, calls } = simulation();
  const view = marketViewForExecution("testnet", state);
  view.setRunning(true);
  view.setSpeed("fast");
  view.step();
  view.addToken();
  view.reset();
  assert.equal(view.prepareBondingDemo("0x123"), false);
  assert.throws(
    () => view.settlePersonal({}, {}, "", () => calls.push("accepted")),
    /only available in Demo/,
  );
  assert.deepEqual(calls, []);
  assert.equal(state.tokens.length, 1);
  assert.equal(state.revision, 12);
});

test("Returning to Demo restores the exact original market and its controls", () => {
  const { state, calls } = simulation();
  marketViewForExecution("testnet", state);
  marketViewForExecution("mainnet", state);
  const restored = marketViewForExecution("demo", state);
  assert.equal(restored, state);
  restored.step();
  assert.deepEqual(calls, ["mutated"]);
});

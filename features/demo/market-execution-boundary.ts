import type { ExecutionMode } from "../../lib/execution-context.ts";
import type { MarketDemoState } from "./market-demo-provider.tsx";

// This unavailable view is deliberately distinct from an observed empty market.
// The product renders its unavailable state until a verified real data source is
// configured. None of these methods can mutate the retained Demo scenario.
const emptyRecords: never[] = [];
Object.freeze(emptyRecords);
const unavailableMarket: MarketDemoState = Object.freeze({
  tokens: emptyRecords,
  pools: Object.freeze({}),
  holderLedgers: Object.freeze({}),
  activity: emptyRecords,
  running: false,
  setRunning: () => {},
  speed: "normal",
  setSpeed: () => {},
  step: () => {},
  addToken: () => {},
  reset: () => {},
  revision: 0,
  generation: 0,
  bondingDemo: false,
  prepareBondingDemo: () => false,
  positions: Object.freeze({}),
  observations: Object.freeze({}),
  personalTrades: emptyRecords,
  settlePersonal: () => {
    throw new Error("Simulation settlement is only available in Demo.");
  },
});

export function marketViewForExecution(
  mode: ExecutionMode,
  simulation: MarketDemoState,
): MarketDemoState {
  return mode === "demo" ? simulation : unavailableMarket;
}

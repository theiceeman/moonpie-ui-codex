"use client";

import {
  createContext,
  type ReactNode,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Token, TokenChain } from "@/constants/types";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import {
  appendLaunchpadBondingTrade,
  LAUNCHPAD_BONDING_DEMO_TOKEN_KEY,
  type LaunchpadBondingReplay,
  prepareLaunchpadBondingDemo,
} from "@/lib/launchpad-dex-demo";
import type {
  TokenChartObservation,
  TokenChartTrade,
} from "@/lib/token-chart-observations";
import type { DemoHolderSnapshot } from "@/lib/token-holder-ledger";
import type { TokenPositionSession } from "@/lib/token-position-demo";
import type { DemoTradeQuote } from "@/lib/trade-demo";
import {
  LAUNCHPAD_DEX_DEMO_EVENT,
  LAUNCHPAD_DEX_DEMO_STORAGE_KEY,
  readLaunchpadDexDemo,
  writeLaunchpadDexDemo,
} from "./launchpad-dex-storage";
import {
  addMarketToken,
  createMarketSnapshot,
  MARKET_INTERVAL_MS,
  type MarketActivity,
  type MarketSpeed,
  resetMarket,
  tickMarket,
} from "./market-demo";
import type { MarketPool } from "./market-economics-demo";
import { marketViewForExecution } from "./market-execution-boundary";
import {
  initializeMarketObservations,
  settlePersonalMarketTrade,
} from "./personal-market-demo";

export type { MarketActivity, MarketSpeed } from "./market-demo";

export type MarketDemoState = {
  tokens: Token[];
  pools: Readonly<Record<string, MarketPool>>;
  holderLedgers: Readonly<Record<string, DemoHolderSnapshot>>;
  activity: MarketActivity[];
  running: boolean;
  setRunning: (value: boolean) => void;
  speed: MarketSpeed;
  setSpeed: (value: MarketSpeed) => void;
  step: () => void;
  addToken: (chain?: TokenChain) => void;
  reset: () => void;
  revision: number;
  generation: number;
  bondingDemo: boolean;
  prepareBondingDemo: (account: string) => boolean;
  positions: Readonly<Record<string, TokenPositionSession>>;
  observations: Readonly<Record<string, readonly TokenChartObservation[]>>;
  personalTrades: readonly TokenChartTrade[];
  settlePersonal: (
    quote: DemoTradeQuote,
    position: TokenPositionSession,
    avatar: string,
    accept: (fill: DemoTradeQuote, position: TokenPositionSession) => void,
  ) => DemoTradeQuote;
};

const MarketDemoContext = createContext<MarketDemoState | null>(null);

export function useMarketDemo() {
  const context = useContext(MarketDemoContext);
  const mode = useExecutionMode();
  if (!context) throw new Error("useMarketDemo requires MarketDemoProvider");
  return marketViewForExecution(mode, context);
}

export function MarketDemoProvider({ children }: { children: ReactNode }) {
  const mode = useExecutionMode();
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const [snapshot, setSnapshot] = useState(createMarketSnapshot);
  const snapshotRef = useRef(snapshot);
  const bonding = useRef<LaunchpadBondingReplay | undefined>(undefined);
  const [bondingDemo, setBondingDemo] = useState(false);
  const commit = useCallback((next: typeof snapshot) => {
    snapshotRef.current = next;
    setSnapshot(next);
  }, []);
  useEffect(() => {
    const restore = () => {
      const next = readLaunchpadDexDemo();
      if (bonding.current === next) return;
      const hadBonding = Boolean(bonding.current);
      bonding.current = next;
      setBondingDemo(Boolean(next));
      if (next) {
        runningRef.current = false;
        updateRunning(false);
        commit(next.snapshot);
      } else if (hadBonding)
        commit(
          initializeMarketObservations(
            resetMarket(snapshotRef.current),
            Date.now(),
          ),
        );
    };
    restore();
    if (!bonding.current)
      commit(initializeMarketObservations(snapshotRef.current, Date.now()));
    const storage = (event: StorageEvent) => {
      if (event.key === LAUNCHPAD_DEX_DEMO_STORAGE_KEY || event.key === null)
        restore();
    };
    window.addEventListener(LAUNCHPAD_DEX_DEMO_EVENT, restore);
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener(LAUNCHPAD_DEX_DEMO_EVENT, restore);
      window.removeEventListener("storage", storage);
    };
  }, [commit]);
  const settlePersonal = useCallback<MarketDemoState["settlePersonal"]>(
    (quote, position, avatar, accept) => {
      if (modeRef.current !== "demo")
        throw new Error("Simulation settlement is only available in Demo.");
      const confirmedAt = Date.now();
      const result = settlePersonalMarketTrade(
        snapshotRef.current,
        quote,
        position,
        avatar,
        confirmedAt,
      );
      const staged = bonding.current;
      if (staged) {
        const latest = readLaunchpadDexDemo();
        if (
          latest !== staged ||
          quote.network !== "assetchain" ||
          quote.tokenId !== "1"
        )
          throw new Error(
            "Reset the bonding demo before trading another market.",
          );
        const next = appendLaunchpadBondingTrade(staged, quote, confirmedAt);
        // Replayed balances must match the just-reviewed exact settlement.
        const replayPosition =
          next.snapshot.positions[
            `${quote.account.toLowerCase()}:${LAUNCHPAD_BONDING_DEMO_TOKEN_KEY}`
          ];

        if (
          !replayPosition ||
          replayPosition.balances.token !== result.position.balances.token ||
          replayPosition.balances.payment !== result.position.balances.payment
        )
          throw new Error("The bonding demo changed. Review the trade again.");
        bonding.current = next;
        writeLaunchpadDexDemo(next);
      }
      accept(result.quote, result.position);
      commit(result.snapshot);
      return result.quote;
    },
    [commit],
  );
  const [running, updateRunning] = useState(false);
  const [speed, updateSpeed] = useState<MarketSpeed>("normal");
  const runningRef = useRef(false);
  const setRunning = useCallback((value: boolean) => {
    if (modeRef.current !== "demo") return;
    if (value && bonding.current) return;
    runningRef.current = value;
    updateRunning(value);
  }, []);
  const setSpeed = useCallback((value: MarketSpeed) => {
    if (modeRef.current !== "demo") return;
    updateSpeed(value);
  }, []);
  const step = useCallback(() => {
    if (modeRef.current !== "demo") return;
    if (bonding.current) return;
    const now = Date.now();
    commit(tickMarket(snapshotRef.current, now));
  }, [commit]);
  const addToken = useCallback(
    (chain?: TokenChain) => {
      if (modeRef.current !== "demo") return;
      if (bonding.current) return;
      const now = Date.now();
      commit(addMarketToken(snapshotRef.current, now, chain));
    },
    [commit],
  );
  const reset = useCallback(() => {
    if (modeRef.current !== "demo") return;
    bonding.current = undefined;
    setBondingDemo(false);
    writeLaunchpadDexDemo(undefined);
    runningRef.current = false;
    updateRunning(false);
    updateSpeed("normal");
    commit(
      initializeMarketObservations(
        resetMarket(snapshotRef.current),
        Date.now(),
      ),
    );
  }, [commit]);

  const prepareBondingDemo = useCallback(
    (account: string) => {
      if (modeRef.current !== "demo") return false;
      try {
        const next = prepareLaunchpadBondingDemo(
          account,
          Date.now(),
          snapshotRef.current.generation + 1,
        );
        runningRef.current = false;
        updateRunning(false);
        bonding.current = next;
        setBondingDemo(true);
        commit(next.snapshot);
        writeLaunchpadDexDemo(next);
        return true;
      } catch {
        return false;
      }
    },
    [commit],
  );

  useEffect(() => {
    if (!running || mode !== "demo") return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const schedule = () => {
      cancel();
      if (!active || !runningRef.current || document.hidden || bonding.current)
        return;
      timer = setTimeout(() => {
        if (
          !active ||
          !runningRef.current ||
          document.hidden ||
          modeRef.current !== "demo" ||
          bonding.current
        )
          return;
        const now = Date.now();
        const next = tickMarket(snapshotRef.current, now);
        snapshotRef.current = next;
        startTransition(() => setSnapshot(next));
        schedule();
      }, MARKET_INTERVAL_MS[speed]);
    };
    // Resume with a fresh full interval; hidden time never creates catch-up ticks.
    document.addEventListener("visibilitychange", schedule);
    schedule();
    return () => {
      active = false;
      cancel();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [running, speed, mode]);

  const value = useMemo<MarketDemoState>(
    () => ({
      tokens: [...snapshot.tokens],
      pools: snapshot.pools,
      holderLedgers: snapshot.holderLedgers,
      activity: [...snapshot.activity],
      running,
      setRunning,
      speed,
      setSpeed,
      step,
      addToken,
      reset,
      revision: snapshot.revision,
      generation: snapshot.generation,
      bondingDemo,
      prepareBondingDemo,
      positions: snapshot.positions,
      observations: snapshot.observations,
      personalTrades: snapshot.personalTrades,
      settlePersonal,
    }),
    [
      snapshot,
      running,
      setRunning,
      speed,
      setSpeed,
      step,
      addToken,
      reset,
      settlePersonal,
      bondingDemo,
      prepareBondingDemo,
    ],
  );
  return (
    <MarketDemoContext.Provider value={value}>
      {children}
    </MarketDemoContext.Provider>
  );
}

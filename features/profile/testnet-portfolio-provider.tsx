"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useChainSelection } from "@/features/explore/chain-selection-provider";
import { useWallet } from "@/features/wallet/wallet-provider";
import {
  loadIndexedPortfolio,
  type TestnetPortfolioSnapshot,
} from "@/lib/testnet/portfolio";
import type { TestnetPortfolioHistory } from "@/lib/testnet/portfolio-history";
import { isPublicWalletAddress } from "@/lib/testnet/wallet-assets";
import type { TokenChainFilter } from "@/lib/token-chains";

type PortfolioRead = {
  status: "idle" | "loading" | "ready" | "partial" | "error";
  snapshot?: TestnetPortfolioSnapshot;
  message?: string;
};
export type TestnetPortfolioState = PortfolioRead & {
  mode: ReturnType<typeof useExecutionMode>;
  account?: string;
  chain: TokenChainFilter;
  history?: TestnetPortfolioHistory;
  historyPending: boolean;
  refresh: () => void;
};
const Context = createContext<TestnetPortfolioState | undefined>(undefined);
export function useOptionalTestnetPortfolio() {
  return useContext(Context);
}

/** Listed-token valuation is an indexed account lookup, independent of wallet execution. */
export function TestnetPortfolioProvider({
  children,
  address,
}: {
  children: ReactNode;
  address?: string;
}) {
  const mode = useExecutionMode();
  const wallet = useWallet();
  const { chain, hydrated } = useChainSelection();
  const requested = address ?? wallet.address;
  const account = isPublicWalletAddress(requested)
    ? requested.toLowerCase()
    : undefined;
  const key =
    mode === "testnet" && hydrated && account
      ? `${chain}:${account}`
      : undefined;
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((current) => current + 1), []);
  const [result, setResult] = useState<PortfolioRead & { key: string }>();

  useEffect(() => {
    if (!key || !account) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let busy = false;
    const read = async () => {
      if (busy || controller.signal.aborted || document.hidden) return;
      busy = true;
      window.clearTimeout(timer);
      try {
        const snapshot = await loadIndexedPortfolio(
          account,
          chain,
          controller.signal,
        );
        if (!controller.signal.aborted)
          setResult((prior) => ({
            key,
            status: snapshot.complete ? "ready" : "partial",
            snapshot:
              snapshot.holdingsComplete ||
              prior?.key !== key ||
              !prior.snapshot?.holdingsComplete
                ? snapshot
                : prior.snapshot,
            message: snapshot.complete
              ? undefined
              : "Some balances could not be verified.",
          }));
      } catch {
        if (!controller.signal.aborted)
          setResult((prior) => ({
            key,
            status: "error",
            snapshot: prior?.key === key ? prior.snapshot : undefined,
            message: "Some balances could not be verified.",
          }));
      } finally {
        busy = false;
        if (!controller.signal.aborted && !document.hidden)
          timer = window.setTimeout(read, 30_000);
      }
    };
    const visibility = () => {
      if (document.hidden) window.clearTimeout(timer);
      else void read();
    };
    const confirmed = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (
        detail?.account?.toLowerCase() === account &&
        (chain === "all" || detail.chain === chain)
      )
        void read();
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("moonpie:testnet-trade-confirmed", confirmed);
    void revision;
    void read();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("moonpie:testnet-trade-confirmed", confirmed);
    };
  }, [key, account, chain, revision]);

  const current: PortfolioRead =
    result?.key === key && result
      ? result
      : { status: key ? "loading" : "idle" };
  return (
    <Context.Provider
      value={{
        ...current,
        mode,
        account,
        chain,
        historyPending: false,
        refresh,
      }}
    >
      {children}
    </Context.Provider>
  );
}

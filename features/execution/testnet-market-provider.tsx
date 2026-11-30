"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Token, TokenChain } from "@/constants/types";
import { useChainSelection } from "@/features/explore/chain-selection-provider";
import {
  type MarketPage,
  type MarketRecord,
  projectMarketToken,
} from "@/lib/testnet/market-api";
import { tokenChainKey } from "@/lib/token-chains";
import { useExecutionMode } from "./launchpad-execution-boundary";

type ChainFeed = {
  status: "idle" | "loading" | "ready" | "error";
  indexStatus?: MarketPage["indexStatus"];
  tokens: Token[];
  omitted: number;
  hasMore?: boolean;
};
const emptyFeed = (): ChainFeed => ({ status: "idle", tokens: [], omitted: 0 });
const emptyFeeds = () => ({ assetchain: emptyFeed(), bnb: emptyFeed() });

async function readPage(chain: TokenChain, page: number, signal: AbortSignal) {
  const response = await fetch(
    "/api/launchpad/testnet/tokens?" +
      new URLSearchParams({ chain, page: String(page) }),
    {
      signal: AbortSignal.any([signal, AbortSignal.timeout(18_000)]),
      cache: "no-store",
    },
  );
  if (!response.ok) throw Error("Token data is unavailable");
  const result = (await response.json()) as MarketPage;
  if (
    result?.chain !== chain ||
    result.page !== page ||
    !Array.isArray(result.records) ||
    !["pending", "syncing", "ready"].includes(result.indexStatus) ||
    !Number.isSafeInteger(result.lastPage) ||
    result.lastPage < page ||
    result.lastPage > 50
  )
    throw Error("Token data is unavailable");
  return result;
}

type State = {
  feeds: Record<TokenChain, ChainFeed>;
  savedLaunches: Token[];
  publishSavedLaunch: (record: MarketRecord) => void;
  refresh: () => void;
  loadMore: () => void;
};
const Context = createContext<State>({
  feeds: emptyFeeds(),
  savedLaunches: [],
  publishSavedLaunch: () => {},
  refresh: () => {},
  loadMore: () => {},
});
export function useTestnetMarkets() {
  const mode = useExecutionMode();
  const state = useContext(Context);
  const feeds = mode === "testnet" ? state.feeds : emptyFeeds();
  return {
    ...state,
    feeds,
    tokens: [...feeds.assetchain.tokens, ...feeds.bnb.tokens],
  };
}
export function TestnetMarketProvider({ children }: { children: ReactNode }) {
  const mode = useExecutionMode();
  const { chain: chainScope } = useChainSelection();
  const explore = usePathname() === "/";
  const [revision, setRevision] = useState(0);
  const [pageLimit, setPageLimit] = useState(1);
  const [savedLaunches, setSavedLaunches] = useState<Token[]>([]);
  const [feeds, setFeeds] = useState<Record<TokenChain, ChainFeed>>(emptyFeeds);
  const latest = useRef(feeds);
  latest.current = feeds;
  const loadedPages = useRef<Partial<Record<TokenChain, number>>>({});

  // biome-ignore lint/correctness/useExhaustiveDependencies: Explicit Retry restarts the active catalogue read.
  useEffect(() => {
    if (mode !== "testnet") {
      loadedPages.current = {};
      setSavedLaunches([]);
      setFeeds(emptyFeeds());
      return;
    }
    const selected: TokenChain[] =
      chainScope === "all" ? ["assetchain", "bnb"] : [chainScope];
    const chains = explore
      ? selected
      : selected.filter((chain) => latest.current[chain].status !== "ready");
    if (chains.length === 0) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let request: Promise<unknown> | undefined;
    let nextUpdate = 0;

    setFeeds((current) => {
      const start = (chain: TokenChain): ChainFeed =>
        chains.includes(chain)
          ? { ...current[chain], status: "loading" }
          : current[chain];
      return { assetchain: start("assetchain"), bnb: start("bnb") };
    });

    function schedule() {
      window.clearTimeout(timer);
      if (explore && !document.hidden && !request && !controller.signal.aborted)
        timer = window.setTimeout(
          () => void refresh(false),
          Math.max(0, nextUpdate - Date.now()),
        );
    }

    async function readChain(
      chain: TokenChain,
      signal: AbortSignal,
      firstPaint: boolean,
    ) {
      const first = await readPage(chain, 1, signal);
      const records = new Map<string, Token>();
      let omitted = 0;
      function add(result: MarketPage) {
        omitted += result.omitted;
        for (const record of result.records) {
          if (records.has(record.tokenAddress)) continue;
          records.set(record.tokenAddress, projectMarketToken(record));
        }
      }
      add(first);
      if (firstPaint && first.lastPage > 1 && !signal.aborted) {
        setFeeds((current) =>
          current[chain].tokens.length
            ? current
            : {
                ...current,
                [chain]: {
                  status: "loading",
                  indexStatus: first.indexStatus,
                  tokens: [...records.values()],
                  omitted,
                },
              },
        );
      }
      // A periodic refresh replaces the first page only. Further pages load on request.
      const loaded = loadedPages.current[chain] ?? 1;
      const nextPage = Math.min(first.lastPage, pageLimit, loaded + 1);
      if (firstPaint && nextPage > loaded) {
        add(await readPage(chain, nextPage, signal));
        if (!signal.aborted) loadedPages.current[chain] = nextPage;
      }
      if (loaded > 1) {
        for (const previous of latest.current[chain].tokens) {
          const address = previous.contractAddress;
          if (address && !records.has(address)) records.set(address, previous);
        }
      }
      if (!signal.aborted)
        setFeeds((current) => ({
          ...current,
          [chain]: {
            status: "ready",
            indexStatus: first.indexStatus,
            tokens: [...records.values()],
            omitted,
            hasMore: first.lastPage > (loadedPages.current[chain] ?? 1),
          },
        }));
    }

    async function refresh(firstPaint: boolean) {
      if (
        controller.signal.aborted ||
        request ||
        (!firstPaint && document.hidden)
      )
        return;
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(45_000),
      ]);
      const pending = Promise.all(
        chains.map(async (chain) => {
          try {
            await readChain(chain, signal, firstPaint);
            return true;
          } catch {
            if (!controller.signal.aborted)
              setFeeds((current) => ({
                ...current,
                [chain]: { ...current[chain], status: "error" },
              }));
            return false;
          }
        }),
      );
      request = pending;
      const results = await pending;
      request = undefined;
      const interval = results.every((loaded) => loaded) ? 30_000 : 60_000;
      nextUpdate = Date.now() + interval;
      schedule();
    }
    document.addEventListener("visibilitychange", schedule);
    void refresh(true);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [mode, chainScope, explore, revision, pageLimit]);

  return (
    <Context.Provider
      value={{
        feeds,
        savedLaunches,
        publishSavedLaunch: (record) => {
          if (mode !== "testnet") return;
          const token = projectMarketToken(record);
          const key = tokenChainKey(token);
          setSavedLaunches((previous) => [
            token,
            ...previous
              .filter((item) => tokenChainKey(item) !== key)
              .slice(0, 7),
          ]);
        },
        refresh: () => setRevision((value) => value + 1),
        loadMore: () => {
          setPageLimit((value) => Math.min(value + 1, 50));
          setRevision((value) => value + 1);
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}

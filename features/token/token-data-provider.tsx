"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { Token } from "@/constants/types";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import {
  matchesTestnetTokenDetail,
  type TestnetTokenDetailData,
} from "@/lib/token-testnet-data";

const TokenData = createContext<{
  status: "idle" | "loading" | "ready" | "error";
  data?: TestnetTokenDetailData;
  pending: {
    detail: boolean;
  };
  refresh: () => void;
}>({
  status: "idle",
  pending: { detail: false },
  refresh: () => {},
});
export function useTokenData() {
  return useContext(TokenData);
}
export function TokenDataProvider({
  token,
  initialData,
  children,
}: {
  token: Token;
  initialData?: TestnetTokenDetailData;
  children: ReactNode;
}) {
  const mode = useExecutionMode();
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const key = `${mode}:${token.chain}:${token.testnet?.chainId}:${token.testnet?.factory}:${token.contractAddress}:${token.testnet?.exchangeAddress}`;
  const initialSnapshot =
    initialData &&
    mode === "testnet" &&
    matchesTestnetTokenDetail(token, initialData)
      ? initialData
      : undefined;
  const [state, setState] = useState<{
    key?: string;
    status: "idle" | "loading" | "ready" | "error";
    settled?: boolean;
    data?: TestnetTokenDetailData;
  }>(() =>
    initialSnapshot
      ? { key, status: "ready", settled: true, data: initialSnapshot }
      : { status: "idle" },
  );
  // Approval alone cannot become a price/bonding/holder change or a plotted trade.
  // biome-ignore lint/correctness/useExhaustiveDependencies: The deployment identity binds the event, not changing public token metadata.
  useEffect(() => {
    if (mode !== "testnet" || !token.testnet || !token.chain) return;
    const confirmed = (event: Event) => {
      const value = (event as CustomEvent).detail;
      if (
        value?.chain !== token.chain ||
        value.chainId !== token.testnet?.chainId ||
        typeof value.tokenAddress !== "string" ||
        value.tokenAddress.toLowerCase() !==
          token.contractAddress?.toLowerCase() ||
        typeof value.exchangeAddress !== "string" ||
        value.exchangeAddress.toLowerCase() !==
          token.testnet?.exchangeAddress.toLowerCase() ||
        typeof value.hash !== "string" ||
        !/^0x[\da-f]{64}$/i.test(value.hash) ||
        typeof value.blockNumber !== "string" ||
        !/^(?:\d+|0x[\da-f]+)$/i.test(value.blockNumber)
      )
        return;
      refresh();
    };
    window.addEventListener("moonpie:testnet-trade-confirmed", confirmed);
    return () =>
      window.removeEventListener("moonpie:testnet-trade-confirmed", confirmed);
  }, [mode, key, refresh]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Only deployment identity and explicit retry reset this read session; public history updates do not.
  useEffect(() => {
    const indexed = token.testnet;
    if (
      mode !== "testnet" ||
      !indexed ||
      !token.chain ||
      !token.contractAddress
    )
      return;
    const id = token.contractAddress;
    const query = new URLSearchParams({ chain: token.chain });
    if (indexed.factory) query.set("factory", indexed.factory);
    let active = true;
    let pending = false;
    let nextReadAt =
      initialSnapshot && revision === 0 ? Date.now() + 20_000 : 0;
    let timer: number | undefined;
    let request: AbortController | undefined;
    const observe = async () => {
      if (!active || pending || document.hidden) return;
      if (timer) window.clearTimeout(timer);
      pending = true;
      const current = new AbortController();
      request = current;
      setState((previous) => ({
        key: key,
        status: "loading",
        settled: previous.key === key && previous.settled,
        data: previous.key === key ? previous.data : undefined,
      }));
      try {
        const response = await fetch(
          `/api/launchpad/testnet/token/${encodeURIComponent(id)}?${query}`,
          {
            signal: AbortSignal.any([
              current.signal,
              AbortSignal.timeout(45_000),
            ]),
            cache: "no-store",
          },
        );
        if (!response.ok) throw Error();
        const data = (await response.json()) as TestnetTokenDetailData;
        if (!matchesTestnetTokenDetail(token, data)) throw Error();
        if (active && !current.signal.aborted)
          setState((previous) => {
            const retained = previous.key === key ? previous.data : undefined;
            return {
              key: key,
              status: "ready",
              settled: true,
              data: retained
                ? {
                    ...data,
                    history:
                      data.history.status === "ready"
                        ? data.history
                        : retained.history,
                    holders:
                      data.holders.status === "ready"
                        ? data.holders
                        : retained.holders,
                    trades:
                      data.trades.status === "ready"
                        ? data.trades
                        : retained.trades,
                    comments:
                      data.comments.status === "ready"
                        ? data.comments
                        : retained.comments,
                  }
                : data,
            };
          });
      } catch {
        if (active && !current.signal.aborted)
          setState((previous) => ({
            key: key,
            status: "error",
            settled: true,
            data: previous.key === key ? previous.data : undefined,
          }));
      } finally {
        if (request === current) {
          pending = false;
          request = undefined;
        }
        nextReadAt = Date.now() + 20_000;
        if (active && !document.hidden)
          timer = window.setTimeout(() => void observe(), 20_000);
      }
    };
    const visibility = () => {
      if (timer) window.clearTimeout(timer);
      if (!document.hidden && !pending)
        timer = window.setTimeout(
          () => void observe(),
          Math.max(0, nextReadAt - Date.now()),
        );
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("focus", visibility);
    if (nextReadAt) visibility();
    else void observe();
    return () => {
      active = false;
      if (timer) window.clearTimeout(timer);
      request?.abort();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("focus", visibility);
    };
  }, [mode, key, revision]);

  const isTestnet = mode === "testnet" && Boolean(token.testnet && token.chain);
  return (
    <TokenData.Provider
      value={{
        ...(state.key === key ? state : { status: "idle" as const }),
        pending: {
          detail:
            isTestnet &&
            Boolean(token.contractAddress) &&
            (state.key !== key || !state.settled),
        },
        refresh,
      }}
    >
      {children}
    </TokenData.Provider>
  );
}

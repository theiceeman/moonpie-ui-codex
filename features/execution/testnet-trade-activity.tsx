"use client";

import { useEffect, useState } from "react";
import type { TokenChain } from "@/constants/types";
import { useChainSelection } from "@/features/explore/chain-selection-provider";
import {
  mergeTestnetTickerActivity,
  projectTestnetActivity,
  type TestnetActivityPage,
} from "@/lib/testnet/activity";
import { useExecutionMode } from "./launchpad-execution-boundary";
import { useTestnetMarkets } from "./testnet-market-provider";

type Feed = {
  status: "loading" | "ready" | "error";
  page?: TestnetActivityPage;
};
export function useTestnetTradeActivity() {
  const mode = useExecutionMode(),
    market = useTestnetMarkets(),
    selection = useChainSelection();
  const scope = selection.chain;
  const key = `${mode}:${scope}`;
  const [state, setState] = useState<{
    key: string;
    feeds: Partial<Record<TokenChain, Feed>>;
  }>();
  useEffect(() => {
    if (mode !== "testnet") return;
    const chains: TokenChain[] =
      scope === "all" ? ["assetchain", "bnb"] : [scope];
    let active = true,
      pending = false;
    let request: AbortController | undefined;
    let timer: number | undefined;
    let lastStart = 0;
    let interval = 20_000;
    function schedule() {
      window.clearTimeout(timer);
      if (active && !pending && !document.hidden)
        timer = window.setTimeout(
          () => void observe(),
          Math.max(0, lastStart + interval - Date.now()),
        );
    }
    const observe = async () => {
      if (!active || pending || document.hidden) return;
      pending = true;
      lastStart = Date.now();
      if (timer) window.clearTimeout(timer);
      const controller = new AbortController();
      request = controller;
      setState((current) => ({
        key,
        feeds: Object.fromEntries(
          chains.map((chain) => [
            chain,
            {
              status: "loading",
              page:
                current?.key === key ? current.feeds[chain]?.page : undefined,
            },
          ]),
        ),
      }));
      const results = await Promise.all(
        chains.map(async (chain) => {
          try {
            const response = await fetch(
              `/api/launchpad/testnet/activity?chain=${chain}`,
              {
                cache: "no-store",
                signal: AbortSignal.any([
                  controller.signal,
                  AbortSignal.timeout(15_000),
                ]),
              },
            );
            if (!response.ok) throw Error();
            const page = (await response.json()) as TestnetActivityPage;
            if (
              page.chain !== chain ||
              !Array.isArray(page.records) ||
              page.records.length > 20 ||
              !Number.isSafeInteger(page.omitted) ||
              page.omitted < 0
            )
              throw Error();
            return [chain, { status: "ready" as const, page }] as const;
          } catch {
            return [
              chain,
              { status: "error" as const, page: undefined },
            ] as const;
          }
        }),
      );
      if (active && !controller.signal.aborted) {
        interval = results.every(([, feed]) => feed.status === "error")
          ? 60_000
          : 20_000;
        setState((current) => ({
          key,
          feeds: Object.fromEntries(
            results.map(([chain, feed]) => [
              chain,
              {
                ...feed,
                page:
                  feed.page ??
                  (current?.key === key
                    ? current.feeds[chain]?.page
                    : undefined),
              },
            ]),
          ),
        }));
      }
      if (request === controller) {
        request = undefined;
        pending = false;
      }
      schedule();
    };
    const visibility = () => {
      if (document.hidden) request?.abort();
      schedule();
    };
    document.addEventListener("visibilitychange", visibility);
    void observe();
    return () => {
      active = false;
      request?.abort();
      if (timer) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [mode, scope, key]);
  const chains: TokenChain[] =
    scope === "all" ? ["assetchain", "bnb"] : [scope];
  const feeds = state?.key === key ? state.feeds : {};
  const joined =
    mode === "testnet"
      ? projectTestnetActivity(
          chains.flatMap((chain) => feeds[chain]?.page?.records ?? []),
          market.tokens,
        )
      : { records: [], omitted: 0 };
  if (mode !== "testnet") return { status: "idle" as const, records: [] };
  const catalog = chains.map((chain) => market.feeds[chain]);
  const errors = chains.filter(
    (chain) => feeds[chain]?.status === "error",
  ).length;
  const pending = chains.some(
    (chain) => !feeds[chain] || feeds[chain]?.status === "loading",
  );
  const partial =
    errors > 0 ||
    joined.omitted > 0 ||
    chains.some((chain) => feeds[chain]?.page?.indexStatus !== "ready") ||
    chains.some((chain) => (feeds[chain]?.page?.omitted ?? 0) > 0) ||
    catalog.some((feed) => feed.status === "error" || feed.omitted > 0);
  return {
    records: mergeTestnetTickerActivity(joined.records, []),
    status: pending
      ? ("loading" as const)
      : errors === chains.length
        ? ("error" as const)
        : partial
          ? ("partial" as const)
          : ("ready" as const),
  };
}

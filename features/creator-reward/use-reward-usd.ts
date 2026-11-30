"use client";

import { useEffect, useState } from "react";
import {
  isRewardUsdRateFresh,
  parseRewardUsdRate,
  REWARD_USD_SETTINGS_URL,
  type RewardUsdRate,
  rewardUsdRefreshDelay,
} from "@/lib/reward-usd";

let cached: RewardUsdRate | undefined;
let pending: Promise<RewardUsdRate | undefined> | undefined;
let failedAt = 0;

function referenceRate(): Promise<RewardUsdRate | undefined> {
  if (cached && isRewardUsdRateFresh(cached)) return Promise.resolve(cached);
  if (pending) return pending;
  if (Date.now() - failedAt < 15_000) return Promise.resolve(undefined);
  pending = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch(REWARD_USD_SETTINGS_URL, {
        signal: controller.signal,
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error("Reward reference rate unavailable");
      const rate = parseRewardUsdRate(await response.json(), Date.now());
      if (!rate) throw new Error("Invalid reward reference rate");
      cached = rate;
      failedAt = 0;
      return rate;
    } catch {
      cached = undefined;
      failedAt = Date.now();
      return;
    } finally {
      clearTimeout(timeout);
      pending = undefined;
    }
  })();
  return pending;
}

/** Hidden tabs do not poll; duplicate desktop/sheet requests share a cache. */
export function useRewardUsd(enabled: boolean) {
  const [state, setState] = useState<{
    status: "loading" | "ready" | "unavailable";
    rate?: RewardUsdRate;
  }>({ status: "loading" });
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let refreshTimer: number | undefined;
    const visible = () => document.visibilityState !== "hidden";
    const refresh = async () => {
      if (!active) return;
      window.clearTimeout(refreshTimer);
      if (!visible()) return;
      setState((current) =>
        current.rate && isRewardUsdRateFresh(current.rate)
          ? current
          : { status: "loading" },
      );
      const rate = await referenceRate();
      if (!active) return;
      setState(rate ? { status: "ready", rate } : { status: "unavailable" });
      if (visible()) {
        window.clearTimeout(refreshTimer);
        refreshTimer = window.setTimeout(
          () => void refresh(),
          rewardUsdRefreshDelay(rate),
        );
      }
    };
    void refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearTimeout(refreshTimer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [enabled]);
  return state;
}

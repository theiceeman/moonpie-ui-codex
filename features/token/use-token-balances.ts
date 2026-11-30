"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Token } from "@/constants/types";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useWallet } from "@/features/wallet/wallet-provider";
import { bridgeAmountFromUnits } from "@/lib/bridge-amount";
import {
  readTradeWalletBalances,
  TestnetAssetsError,
} from "@/lib/testnet/wallet-assets";
import type { EthereumProvider } from "@/lib/wallet/provider";

type Balance = { amount: string; decimals: number; symbol?: string };
type BalanceStatus = "idle" | "loading" | "ready" | "error";
type BalanceState = {
  provider: EthereumProvider;
  scope: string;
  tokenStatus: BalanceStatus;
  paymentStatus: BalanceStatus;
};
const cacheLifetime = 120_000;
const balances = new WeakMap<
  EthereumProvider,
  Map<string, { value: Balance; observedAt: number }>
>();

function cachedBalance(provider: EthereumProvider, key: string) {
  const found = balances.get(provider)?.get(key);
  if (found && Date.now() - found.observedAt <= cacheLifetime)
    return found.value;
}

function rememberBalance(
  provider: EthereumProvider,
  key: string,
  result: Awaited<ReturnType<typeof readTradeWalletBalances>>[number],
) {
  if (result.status !== "fulfilled") return;
  const { raw, decimals, symbol } = result.value;
  const cache = balances.get(provider) ?? new Map();
  if (!balances.has(provider)) balances.set(provider, cache);
  cache.delete(key);
  cache.set(key, {
    value: { amount: bridgeAmountFromUnits(raw, decimals), decimals, symbol },
    observedAt: Date.now(),
  });
  if (cache.size > 40) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
}

/** Read-only display balances. Quote and submit still verify the current wallet and amount. */
export function useTokenBalances(token?: Token) {
  const mode = useExecutionMode();
  const wallet = useWallet();
  const [observed, setObserved] = useState<BalanceState>();
  const refreshCurrent = useRef<(() => void) | undefined>(undefined);
  const refresh = useCallback(() => refreshCurrent.current?.(), []);
  const provider = wallet.provider;
  const account = wallet.address;
  const chainId = token?.testnet?.chainId;
  const tokenAddress = token?.contractAddress?.toLowerCase();
  const paymentAddress = token?.testnet?.paymentToken.toLowerCase();
  const tokenDecimals = token?.testnet?.decimals;
  const paymentDecimals = token?.testnet?.paymentDecimals;
  const paymentSymbol = token?.testnet?.paymentSymbol;
  const accountScope =
    mode === "testnet" &&
    provider &&
    account &&
    wallet.chainId === chainId &&
    chainId !== undefined &&
    tokenAddress &&
    paymentAddress
      ? [wallet.walletId, account.toLowerCase(), chainId].join(":")
      : undefined;
  const tokenKey = accountScope ? [accountScope, tokenAddress].join(":") : "";
  const paymentKey = accountScope
    ? [accountScope, paymentAddress].join(":")
    : "";
  const scope = accountScope ? [tokenKey, paymentKey].join(":") : undefined;

  useEffect(() => {
    if (
      !provider ||
      !account ||
      !chainId ||
      !tokenAddress ||
      !paymentAddress ||
      !scope
    )
      return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let requested = false;
    let nextReadAt = 0;
    const read = async () => {
      if (document.hidden || controller.signal.aborted || running) return;
      clearTimeout(timer);
      running = true;
      requested = false;
      let nextDelay = 15_000;
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(12_000),
      ]);
      const cancel = Promise.withResolvers<never>();
      const abort = () => cancel.reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      const publish = (
        tokenStatus: BalanceStatus,
        paymentStatus: BalanceStatus,
      ) => {
        if (!controller.signal.aborted)
          setObserved({ provider, scope, tokenStatus, paymentStatus });
      };
      try {
        const [tokenResult, paymentResult] = await Promise.race([
          readTradeWalletBalances(
            provider,
            account,
            chainId,
            { address: tokenAddress, decimals: tokenDecimals },
            {
              address: paymentAddress,
              decimals: paymentDecimals,
              symbol: paymentSymbol,
            },
            signal,
          ),
          cancel.promise,
        ]);
        if (controller.signal.aborted) return;
        rememberBalance(provider, tokenKey, tokenResult);
        rememberBalance(provider, paymentKey, paymentResult);
        const tokenReady = tokenResult.status === "fulfilled";
        const paymentReady = paymentResult.status === "fulfilled";
        if (tokenReady && paymentReady) nextDelay = 8_000;
        publish(
          tokenReady ? "ready" : "error",
          paymentReady ? "ready" : "error",
        );
      } catch (error) {
        if (
          !controller.signal.aborted &&
          error instanceof TestnetAssetsError &&
          error.code === "stale-wallet"
        ) {
          balances.get(provider)?.delete(tokenKey);
          balances.get(provider)?.delete(paymentKey);
        }
        publish("error", "error");
      } finally {
        signal.removeEventListener("abort", abort);
        running = false;
        const delay = requested ? 0 : nextDelay;
        nextReadAt = Date.now() + delay;
        if (!controller.signal.aborted && !document.hidden)
          timer = setTimeout(read, delay);
      }
    };
    const queue = () => {
      if (running) requested = true;
      else void read();
    };
    const visibility = () => {
      clearTimeout(timer);
      if (!document.hidden && !running)
        timer = setTimeout(read, Math.max(0, nextReadAt - Date.now()));
    };
    refreshCurrent.current = queue;
    void read();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      controller.abort();
      clearTimeout(timer);
      refreshCurrent.current = undefined;
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [
    account,
    chainId,
    paymentAddress,
    paymentDecimals,
    paymentKey,
    paymentSymbol,
    provider,
    scope,
    tokenAddress,
    tokenDecimals,
    tokenKey,
  ]);

  const current =
    observed?.scope === scope && observed?.provider === provider
      ? observed
      : undefined;
  const tokenBalance = provider && scope && cachedBalance(provider, tokenKey);
  const paymentBalance =
    provider && scope && cachedBalance(provider, paymentKey);
  const status = (
    balance: Balance | undefined | "",
    latest: BalanceStatus | undefined,
  ): BalanceStatus =>
    balance
      ? "ready"
      : scope
        ? latest === "error"
          ? "error"
          : "loading"
        : "idle";
  return {
    refresh,
    token: tokenBalance ? tokenBalance.amount : undefined,
    tokenStatus: status(tokenBalance, current?.tokenStatus),
    payment: paymentBalance ? paymentBalance.amount : undefined,
    paymentStatus: status(paymentBalance, current?.paymentStatus),
    paymentSymbol: paymentBalance ? paymentBalance.symbol : undefined,
    paymentDecimals: paymentBalance ? paymentBalance.decimals : undefined,
  };
}

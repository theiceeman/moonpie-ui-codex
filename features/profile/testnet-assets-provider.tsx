"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useChainSelection } from "@/features/explore/chain-selection-provider";
import { useWallet } from "@/features/wallet/wallet-provider";
import {
  isPublicWalletAddress,
  readTestnetAssetsPortfolio,
  type TestnetAssetChain,
  type TestnetAssetScope,
  TestnetAssetsError,
  type TestnetAssetsNetworkResult,
  type TestnetAssetsSnapshot,
  testnetAssetChains,
  validateAssetsWallet,
} from "@/lib/testnet/wallet-assets";

export type TestnetAssetsState = {
  mode: ReturnType<typeof useExecutionMode>;
  account?: string;
  selectedChain: TestnetAssetScope;
  chainId: TestnetAssetChain;
  chainIds: readonly TestnetAssetChain[];
  status: "idle" | "loading" | "ready" | "partial" | "error";
  snapshot?: TestnetAssetsSnapshot;
  networks: readonly TestnetAssetsNetworkResult[];
  message?: string;
  refresh: () => void;
};
const AssetsContext = createContext<TestnetAssetsState | undefined>(undefined);
export function useOptionalTestnetAssets() {
  return useContext(AssetsContext);
}

/** Own/public wallet reads share the same exact, network-scoped product adapter. */
export function TestnetAssetsProvider({
  children,
  address,
}: {
  children: ReactNode;
  address?: string;
}) {
  const mode = useExecutionMode();
  const wallet = useWallet();
  const selection = useChainSelection();
  const selected = selection.chain;
  const chainId: TestnetAssetChain = selected === "bnb" ? 97 : 42421;
  const requested = address ?? wallet.address;
  const account = isPublicWalletAddress(requested)
    ? requested.toLowerCase()
    : undefined;
  const ownAccount = Boolean(
    account && wallet.address?.toLowerCase() === account,
  );
  const scope = useMemo(
    () => ({
      mode,
      account,
      selected,
      chainId,
      provider: wallet.provider,
      walletId: wallet.walletId,
      walletChain: wallet.chainId,
      walletAccount: wallet.address,
      ownAccount,
    }),
    [
      mode,
      account,
      selected,
      chainId,
      wallet.provider,
      wallet.walletId,
      wallet.chainId,
      wallet.address,
      ownAccount,
    ],
  );
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const [state, setState] = useState<{
    scope?: typeof scope;
    status: TestnetAssetsState["status"];
    snapshot?: TestnetAssetsSnapshot;
    networks?: readonly TestnetAssetsNetworkResult[];
    message?: string;
  }>({ status: "idle" });
  // biome-ignore lint/correctness/useExhaustiveDependencies: Explicit refresh restarts the account/network-scoped observation.
  useEffect(() => {
    const controller = new AbortController();
    if (scope.mode !== "testnet" || !scope.account)
      return () => controller.abort();
    setState((current) => ({
      scope,
      status: "loading",
      snapshot: current.scope === scope ? current.snapshot : undefined,
      networks: current.scope === scope ? current.networks : undefined,
    }));
    const observe = async () => {
      if (scope.ownAccount) {
        if (!scope.provider || !scope.walletChain)
          throw new TestnetAssetsError(
            "stale-wallet",
            "Reconnect your wallet to verify balances.",
          );
        if (scope.walletChain !== scope.chainId)
          throw new TestnetAssetsError(
            "wrong-chain",
            "Your wallet has not switched to the selected testnet.",
          );
        await validateAssetsWallet(
          scope.provider,
          scope.account as string,
          scope.chainId,
          controller.signal,
        );
      }
      const portfolio = await readTestnetAssetsPortfolio(
        scope.account as string,
        scope.selected,
        { signal: controller.signal },
      );
      if (scope.ownAccount && scope.provider && scope.walletChain)
        await validateAssetsWallet(
          scope.provider,
          scope.account as string,
          scope.chainId,
          controller.signal,
        );
      if (!controller.signal.aborted)
        setState({
          scope,
          status: portfolio.status,
          networks: portfolio.networks,
          snapshot: portfolio.networks.find(
            (network) => network.chainId === scope.chainId,
          )?.snapshot,
        });
    };
    observe().catch((error) => {
      if (!controller.signal.aborted)
        setState((current) => ({
          scope,
          status: "error",
          snapshot: current.scope === scope ? current.snapshot : undefined,
          networks: current.scope === scope ? current.networks : undefined,
          message:
            error instanceof TestnetAssetsError
              ? error.message
              : "Asset balances could not be verified.",
        }));
    });
    return () => controller.abort();
  }, [scope, revision]);
  useEffect(() => {
    if (mode !== "testnet" || !account) return;
    let lastFocus = Date.now();
    const focus = () => {
      if (!document.hidden && Date.now() - lastFocus > 5_000) {
        lastFocus = Date.now();
        refresh();
      }
    };
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    return () => {
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [mode, account, refresh]);
  const current =
    state.scope === scope && mode === "testnet"
      ? state
      : { status: "idle" as const };
  return (
    <AssetsContext.Provider
      value={{
        mode,
        account,
        selectedChain: selected,
        chainId,
        chainIds: testnetAssetChains(selected),
        status: current.status,
        snapshot: "snapshot" in current ? current.snapshot : undefined,
        networks: "networks" in current ? (current.networks ?? []) : [],
        message: "message" in current ? current.message : undefined,
        refresh,
      }}
    >
      {children}
    </AssetsContext.Provider>
  );
}

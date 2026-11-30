"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useWallet } from "@/features/wallet/wallet-provider";
import {
  type ExecutionContext,
  executionFingerprint,
  parseExecutionContext,
} from "@/lib/execution-context";
import {
  type LaunchpadAction,
  launchpadActionGate,
  requestAssetTestnetNetwork,
  validateSelectedTestnetWallet,
} from "@/lib/testnet/launchpad-execution";
import {
  LAUNCHPAD_TESTNET,
  type LaunchpadBalances,
  type LaunchpadDeployment,
  readLaunchpadBalances,
  validateLaunchpadDeployment,
} from "@/lib/testnet/launchpad-rpc";
import { useExecutionMode } from "./launchpad-execution-boundary";

export type ExecutionRead<T> = {
  status: "idle" | "loading" | "ready" | "error";
  value?: T;
  key?: string;
  message?: string;
};
type RuntimeState = {
  mode: ReturnType<typeof useExecutionMode>;
  deployment: ExecutionRead<LaunchpadDeployment>;
  balances: ExecutionRead<LaunchpadBalances>;
  context?: ExecutionContext;
  contextKey: string;
  refresh: () => void;
  actionGate: (
    action: LaunchpadAction,
  ) => ReturnType<typeof launchpadActionGate>;
  networkBusy: boolean;
  networkMessage?: string;
  switchToTestnet: () => Promise<void>;
};
const RuntimeContext = createContext<RuntimeState | undefined>(undefined);
export function useLaunchpadExecution() {
  const value = useContext(RuntimeContext);
  if (!value)
    throw new Error(
      "useLaunchpadExecution requires LaunchpadExecutionProvider",
    );
  return value;
}

/** Shared by the existing create/trade controls and optional testing details. */
export function LaunchpadExecutionProvider({
  children,
}: {
  children: ReactNode;
}) {
  const mode = useExecutionMode();
  const creating = usePathname() === "/create";
  const [deploymentRequested, setDeploymentRequested] = useState(false);
  const { address, chainId, walletId, provider } = useWallet();
  const context = useMemo(
    () =>
      mode === "testnet" &&
      address &&
      walletId &&
      chainId === LAUNCHPAD_TESTNET.chainId
        ? parseExecutionContext({
            mode,
            account: address,
            chainId,
            providerId: walletId,
            deployment: LAUNCHPAD_TESTNET.factory,
          })
        : undefined,
    [mode, address, chainId, walletId],
  );
  const contextKey = executionFingerprint(context) ?? "";
  const [revision, setRevision] = useState(0);
  const [deployment, setDeployment] = useState<
    ExecutionRead<LaunchpadDeployment>
  >({ status: "idle" });
  const [balances, setBalances] = useState<ExecutionRead<LaunchpadBalances>>({
    status: "idle",
  });
  const [network, setNetwork] = useState<{ busy: boolean; message?: string }>({
    busy: false,
  });
  const networkRequest = useRef<AbortController | undefined>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Explicit refresh restarts the read and cancels its previous observation.
  useEffect(() => {
    const controller = new AbortController();
    if (mode !== "testnet" || (!creating && !deploymentRequested)) {
      setDeployment({ status: "idle" });
      return () => controller.abort();
    }
    setDeployment((current) => ({ status: "loading", value: current.value }));
    validateLaunchpadDeployment({ signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted)
          setDeployment({ status: "ready", value });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setDeployment((current) => ({
            status: "error",
            value: current.value,
            message:
              error instanceof Error
                ? error.message
                : "The testnet deployment could not be read. Try again.",
          }));
      });
    return () => controller.abort();
  }, [mode, revision, creating, deploymentRequested]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Explicit refresh restarts the wallet read.
  useEffect(() => {
    const controller = new AbortController();
    if (!context || !provider) {
      setBalances({ status: "idle" });
      return () => controller.abort();
    }
    setBalances((current) => ({
      status: "loading",
      key: contextKey,
      value: current.key === contextKey ? current.value : undefined,
    }));
    (async () => {
      await validateSelectedTestnetWallet({
        provider,
        context,
        isCurrent: () => !controller.signal.aborted,
      });
      const value = await readLaunchpadBalances(context.account, {
        signal: controller.signal,
      });
      await validateSelectedTestnetWallet({
        provider,
        context,
        isCurrent: () => !controller.signal.aborted,
      });
      if (!controller.signal.aborted)
        setBalances({ status: "ready", key: contextKey, value });
    })().catch((error) => {
      if (!controller.signal.aborted)
        setBalances({
          status: "error",
          key: contextKey,
          message:
            error instanceof Error
              ? error.message
              : "Wallet balances could not be verified. Try again.",
        });
    });
    return () => controller.abort();
  }, [context, contextKey, provider, revision]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Changing selected authority invalidates a network prompt even when the provider object is reused.
  useEffect(() => {
    networkRequest.current?.abort();
    setNetwork({ busy: false });
    return () => networkRequest.current?.abort();
  }, [mode, address, provider]);
  async function switchToTestnet() {
    if (mode !== "testnet" || !provider || network.busy) return;
    networkRequest.current?.abort();
    const controller = new AbortController();
    networkRequest.current = controller;
    setNetwork({ busy: true });
    try {
      await requestAssetTestnetNetwork({
        provider,
        isCurrent: () => !controller.signal.aborted,
      });
      if (!controller.signal.aborted)
        setNetwork({
          busy: false,
          message: "Asset Chain testnet is selected.",
        });
    } catch (error) {
      if (!controller.signal.aborted)
        setNetwork({
          busy: false,
          message:
            error instanceof Error
              ? error.message
              : "The network could not be selected. Check your wallet and try again.",
        });
    }
  }
  const currentBalances =
    balances.key === contextKey ? balances : { status: "idle" as const };
  return (
    <RuntimeContext.Provider
      value={{
        mode,
        context,
        contextKey,
        deployment,
        balances: currentBalances,
        refresh: () => {
          setDeploymentRequested(true);
          setRevision((value) => value + 1);
        },
        actionGate: (action) => launchpadActionGate(action, mode),
        networkBusy: network.busy,
        networkMessage: network.message,
        switchToTestnet,
      }}
    >
      {children}
    </RuntimeContext.Provider>
  );
}

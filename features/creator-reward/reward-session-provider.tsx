"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useWallet } from "@/features/wallet/wallet-provider";
import {
  RewardSessionError,
  type RewardVerificationStep,
  type RewardWalletScope,
  type RewardWalletSession,
  readRewardWalletAccount,
  rewardSessionCurrent,
  runRewardWalletAction,
  sameRewardWalletScope,
  type TestnetRewardAccountSnapshot,
  testnetReferralIntent,
  updateRewardReferralCode,
  verifyRewardWallet,
} from "@/lib/testnet/reward-session";

type ConnectionVerificationStatus =
  | RewardVerificationStep
  | "verified"
  | "declined"
  | "cancelled"
  | "failed";

type WalletVerificationOptions = {
  signal: AbortSignal;
  onStep: (step: RewardVerificationStep) => void;
  onVerified: () => void;
};

type PrivateRewardState = Readonly<{
  sessionKey: string;
  authenticated: boolean;
  verifying: boolean;
  snapshot?: TestnetRewardAccountSnapshot;
  loadState: "ready" | "loading" | "error" | "unavailable";
  error?: string;
  connectionVerification?: Readonly<{
    id: number;
    status: ConnectionVerificationStatus;
  }>;
  verifyWallet: () => Promise<void>;
  refresh: () => void;
  updateReferralCode: (code: string) => Promise<boolean>;
  runAuthenticated: <T>(
    action: (session: RewardWalletSession, signal: AbortSignal) => Promise<T>,
  ) => Promise<T>;
}>;
const AccountContext = createContext<PrivateRewardState | null>(null);
export const useRewardAccount = () => useContext(AccountContext);

/** Mount inside the mode-scoped wallet provider. The bearer exists only in this memory scope. */
export function RewardAccountProvider({ children }: { children: ReactNode }) {
  const mode = useExecutionMode(),
    wallet = useWallet(),
    pathname = usePathname();
  const scope = useMemo<RewardWalletScope | undefined>(
    () =>
      mode === "testnet" &&
      wallet.provider &&
      wallet.address &&
      (wallet.chainId === 42421 || wallet.chainId === 97)
        ? {
            mode,
            account: wallet.address,
            chainId: wallet.chainId,
            provider: wallet.provider,
          }
        : undefined,
    [mode, wallet.provider, wallet.address, wallet.chainId],
  );
  const latestScope = useRef(scope);
  latestScope.current = scope;
  const getScope = useCallback(() => latestScope.current, []);
  const session = useRef<RewardWalletSession | undefined>(undefined);
  const referralIntent = useRef<string | undefined>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Navigation can introduce a referral query after this persistent provider mounts.
  useEffect(() => {
    if (mode !== "testnet") {
      referralIntent.current = undefined;
      return;
    }
    const supplied = new URLSearchParams(window.location.search).get("ref");
    if (supplied !== null)
      referralIntent.current = testnetReferralIntent(supplied);
  }, [mode, pathname]);
  const controller = useRef<AbortController | undefined>(undefined);
  const attemptedConnection = useRef<number>(undefined);
  const actions = useRef(new Set<AbortController>());
  const [connectionVerification, setConnectionVerification] =
    useState<PrivateRewardState["connectionVerification"]>();
  const [revision, setRevision] = useState(0);
  const [view, setView] = useState<{
    scope?: RewardWalletScope;
    loadState: PrivateRewardState["loadState"];
    verifying: boolean;
    snapshot?: TestnetRewardAccountSnapshot;
    error?: string;
  }>({ loadState: "unavailable", verifying: false });
  const [identity, setIdentity] = useState({ scope, epoch: 0 });
  const epoch =
    sameRewardWalletScope(identity.scope, scope) || identity.scope === scope
      ? identity.epoch
      : identity.epoch + 1;
  if (identity.scope !== scope) setIdentity({ scope, epoch });
  const active = pathname === "/reward" || pathname.startsWith("/profile/");
  useEffect(() => {
    session.current = undefined;
    controller.current?.abort();
    for (const pending of actions.current) pending.abort();
    actions.current.clear();
    setView({ scope, loadState: "unavailable", verifying: false });
    const pendingActions = actions.current;
    return () => {
      controller.current?.abort();
      for (const pending of pendingActions) pending.abort();
      pendingActions.clear();
      session.current = undefined;
    };
  }, [scope]);
  const currentSession = useCallback(() => {
    if (!rewardSessionCurrent(session.current, getScope()))
      throw new RewardSessionError("expired");
    return session.current as RewardWalletSession;
  }, [getScope]);
  const load = useCallback(
    async (verified: RewardWalletSession, signal: AbortSignal) => {
      setView((current) => ({
        scope: verified.scope,
        loadState: "loading",
        verifying: false,
        snapshot: sameRewardWalletScope(current.scope, verified.scope)
          ? current.snapshot
          : undefined,
      }));
      try {
        const snapshot = await readRewardWalletAccount(
          verified,
          getScope,
          signal,
        );
        if (!signal.aborted && rewardSessionCurrent(verified, getScope()))
          setView({
            scope: verified.scope,
            loadState: "ready",
            verifying: false,
            snapshot,
          });
      } catch (error) {
        if (
          signal.aborted ||
          !sameRewardWalletScope(verified.scope, getScope())
        )
          return;
        const expired =
          error instanceof RewardSessionError && error.code === "expired";
        if (expired) session.current = undefined;
        setView((current) => ({
          scope: verified.scope,
          loadState: expired ? "unavailable" : "error",
          verifying: false,
          snapshot: expired ? undefined : current.snapshot,
          error: expired
            ? "Your wallet session expired. Verify your wallet again."
            : "Your reward details couldn’t load. Try again.",
        }));
      }
    },
    [getScope],
  );
  const verifyWallet = useCallback(
    async (options?: WalletVerificationOptions) => {
      const expected = getScope();
      if (!expected) throw new RewardSessionError("changed");
      controller.current?.abort();
      const request = new AbortController();
      const signal = options
        ? AbortSignal.any([request.signal, options.signal])
        : request.signal;
      controller.current = request;
      session.current = undefined;
      setView({ scope: expected, loadState: "loading", verifying: true });
      const clearCancelledVerification = () => {
        if (controller.current === request && !session.current)
          setView({
            scope: expected,
            loadState: "unavailable",
            verifying: false,
          });
      };
      options?.signal.addEventListener("abort", clearCancelledVerification, {
        once: true,
      });
      try {
        const verified = await verifyRewardWallet(
          expected,
          getScope,
          signal,
          fetch,
          referralIntent.current,
          options?.onStep,
        );
        if (signal.aborted || !sameRewardWalletScope(expected, getScope()))
          throw new RewardSessionError("changed");
        session.current = verified;
        referralIntent.current = undefined;
        options?.onVerified();
        await load(verified, signal);
      } catch (error) {
        if (!signal.aborted && sameRewardWalletScope(expected, getScope()))
          setView({
            scope: expected,
            loadState: "unavailable",
            verifying: false,
            error:
              error instanceof RewardSessionError
                ? error.message
                : "Wallet verification could not be completed. Try again.",
          });
        throw error;
      } finally {
        options?.signal.removeEventListener(
          "abort",
          clearCancelledVerification,
        );
      }
    },
    [getScope, load],
  );
  const connection = wallet.verificationRequest;
  useEffect(() => {
    if (!connection || attemptedConnection.current === connection.id) return;
    attemptedConnection.current = connection.id;
    const report = (status: ConnectionVerificationStatus) => {
      if (!connection.signal.aborted)
        setConnectionVerification({ id: connection.id, status });
    };
    if (
      !scope ||
      scope.provider !== connection.provider ||
      scope.chainId !== connection.chainId ||
      scope.account.toLowerCase() !== connection.address.toLowerCase()
    ) {
      report("cancelled");
      return;
    }
    if (connection.signal.aborted) return;
    const cancel = () => {
      setConnectionVerification((current) =>
        current?.id === connection.id &&
        (current.status === "confirming" || current.status === "verifying")
          ? { id: connection.id, status: "cancelled" }
          : current,
      );
    };
    connection.signal.addEventListener("abort", cancel, { once: true });
    report("verifying");
    void verifyWallet({
      signal: connection.signal,
      onStep: report,
      onVerified: () => report("verified"),
    })
      .catch((error: unknown) => {
        report(
          error instanceof RewardSessionError && error.code === "rejected"
            ? "declined"
            : error instanceof RewardSessionError && error.code === "changed"
              ? "cancelled"
              : "failed",
        );
      })
      .finally(() => connection.signal.removeEventListener("abort", cancel));
  }, [connection, scope, verifyWallet]);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  // Authenticated reads refresh without reopening a wallet signature prompt.
  // biome-ignore lint/correctness/useExhaustiveDependencies: Explicit retry starts a fresh bounded read.
  useEffect(() => {
    if (!active || !rewardSessionCurrent(session.current, scope)) return;
    const verified = session.current as RewardWalletSession;
    const request = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    const read = async () => {
      if (request.signal.aborted || running) return;
      if (!document.hidden) {
        running = true;
        await load(verified, request.signal);
        running = false;
      }
      if (!request.signal.aborted) timer = setTimeout(read, 30_000);
    };
    const visible = () => {
      if (!document.hidden && !running) {
        clearTimeout(timer);
        void read();
      }
    };
    timer = setTimeout(read, revision > 0 ? 0 : 30_000);
    document.addEventListener("visibilitychange", visible);
    return () => {
      request.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [scope, active, revision, load, view.verifying]);
  const authenticated = rewardSessionCurrent(session.current, scope);
  const expiresAt = authenticated ? session.current?.expiresAt : undefined;
  useEffect(() => {
    if (!expiresAt) return;
    const timer = setTimeout(
      () => {
        session.current = undefined;
        controller.current?.abort();
        setView({
          scope: latestScope.current,
          loadState: "unavailable",
          verifying: false,
          error: "Your wallet session expired. Verify your wallet again.",
        });
      },
      Math.max(0, expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [expiresAt]);
  const updateReferralCode = useCallback(
    async (code: string) => {
      const verified = currentSession();
      const request = new AbortController();
      controller.current?.abort();
      controller.current = request;
      const accepted = await updateRewardReferralCode(
        verified,
        code,
        getScope,
        request.signal,
      );
      if (!rewardSessionCurrent(verified, getScope()))
        throw new RewardSessionError("changed");
      setView((current) =>
        sameRewardWalletScope(current.scope, verified.scope) && current.snapshot
          ? {
              ...current,
              snapshot: {
                ...current.snapshot,
                account: {
                  ...current.snapshot.account,
                  referralCode: accepted,
                },
              },
            }
          : current,
      );
      refresh();
      return true;
    },
    [currentSession, getScope, refresh],
  );
  const visible = sameRewardWalletScope(view.scope, scope) ? view : undefined;
  const runAuthenticated = useCallback(
    async <T,>(
      action: (session: RewardWalletSession, signal: AbortSignal) => Promise<T>,
    ) => {
      const verified = currentSession(),
        request = new AbortController();
      actions.current.add(request);
      try {
        return await runRewardWalletAction(
          verified,
          getScope,
          request.signal,
          action,
        );
      } catch (error) {
        if (
          error instanceof RewardSessionError &&
          error.code === "expired" &&
          sameRewardWalletScope(verified.scope, getScope())
        ) {
          session.current = undefined;
          setView({
            scope: verified.scope,
            loadState: "unavailable",
            verifying: false,
            error: error.message,
          });
        }
        throw error;
      } finally {
        actions.current.delete(request);
      }
    },
    [currentSession, getScope],
  );
  const value: PrivateRewardState = {
    sessionKey: `${mode}:${scope?.account.toLowerCase() ?? "disconnected"}:${scope?.chainId ?? "none"}:${epoch}`,
    authenticated,
    verifying: visible?.verifying ?? false,
    snapshot: authenticated ? visible?.snapshot : undefined,
    loadState: visible?.verifying
      ? "loading"
      : authenticated
        ? (visible?.loadState ?? "loading")
        : "unavailable",
    error: visible?.error,
    connectionVerification,
    verifyWallet,
    refresh,
    updateReferralCode,
    runAuthenticated,
  };
  return (
    <AccountContext.Provider value={value}>{children}</AccountContext.Provider>
  );
}

"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import {
  createRewardClaimReview,
  isRewardClaimReviewCurrent,
  type LeaderboardRow,
  type RewardAccount,
  type RewardClaimContext,
  type RewardClaimReview,
  type RewardScenario,
  type RewardSettings,
  type RewardSource,
  rewardEligibility,
  settleRewardClaim,
} from "@/lib/creator-reward";
import {
  CREATOR_REWARD_DEMO_LEADERBOARD,
  CREATOR_REWARD_DEMO_SETTINGS,
  createDemoRewardAccount,
  updateDemoRewardReferralCode,
} from "@/lib/creator-reward-demo";
import { isDemoWalletAccount } from "@/lib/demo-wallet-identities";
import type { TestnetPublicRewards } from "@/lib/testnet/reward-api";
import type {
  TestnetRewardAccountSnapshot,
  WalletRewardAccount,
} from "@/lib/testnet/reward-session";
import { useLaunchpadDemo } from "../demo/launchpad-demo-provider";
import { useWallet } from "../wallet/wallet-provider";
import {
  rewardIdentityForExecution,
  rewardViewForExecution,
  testnetRewardSnapshotAfterRefresh,
} from "./reward-execution-boundary";
import { useRewardAccount } from "./reward-session-provider";

type CreatorRewardState = Readonly<{
  source: RewardSource;
  unit: "xRWA" | "Reward units";
  account?: string;
  accountData?: RewardAccount | WalletRewardAccount;
  leaderboard: readonly LeaderboardRow[];
  settings?: RewardSettings;
  eligibility?: ReturnType<typeof rewardEligibility>;
  loadState: "ready" | "loading" | "error" | "empty" | "unavailable";
  scenario: RewardScenario;
  generation: number;
  publicScope?: "programme";
  publicPosition?: LeaderboardRow;
  publicLoadState?: "ready" | "loading" | "error" | "unavailable";
  publicRefreshing?: boolean;
  publicComplete?: boolean;
  publicOmitted?: number;
  refresh: () => void;
  setScenario: (scenario: RewardScenario) => void;
  reset: () => void;
  createClaimReview: () => RewardClaimReview | undefined;
  isClaimReviewCurrent: (review: RewardClaimReview) => boolean;
  settleClaim: (review: RewardClaimReview) => boolean;
  updateReferralCode: (code: string) => boolean | Promise<boolean>;
  walletAuthenticated?: boolean;
  walletVerifying?: boolean;
  walletSessionKey?: string;
  walletError?: string;
  privateSnapshot?: TestnetRewardAccountSnapshot;
  verifyWallet?: () => Promise<void>;
}>;

const RewardContext = createContext<CreatorRewardState | null>(null);
type DemoRewardArchive = {
  scenario: RewardScenario;
  resetRevision: number;
  books: ReadonlyMap<string, RewardAccount>;
};

export function useCreatorReward() {
  const context = useContext(RewardContext);
  const mode = useExecutionMode();
  const wallet = useWallet();
  const privateAccount = useRewardAccount();
  if (!context)
    throw new Error("useCreatorReward requires CreatorRewardProvider");
  const identity = rewardIdentityForExecution(mode, context, wallet.address);
  if (mode !== "testnet" || !privateAccount) return identity;
  const data = privateAccount.snapshot?.account;
  const eligibility =
    data?.current.tradingRevenue !== undefined &&
    data.current.referralRevenue !== undefined &&
    data.currentClaimableRevenue !== undefined &&
    data.totalValidReferrals !== undefined &&
    identity.settings
      ? rewardEligibility(
          {
            current: {
              tradingRevenue: data.current.tradingRevenue,
              referralRevenue: data.current.referralRevenue,
            },
            currentClaimableRevenue: data.currentClaimableRevenue,
            totalValidReferrals: data.totalValidReferrals,
          },
          identity.settings,
        )
      : undefined;
  return {
    ...identity,
    accountData: privateAccount.snapshot?.account,
    loadState: privateAccount.loadState,
    walletAuthenticated: privateAccount.authenticated,
    walletVerifying: privateAccount.verifying,
    walletSessionKey: privateAccount.sessionKey,
    walletError: privateAccount.error,
    privateSnapshot: privateAccount.snapshot,
    eligibility,
    verifyWallet: privateAccount.verifyWallet,
    updateReferralCode: privateAccount.updateReferralCode,
    refresh: () => {
      context.refresh();
      privateAccount.refresh();
    },
  };
}

export function CreatorRewardProvider({ children }: { children: ReactNode }) {
  const mode = useExecutionMode();
  // Preserve the inactive preview book without mounting its actuators in real modes.
  const archive = useRef<DemoRewardArchive | undefined>(undefined);
  const [modeScope, setModeScope] = useState({ mode, epoch: 0 });
  const epoch = modeScope.mode === mode ? modeScope.epoch : modeScope.epoch + 1;
  if (modeScope.mode !== mode) setModeScope({ mode, epoch });
  return mode === "demo" ? (
    <DemoCreatorRewardProvider archive={archive} epoch={epoch}>
      {children}
    </DemoCreatorRewardProvider>
  ) : (
    <PublicCreatorRewardProvider mode={mode}>
      {children}
    </PublicCreatorRewardProvider>
  );
}

function DemoCreatorRewardProvider({
  children,
  archive,
  epoch,
}: {
  children: ReactNode;
  archive: RefObject<DemoRewardArchive | undefined>;
  epoch: number;
}) {
  const wallet = useWallet();
  const demo = useLaunchpadDemo();
  const [scenario, setScenarioState] = useState<RewardScenario>(
    () => archive.current?.scenario ?? "ready",
  );
  const [resetRevision, setResetRevision] = useState(
    () => archive.current?.resetRevision ?? 0,
  );
  const [books, setBooks] = useState<ReadonlyMap<string, RewardAccount>>(
    () => archive.current?.books ?? new Map(),
  );
  useEffect(() => {
    archive.current = { scenario, resetRevision, books };
  }, [archive, scenario, resetRevision, books]);
  const source: RewardSource = wallet.address
    ? "wallet"
    : demo.preview && isDemoWalletAccount(demo.account)
      ? "demo"
      : "public";
  const account =
    wallet.address ?? (source === "demo" ? demo.account : undefined);
  const accountKey =
    source === "demo" && account
      ? `${scenario}:${account.toLowerCase()}`
      : undefined;
  // Create only missing books. Clearing the map issues a fresh identity after a
  // reset, so replay protection cannot carry over from a consumed old seed.
  const book = accountKey
    ? (books.get(accountKey) ?? createDemoRewardAccount(account, scenario))
    : undefined;
  if (accountKey && book && !books.has(accountKey))
    setBooks(new Map(books).set(accountKey, book));
  const identity = `${source}:${account?.toLowerCase()}:${demo.sessionKey}:${demo.network}:${scenario}:${resetRevision}`;
  const [contextEpoch, setContextEpoch] = useState({ identity, generation: 0 });
  const generation =
    contextEpoch.identity === identity
      ? contextEpoch.generation
      : contextEpoch.generation + 1;
  if (contextEpoch.identity !== identity)
    setContextEpoch({ identity, generation });

  const loadState =
    scenario === "loading"
      ? "loading"
      : scenario === "error"
        ? "error"
        : scenario === "empty"
          ? "empty"
          : "ready";
  const settings = CREATOR_REWARD_DEMO_SETTINGS;
  const latest = useRef<{
    context: RewardClaimContext;
    book?: RewardAccount;
    accountKey?: string;
    loadState: CreatorRewardState["loadState"];
    outcome: typeof demo.tradeOutcome;
    isAuthenticated: typeof demo.isAuthenticated;
  } | null>(null);
  latest.current = {
    context: {
      source,
      account,
      sessionKey: `${demo.sessionKey}:reward:${epoch}`,
      network: demo.network,
      generation,
      authenticated: demo.authenticated,
    },
    book,
    accountKey,
    loadState,
    outcome: demo.tradeOutcome,
    isAuthenticated: demo.isAuthenticated,
  };

  const readContext = useCallback(() => {
    const current = latest.current;
    if (!current) return undefined;
    return {
      ...current.context,
      authenticated:
        current.context.source === "demo" &&
        current.isAuthenticated(
          current.context.account,
          current.context.network,
        ),
    };
  }, []);

  const createClaimReview = useCallback(() => {
    const current = latest.current;
    const context = readContext();
    if (!current?.book || !context || current.loadState !== "ready")
      return undefined;
    return createRewardClaimReview(current.book, context, settings);
  }, [readContext]);

  const isClaimReviewCurrent = useCallback(
    (review: RewardClaimReview) => {
      const current = latest.current;
      const context = readContext();
      return (
        !!current?.book &&
        !!context &&
        current.loadState === "ready" &&
        isRewardClaimReviewCurrent(review, current.book, context, settings)
      );
    },
    [readContext],
  );

  const settleClaim = useCallback(
    (review: RewardClaimReview) => {
      const current = latest.current;
      const context = readContext();
      if (
        !current?.book ||
        !current.accountKey ||
        !context ||
        current.loadState !== "ready" ||
        current.outcome !== "success"
      )
        return false;
      const next = settleRewardClaim(review, current.book, context, settings);
      if (!next) return false;
      // Consume synchronously so two confirmation callbacks cannot pay the same book.
      current.book = next;
      const key = current.accountKey;
      setBooks((existing) => new Map(existing).set(key, next));
      return true;
    },
    [readContext],
  );

  const updateReferralCode = useCallback(
    (code: string) => {
      const current = latest.current;
      const context = readContext();
      if (
        !current?.book ||
        !current.accountKey ||
        context?.source !== "demo" ||
        !context.authenticated ||
        current.loadState !== "ready"
      )
        return false;
      const next = updateDemoRewardReferralCode(current.book, code);
      if (!next) return false;
      current.book = next;
      const key = current.accountKey;
      setBooks((existing) => new Map(existing).set(key, next));
      return true;
    },
    [readContext],
  );

  const invalidate = useCallback(() => {
    if (latest.current) {
      latest.current.context = {
        ...latest.current.context,
        generation: latest.current.context.generation + 1,
      };
      latest.current.loadState = "loading";
    }
  }, []);
  const setScenario = useCallback(
    (next: RewardScenario) => {
      if (!["ready", "ineligible", "empty", "loading", "error"].includes(next))
        return;
      invalidate();
      setScenarioState(next);
      setResetRevision((revision) => revision + 1);
    },
    [invalidate],
  );
  const reset = useCallback(() => {
    invalidate();
    if (latest.current) latest.current.book = undefined;
    setBooks(new Map());
    setScenarioState("ready");
    setResetRevision((revision) => revision + 1);
  }, [invalidate]);

  const accountData =
    loadState === "ready" || loadState === "empty" ? book : undefined;
  const value = useMemo<CreatorRewardState>(
    () => ({
      source,
      unit: "xRWA",
      account,
      accountData,
      leaderboard: loadState === "ready" ? CREATOR_REWARD_DEMO_LEADERBOARD : [],
      settings,
      eligibility: accountData
        ? rewardEligibility(accountData, settings)
        : undefined,
      loadState,
      scenario,
      generation,
      refresh: () => setScenario("ready"),
      setScenario,
      reset,
      createClaimReview,
      isClaimReviewCurrent,
      settleClaim,
      updateReferralCode,
    }),
    [
      source,
      account,
      accountData,
      loadState,
      scenario,
      generation,
      setScenario,
      reset,
      createClaimReview,
      isClaimReviewCurrent,
      settleClaim,
      updateReferralCode,
    ],
  );

  return (
    <RewardContext.Provider value={value}>{children}</RewardContext.Provider>
  );
}

const unavailableRewards: CreatorRewardState = {
  source: "public",
  unit: "Reward units",
  leaderboard: [],
  loadState: "unavailable",
  scenario: "ready",
  generation: 0,
  refresh: () => {},
  setScenario: () => {},
  reset: () => {},
  createClaimReview: () => undefined,
  isClaimReviewCurrent: () => false,
  settleClaim: () => false,
  updateReferralCode: () => false,
};

/** Public reads never construct a Demo book or inherit its authentication/settlement methods. */
function PublicCreatorRewardProvider({
  children,
  mode,
}: {
  children: ReactNode;
  mode: "testnet" | "mainnet";
}) {
  const wallet = useWallet();
  const pathname = usePathname();
  const active = pathname === "/reward" || pathname.startsWith("/profile/");
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const [publicRead, setPublicRead] = useState<{
    mode: string;
    state: "loading" | "ready" | "error" | "unavailable";
    snapshot?: TestnetPublicRewards;
  }>({ mode, state: mode === "testnet" ? "loading" : "unavailable" });
  // biome-ignore lint/correctness/useExhaustiveDependencies: Refresh explicitly aborts/restarts this public observation.
  useEffect(() => {
    if (mode !== "testnet" || !active) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    const load = async () => {
      if (controller.signal.aborted || running) return;
      if (document.hidden) {
        timer = setTimeout(load, 30_000);
        return;
      }
      running = true;
      setPublicRead((current) => ({
        mode,
        state: "loading",
        snapshot: current.mode === mode ? current.snapshot : undefined,
      }));
      try {
        const response = await fetch("/api/launchpad/testnet/rewards", {
          cache: "no-store",
          credentials: "omit",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(15_000),
          ]),
        });
        if (!response.ok) throw Error("The reward service is unavailable.");
        const value = (await response.json()) as TestnetPublicRewards;
        if (
          value.environment !== "testnet" ||
          value.scope !== "programme" ||
          value.denomination !== "unknown" ||
          !Array.isArray(value.leaderboard) ||
          value.leaderboard.some(
            (row) =>
              typeof row.wallet !== "string" ||
              !/^0x[\da-f]{40}$/i.test(row.wallet) ||
              typeof row.name !== "string" ||
              !Number.isSafeInteger(row.rank),
          ) ||
          !["ready", "error"].includes(value.leaderboardState) ||
          !["ready", "error"].includes(value.settingsState) ||
          (value.settings &&
            (value.settings.source !== "testnet" ||
              value.settings.asset !== "Reward units"))
        )
          throw Error("Invalid reward response.");
        if (!controller.signal.aborted)
          setPublicRead((current) => ({
            mode,
            state: value.leaderboardState,
            snapshot: testnetRewardSnapshotAfterRefresh(
              value,
              current.mode === mode ? current.snapshot : undefined,
            ),
          }));
      } catch {
        if (!controller.signal.aborted)
          setPublicRead((current) => ({
            mode,
            state: "error",
            snapshot: current.mode === mode ? current.snapshot : undefined,
          }));
      } finally {
        running = false;
        if (!controller.signal.aborted) timer = setTimeout(load, 30_000);
      }
    };
    const visible = () => {
      if (!document.hidden && !running) {
        clearTimeout(timer);
        void load();
      }
    };
    void load();
    document.addEventListener("visibilitychange", visible);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [mode, active, revision]);
  const current =
    publicRead.mode === mode
      ? publicRead
      : { state: "unavailable" as const, snapshot: undefined };
  const value = rewardViewForExecution(
    mode,
    unavailableRewards,
    wallet.address,
    {
      snapshot: current.snapshot,
      state:
        current.state === "loading" && current.snapshot
          ? current.snapshot.leaderboardState
          : current.state,
      refreshing: current.state === "loading",
      refresh,
    },
  );
  return (
    <RewardContext.Provider value={value}>{children}</RewardContext.Provider>
  );
}

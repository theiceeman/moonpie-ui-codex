"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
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
import { useLaunchpadDemo } from "../demo/launchpad-demo-provider";
import { useWallet } from "../wallet/wallet-provider";

type CreatorRewardState = Readonly<{
  source: RewardSource;
  account?: string;
  accountData?: RewardAccount;
  leaderboard: readonly LeaderboardRow[];
  settings: RewardSettings;
  eligibility?: ReturnType<typeof rewardEligibility>;
  loadState: "ready" | "loading" | "error" | "empty";
  scenario: RewardScenario;
  generation: number;
  setScenario: (scenario: RewardScenario) => void;
  reset: () => void;
  createClaimReview: () => RewardClaimReview | undefined;
  isClaimReviewCurrent: (review: RewardClaimReview) => boolean;
  settleClaim: (review: RewardClaimReview) => boolean;
  updateReferralCode: (code: string) => boolean;
}>;

const RewardContext = createContext<CreatorRewardState | null>(null);

export function useCreatorReward() {
  const context = useContext(RewardContext);
  if (!context)
    throw new Error("useCreatorReward requires CreatorRewardProvider");
  return context;
}

export function CreatorRewardProvider({ children }: { children: ReactNode }) {
  const wallet = useWallet();
  const demo = useLaunchpadDemo();
  const [scenario, setScenarioState] = useState<RewardScenario>("ready");
  const [resetRevision, setResetRevision] = useState(0);
  const [books, setBooks] = useState<ReadonlyMap<string, RewardAccount>>(
    () => new Map(),
  );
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
      sessionKey: demo.sessionKey,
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
